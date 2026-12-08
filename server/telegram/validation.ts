import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type VerifiedTelegramUser = {
  id: string;
  username: string | null;
  firstName: string;
  lastName: string | null;
  languageCode: string | null;
  photoUrl: string | null;
};

export type VerifiedTelegramInitData = {
  hash: string;
  authDate: number;
  user: VerifiedTelegramUser;
};

export type TelegramLoginWidgetPayload = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

const DEFAULT_MAX_AGE_SECONDS = 5 * 60;
const ALLOWED_CLOCK_SKEW_SECONDS = 60;
const MAX_INIT_DATA_LENGTH = 8192;

/**
 * Validate Telegram Mini App initData using the bot-token HMAC scheme.
 * The input is treated as untrusted and is never logged or returned verbatim.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  options: { nowSeconds?: number; maxAgeSeconds?: number } = {}
): VerifiedTelegramInitData | null {
  if (
    typeof initData !== "string" ||
    initData.length === 0 ||
    initData.length > MAX_INIT_DATA_LENGTH ||
    typeof botToken !== "string" ||
    botToken.length === 0
  ) {
    return null;
  }

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }

  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key)) return null;
    seen.add(key);
  }

  const suppliedHash = params.get("hash");
  if (!suppliedHash || !/^[a-f0-9]{64}$/i.test(suppliedHash)) return null;

  const dataCheckString = Array.from(params.entries())
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData")
    .update(botToken, "utf8")
    .digest();
  const expectedHash = createHmac("sha256", secretKey)
    .update(dataCheckString, "utf8")
    .digest();
  const receivedHash = Buffer.from(suppliedHash, "hex");
  if (
    receivedHash.length !== expectedHash.length ||
    !timingSafeEqual(expectedHash, receivedHash)
  ) {
    return null;
  }

  const authDateText = params.get("auth_date");
  if (!authDateText || !/^\d{1,12}$/.test(authDateText)) return null;
  const authDate = Number(authDateText);
  if (!Number.isSafeInteger(authDate)) return null;

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (
    !Number.isSafeInteger(nowSeconds) ||
    !Number.isSafeInteger(maxAgeSeconds) ||
    maxAgeSeconds <= 0
  ) {
    return null;
  }
  const ageSeconds = nowSeconds - authDate;
  if (
    ageSeconds > maxAgeSeconds ||
    ageSeconds < -ALLOWED_CLOCK_SKEW_SECONDS
  ) {
    return null;
  }

  const userText = params.get("user");
  if (!userText || userText.length > 4096) return null;
  let parsedUser: unknown;
  try {
    parsedUser = JSON.parse(userText);
  } catch {
    return null;
  }
  if (!parsedUser || typeof parsedUser !== "object") return null;

  const rawUser = parsedUser as Record<string, unknown>;
  if (
    typeof rawUser.id !== "number" ||
    !Number.isSafeInteger(rawUser.id) ||
    rawUser.id <= 0
  ) {
    return null;
  }

  const boundedText = (value: unknown, maxLength: number): string | null =>
    typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
      ? value.trim()
      : null;
  const firstName = boundedText(rawUser.first_name, 128);
  if (!firstName) return null;

  return {
    hash: suppliedHash.toLowerCase(),
    authDate,
    user: {
      id: String(rawUser.id),
      username: boundedText(rawUser.username, 64),
      firstName,
      lastName: boundedText(rawUser.last_name, 128),
      languageCode: boundedText(rawUser.language_code, 32),
      photoUrl: boundedText(rawUser.photo_url, 2048),
    },
  };
}

/** Validate the signed proof returned by Telegram's Login Widget on a normal web page. */
export function verifyTelegramLoginWidget(
  payload: unknown,
  botToken: string,
  options: { nowSeconds?: number; maxAgeSeconds?: number } = {}
): VerifiedTelegramInitData | null {
  if (!payload || typeof payload !== "object" || !botToken) return null;
  const data = payload as unknown as Record<string, unknown>;
  const allowed = new Set(["id", "first_name", "last_name", "username", "photo_url", "auth_date", "hash"]);
  if (Object.keys(data).some(key => !allowed.has(key))) return null;
  if (
    typeof data.id !== "number" || !Number.isSafeInteger(data.id) || data.id <= 0 ||
    typeof data.first_name !== "string" || data.first_name.trim().length === 0 || data.first_name.length > 128 ||
    typeof data.auth_date !== "number" || !Number.isSafeInteger(data.auth_date) ||
    typeof data.hash !== "string" || !/^[a-f0-9]{64}$/i.test(data.hash)
  ) return null;
  for (const key of ["last_name", "username", "photo_url"] as const) {
    const value = data[key];
    if (value !== undefined && (typeof value !== "string" || value.length > (key === "photo_url" ? 2048 : 128))) return null;
  }

  const fields = Object.entries(data)
    .filter(([key]) => key !== "hash")
    .map(([key, value]) => `${key}=${String(value)}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const secretKey = createHash("sha256").update(botToken, "utf8").digest();
  const expectedHash = createHmac("sha256", secretKey).update(fields.join("\n"), "utf8").digest();
  const suppliedHash = Buffer.from(data.hash, "hex");
  if (suppliedHash.length !== expectedHash.length || !timingSafeEqual(expectedHash, suppliedHash)) return null;

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (!Number.isSafeInteger(nowSeconds) || !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds <= 0) return null;
  const age = nowSeconds - data.auth_date;
  if (age > maxAgeSeconds || age < -ALLOWED_CLOCK_SKEW_SECONDS) return null;

  return {
    hash: data.hash.toLowerCase(),
    authDate: data.auth_date,
    user: {
      id: String(data.id),
      username: typeof data.username === "string" && data.username.trim() ? data.username.trim() : null,
      firstName: data.first_name.trim(),
      lastName: typeof data.last_name === "string" && data.last_name.trim() ? data.last_name.trim() : null,
      languageCode: null,
      photoUrl: typeof data.photo_url === "string" && data.photo_url.trim() ? data.photo_url.trim() : null,
    },
  };
}
