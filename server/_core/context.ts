import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { and, eq, gt } from "drizzle-orm";
import { telegramCustomerSessions, users } from "../../drizzle/schema";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";
import {
  hashTelegramSessionToken,
  readTelegramSessionCookie,
} from "../telegram/session";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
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
    // A database or cookie failure must never authenticate a customer.
    return null;
  }
}

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch {
    // Authentication is optional for public procedures.
    user = null;
  }

  const telegramCustomer = await authenticateTelegramCustomer(
    opts.req.headers.cookie
  );

  return {
    req: opts.req,
    res: opts.res,
    user,
    telegramCustomer,
  };
}
