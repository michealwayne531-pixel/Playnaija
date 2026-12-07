import { createHash, randomBytes } from "node:crypto";
import type { Response } from "express";
import { TRPCError } from "@trpc/server";
import { and, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import {
  telegramAuthExchanges,
  telegramCustomerSessions,
  telegramProfiles,
  users,
} from "../../drizzle/schema";
import { customerProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  hashTelegramSessionToken,
  readTelegramSessionCookie,
  TELEGRAM_SESSION_COOKIE,
} from "./session";
import { verifyTelegramInitData } from "./validation";

const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
const EXCHANGE_REPLAY_WINDOW_MS = 10 * 60 * 1000;

function setSessionCookie(res: Response, token: string) {
  res.cookie(TELEGRAM_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
    maxAge: SESSION_LIFETIME_MS,
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(TELEGRAM_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
  });
}

function isDuplicateEntry(error: unknown): boolean {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return (
    candidate?.code === "ER_DUP_ENTRY" ||
    candidate?.cause?.code === "ER_DUP_ENTRY"
  );
}

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Account storage is unavailable",
    });
  }
  return db;
}

export const telegramRouter = router({
  /** Exchange fresh signed Telegram launch data for a server-side session. */
  exchangeSession: publicProcedure
    .input(z.object({ initData: z.string().min(1).max(8192) }))
    .mutation(async ({ input, ctx }) => {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (!botToken) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Telegram sign-in is not configured by the store owner yet.",
        });
      }

      const verified = verifyTelegramInitData(input.initData, botToken);
      if (!verified) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message:
            "Telegram launch data could not be verified. Reopen the Mini App from Telegram.",
        });
      }

      const db = await requireDb();
      const token = randomBytes(32).toString("base64url");
      const tokenHash = hashTelegramSessionToken(token);
      const initDataHash = createHash("sha256")
        .update(verified.hash, "utf8")
        .digest("hex");
      const now = new Date();
      const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
      const openId = `telegram:${verified.user.id}`;
      const displayName = [verified.user.firstName, verified.user.lastName]
        .filter(Boolean)
        .join(" ");

      try {
        await db.transaction(async tx => {
          // The signed auth_date is accepted for only five minutes. Keep the
          // anti-replay table slightly longer, then prune old digests here.
          await tx
            .delete(telegramAuthExchanges)
            .where(
              lt(
                telegramAuthExchanges.createdAt,
                new Date(now.getTime() - EXCHANGE_REPLAY_WINDOW_MS)
              )
            );
          await tx
            .delete(telegramCustomerSessions)
            .where(lt(telegramCustomerSessions.expiresAt, now));
          await tx.insert(telegramAuthExchanges).values({ initDataHash });

          await tx
            .insert(users)
            .values({
              openId,
              name: displayName,
              loginMethod: "telegram",
              lastSignedIn: now,
            })
            .onDuplicateKeyUpdate({
              set: {
                name: displayName,
                loginMethod: "telegram",
                lastSignedIn: now,
              },
            });

          const userRows = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.openId, openId))
            .limit(1);
          const userId = userRows[0]?.id;
          if (!userId) throw new Error("Telegram user record was not created");

          await tx
            .insert(telegramProfiles)
            .values({
              userId,
              telegramId: verified.user.id,
              username: verified.user.username,
              firstName: verified.user.firstName,
              lastName: verified.user.lastName,
              languageCode: verified.user.languageCode,
              photoUrl: verified.user.photoUrl,
            })
            .onDuplicateKeyUpdate({
              set: {
                username: verified.user.username,
                firstName: verified.user.firstName,
                lastName: verified.user.lastName,
                languageCode: verified.user.languageCode,
                photoUrl: verified.user.photoUrl,
              },
            });

          await tx.insert(telegramCustomerSessions).values({
            userId,
            tokenHash,
            expiresAt,
          });
        });
      } catch (error) {
        if (isDuplicateEntry(error)) {
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "This Telegram launch has already been used. Reopen the Mini App to sign in again.",
          });
        }
        throw error;
      }

      setSessionCookie(ctx.res, token);
      return { success: true, expiresAt } as const;
    }),

  me: publicProcedure
    .input(z.object({ initData: z.string().min(1).max(8192) }))
    .query(async ({ input, ctx }) => {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const verified = botToken
        ? verifyTelegramInitData(input.initData, botToken)
        : null;
      const token = readTelegramSessionCookie(ctx.req.headers.cookie);
      if (!verified || !token) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Open the PlayNaija Mini App from Telegram to access your account.",
        });
      }

      const db = await requireDb();
      const now = new Date();
      const rows = await db
        .select({
          telegramId: telegramProfiles.telegramId,
          username: telegramProfiles.username,
          firstName: telegramProfiles.firstName,
          lastName: telegramProfiles.lastName,
          languageCode: telegramProfiles.languageCode,
          photoUrl: telegramProfiles.photoUrl,
          registeredAt: users.createdAt,
        })
        .from(telegramCustomerSessions)
        .innerJoin(telegramProfiles, eq(telegramCustomerSessions.userId, telegramProfiles.userId))
        .innerJoin(users, eq(telegramProfiles.userId, users.id))
        .where(
          and(
            eq(telegramCustomerSessions.tokenHash, hashTelegramSessionToken(token)),
            gt(telegramCustomerSessions.expiresAt, now)
          )
        )
        .limit(1);
      const profile = rows[0];
      // Crucially, the signed identity from this launch must match the cookie's
      // session. A different account falls through to the client's fresh exchange.
      if (!profile || profile.telegramId !== verified.user.id) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "This Telegram session belongs to a different account.",
        });
      }
      return {
        ...profile,
        displayName: [profile.firstName, profile.lastName]
          .filter(Boolean)
          .join(" "),
      };
    }),

  logout: customerProcedure.mutation(async ({ ctx }) => {
    const token = readTelegramSessionCookie(ctx.req.headers.cookie);
    if (token) {
      const db = await requireDb();
      await db
        .delete(telegramCustomerSessions)
        .where(
          and(
            eq(telegramCustomerSessions.userId, ctx.telegramCustomer.id),
            eq(telegramCustomerSessions.tokenHash, hashTelegramSessionToken(token))
          )
        );
    }
    clearSessionCookie(ctx.res);
    return { success: true } as const;
  }),
});
