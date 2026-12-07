import { createHash } from "node:crypto";

export const TELEGRAM_SESSION_COOKIE = "__Host-playnaija-telegram-session";

export function readTelegramSessionCookie(header: string | undefined): string | null {
  if (!header) return null;
  const prefix = `${TELEGRAM_SESSION_COOKIE}=`;
  const entry = header.split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
  if (!entry) return null;
  const token = entry.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function hashTelegramSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
