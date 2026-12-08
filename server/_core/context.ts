import { and, eq, gt, isNull } from "drizzle-orm";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { telegramCustomerSessions, users, webSessions } from "../../drizzle/schema";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";
import { hashSessionToken, readWebSessionCookie } from "../auth/session";
import {
  hashTelegramSessionToken,
  readTelegramSessionCookie,
} from "../telegram/session";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  ownerUser: User | null;
  localCustomer: User | null;
  telegramCustomer: User | null;
};

async function authenticateTelegramCustomer(
  cookieHeader: string | undefined
): Promise<User | null> {
  const token = readTelegramSessionCookie(cookieHeader);
  if (!token) return null;

  try {
    const db = await getDb();
    if (!db) return null;
    const rows = await db
      .select({
        id: users.id,
        openId: users.openId,
        name: users.name,
        email: users.email,
        loginMethod: users.loginMethod,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
        lastSignedIn: users.lastSignedIn,
      })
      .from(telegramCustomerSessions)
      .innerJoin(users, eq(telegramCustomerSessions.userId, users.id))
      .where(
        and(
          eq(telegramCustomerSessions.tokenHash, hashTelegramSessionToken(token)),
          gt(telegramCustomerSessions.expiresAt, new Date())
        )
      )
      .limit(1);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

async function authenticateWebSession(cookieHeader: string | undefined): Promise<{
  customer: User | null;
  owner: User | null;
}> {
  const token = readWebSessionCookie(cookieHeader);
  if (!token) return { customer: null, owner: null };

  try {
    const db = await getDb();
    if (!db) return { customer: null, owner: null };
    const rows = await db
      .select({ user: users, sessionType: webSessions.sessionType })
      .from(webSessions)
      .innerJoin(users, eq(webSessions.userId, users.id))
      .where(
        and(
          eq(webSessions.tokenHash, hashSessionToken(token)),
          gt(webSessions.expiresAt, new Date()),
          isNull(webSessions.revokedAt)
        )
      )
      .limit(1);
    const row = rows[0];
    if (!row) return { customer: null, owner: null };
    if (row.sessionType === "owner" && row.user.role === "admin") {
      return { customer: null, owner: row.user };
    }
    if (row.sessionType === "customer" && row.user.role === "user") {
      return { customer: row.user, owner: null };
    }
    return { customer: null, owner: null };
  } catch {
    // Invalid/expired sessions and DB failures fail closed.
    return { customer: null, owner: null };
  }
}

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;
  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch {
    user = null;
  }

  const [telegramCustomer, webSession] = await Promise.all([
    authenticateTelegramCustomer(opts.req.headers.cookie),
    authenticateWebSession(opts.req.headers.cookie),
  ]);

  return {
    req: opts.req,
    res: opts.res,
    user,
    ownerUser: webSession.owner,
    localCustomer: webSession.customer,
    telegramCustomer,
  };
}
