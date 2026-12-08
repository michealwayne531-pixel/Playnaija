import { hashSessionToken } from "./security";

export const WEB_SESSION_COOKIE = "__Host-playnaija-session";

export function readWebSessionCookie(header: string | undefined): string | null {
  if (!header) return null;
  const prefix = `${WEB_SESSION_COOKIE}=`;
  const entry = header
    .split(";")
    .map(value => value.trim())
    .find(value => value.startsWith(prefix));
  if (!entry) return null;
  const token = entry.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export { hashSessionToken };
