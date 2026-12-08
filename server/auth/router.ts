import { createHash } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Response } from "express";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  localCredentials,
  loginRateLimits,
  users,
  webSessions,
} from "../../drizzle/schema";
import { localCustomerProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { createOpaqueSessionToken, hashPassword, hashSessionToken, validatePassword, verifyPassword } from "./security";
import { readWebSessionCookie, WEB_SESSION_COOKIE } from "./session";
import { verifyTelegramInitData, verifyTelegramLoginWidget } from "../telegram/validation";

const OWNER_TELEGRAM_ID = process.env.OWNER_TELEGRAM_ID ?? "8584486823";
const OWNER_OPEN_ID = `telegram:${OWNER_TELEGRAM_ID}`;
const CUSTOMER_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const OWNER_SESSION_MS = 6 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LOCK_MS = 15 * 60 * 1000;
const RATE_LIMIT = 8;

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Account services are not configured." });
  }
  return db;
}

function rateKey(kind: string, subject: string, ip: string | undefined): string {
  return createHash("sha256")
    .update(`${kind}\0${subject.toLowerCase()}\0${ip ?? "unknown"}`, "utf8")
    .digest("hex");
}

function getRequestIp(req: { ip?: string }): string | undefined {
  return req.ip?.slice(0, 128);
}

async function assertNotRateLimited(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, keyHash: string) {
  const rows = await db
    .select({ lockedUntil: loginRateLimits.lockedUntil, windowStartedAt: loginRateLimits.windowStartedAt, failureCount: loginRateLimits.failureCount })
    .from(loginRateLimits)
    .where(eq(loginRateLimits.keyHash, keyHash))
    .limit(1);
  const row = rows[0];
  if (!row) return;
  const now = Date.now();
  if (row.lockedUntil && row.lockedUntil.getTime() > now) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many unsuccessful sign-in attempts. Try again later." });
  }
  if (now - row.windowStartedAt.getTime() < RATE_WINDOW_MS && row.failureCount >= RATE_LIMIT) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many unsuccessful sign-in attempts. Try again later." });
  }
}

async function recordFailure(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, keyHash: string) {
  const now = new Date();
  const windowStart = new Date(now.getTime() - RATE_WINDOW_MS);
  const lockedUntil = new Date(now.getTime() + RATE_LOCK_MS);
  await db.insert(loginRateLimits).values({ keyHash, failureCount: 1, windowStartedAt: now })
    .onDuplicateKeyUpdate({
      set: {
        failureCount: sql`IF(${loginRateLimits.windowStartedAt} < ${windowStart}, 1, ${loginRateLimits.failureCount} + 1)`,
        windowStartedAt: sql`IF(${loginRateLimits.windowStartedAt} < ${windowStart}, ${now}, ${loginRateLimits.windowStartedAt})`,
        lockedUntil: sql`IF(${loginRateLimits.windowStartedAt} < ${windowStart}, NULL, IF(${loginRateLimits.failureCount} + 1 >= ${RATE_LIMIT}, ${lockedUntil}, ${loginRateLimits.lockedUntil}))`,
      },
    });
}

async function clearFailures(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, keyHash: string) {
  await db.update(loginRateLimits).set({ failureCount: 0, lockedUntil: null }).where(eq(loginRateLimits.keyHash, keyHash));
}

function setSessionCookie(res: Response, token: string, maxAge: number) {
  res.cookie(WEB_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
    maxAge,
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(WEB_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
  });
}

function duplicateEntry(error: unknown): boolean {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY";
}

async function createSession(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  userId: number,
  sessionType: "customer" | "owner",
  ctx: { res: Response },
) {
  const token = createOpaqueSessionToken();
  const maxAge = sessionType === "owner" ? OWNER_SESSION_MS : CUSTOMER_SESSION_MS;
  const expiresAt = new Date(Date.now() + maxAge);
  await db.insert(webSessions).values({
    userId,
    sessionType,
    tokenHash: hashSessionToken(token),
    expiresAt,
  });
  setSessionCookie(ctx.res, token, maxAge);
  return { success: true as const, expiresAt };
}

const emailSchema = z.string().trim().email().max(320).transform(value => value.toLowerCase());
const passwordSchema = z.string().refine(validatePassword, "Password must be 12–256 characters.");

export const independentAuthRouter = router({
  register: publicProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(160),
      email: emailSchema,
      password: passwordSchema,
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const passwordHash = await hashPassword(input.password);
      const openId = `local:${createHash("sha256").update(input.email).digest("hex").slice(0, 58)}`;
      try {
        return await db.transaction(async tx => {
          await tx.insert(users).values({
            openId,
            name: input.name,
            email: input.email,
            loginMethod: "email_password",
            role: "user",
          });
          const rows = await tx.select({ id: users.id }).from(users).where(eq(users.openId, openId)).limit(1);
          const userId = rows[0]?.id;
          if (!userId) throw new Error("Customer account creation failed");
          await tx.insert(localCredentials).values({ userId, email: input.email, passwordHash });
          const token = createOpaqueSessionToken();
          const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_MS);
          await tx.insert(webSessions).values({
            userId,
            sessionType: "customer",
            tokenHash: hashSessionToken(token),
            expiresAt,
          });
          setSessionCookie(ctx.res, token, CUSTOMER_SESSION_MS);
          return { success: true as const, expiresAt };
        });
      } catch (error) {
        if (duplicateEntry(error)) {
          throw new TRPCError({ code: "CONFLICT", message: "An account with this email already exists." });
        }
        throw error;
      }
    }),

  login: publicProcedure
    .input(z.object({ email: emailSchema, password: z.string().min(1).max(256) }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const keyHash = rateKey("customer", input.email, getRequestIp(ctx.req));
      await assertNotRateLimited(db, keyHash);
      const rows = await db
        .select({ user: users, credential: localCredentials })
        .from(localCredentials)
        .innerJoin(users, eq(localCredentials.userId, users.id))
        .where(eq(localCredentials.email, input.email))
        .limit(1);
      const row = rows[0];
      const valid = row ? await verifyPassword(input.password, row.credential.passwordHash) : false;
      if (!row || !valid || row.user.role !== "user") {
        await recordFailure(db, keyHash);
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Email or password is incorrect." });
      }
      await clearFailures(db, keyHash);
      await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, row.user.id));
      await db.update(webSessions).set({ revokedAt: new Date() }).where(and(
        eq(webSessions.userId, row.user.id),
        eq(webSessions.sessionType, "customer"),
        isNull(webSessions.revokedAt),
      ));
      return createSession(db, row.user.id, "customer", ctx);
    }),

  ownerLogin: publicProcedure
    .input(z.object({
      telegramId: z.string().regex(/^\d{5,20}$/),
      initData: z.string().min(1).max(8192).optional(),
      authData: z.object({
        id: z.number().int().positive(),
        first_name: z.string().min(1).max(128),
        last_name: z.string().max(128).optional(),
        username: z.string().max(128).optional(),
        photo_url: z.string().max(2048).optional(),
        auth_date: z.number().int().positive(),
        hash: z.string().regex(/^[a-f0-9]{64}$/i),
      }).strict().optional(),
      password: z.string().min(1).max(256),
    }).refine(value => Boolean(value.initData || value.authData), "Telegram verification data is required."))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const keyHash = rateKey("owner", OWNER_TELEGRAM_ID, getRequestIp(ctx.req));
      await assertNotRateLimited(db, keyHash);
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const passwordHash = process.env.OWNER_ADMIN_PASSWORD_HASH;
      const verified = botToken
        ? input.initData
          ? verifyTelegramInitData(input.initData, botToken)
          : verifyTelegramLoginWidget(input.authData, botToken)
        : null;
      const identityMatches = input.telegramId === OWNER_TELEGRAM_ID &&
        verified?.user.id === OWNER_TELEGRAM_ID &&
        (!verified.user.username || verified.user.username.toLowerCase() === "rock");
      const validPassword = passwordHash ? await verifyPassword(input.password, passwordHash) : false;
      if (!identityMatches || !validPassword) {
        await recordFailure(db, keyHash);
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Owner identity or password could not be verified." });
      }

      await clearFailures(db, keyHash);
      const displayName = [verified.user.firstName, verified.user.lastName].filter(Boolean).join(" ");
      await db.insert(users).values({
        openId: OWNER_OPEN_ID,
        name: displayName,
        loginMethod: "telegram_owner",
        role: "admin",
        lastSignedIn: new Date(),
      }).onDuplicateKeyUpdate({
        set: { name: displayName, loginMethod: "telegram_owner", role: "admin", lastSignedIn: new Date() },
      });
      const ownerRows = await db.select({ id: users.id }).from(users).where(eq(users.openId, OWNER_OPEN_ID)).limit(1);
      const ownerId = ownerRows[0]?.id;
      if (!ownerId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Owner account could not be initialized." });
      await db.update(webSessions).set({ revokedAt: new Date() }).where(and(
        eq(webSessions.userId, ownerId),
        eq(webSessions.sessionType, "owner"),
        isNull(webSessions.revokedAt),
      ));
      return createSession(db, ownerId, "owner", ctx);
    }),

  ownerMe: publicProcedure.query(({ ctx }) => {
    if (!ctx.ownerUser || ctx.ownerUser.role !== "admin") {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Owner sign-in is required." });
    }
    return {
      id: ctx.ownerUser.id,
      name: ctx.ownerUser.name,
      role: "admin" as const,
    };
  }),

  me: localCustomerProcedure.query(({ ctx }) => ({
    id: ctx.localCustomer.id,
    name: ctx.localCustomer.name,
    email: ctx.localCustomer.email,
    createdAt: ctx.localCustomer.createdAt,
    role: "customer" as const,
  })),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    const token = readWebSessionCookie(ctx.req.headers.cookie);
    if (token) {
      const db = await requireDb();
      await db.update(webSessions).set({ revokedAt: new Date() }).where(and(
        eq(webSessions.tokenHash, hashSessionToken(token)),
        isNull(webSessions.revokedAt),
      ));
    }
    clearSessionCookie(ctx.res);
    return { success: true as const };
  }),
});
