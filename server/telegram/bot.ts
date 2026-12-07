import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, like, lt } from "drizzle-orm";
import type { Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import {
  categories,
  orders,
  products,
  telegramBotUpdates,
  telegramProfiles,
  users,
} from "../../drizzle/schema";
import { getDb } from "../db";

const API_ROOT = "https://api.telegram.org/bot";
export class TelegramApiFailure extends Error {
  constructor(readonly method: string, readonly status: number) {
    super(`telegram_api_${method}_${status}`);
    this.name = "TelegramApiFailure";
  }
}
const COMMANDS = [
  { command: "start", description: "Open PlayNaija and start shopping" },
  { command: "games", description: "Browse available games" },
  { command: "categories", description: "Browse game categories" },
  { command: "search", description: "Search the game catalogue" },
  { command: "cart", description: "Open your shopping cart" },
  { command: "orders", description: "View your order history" },
  { command: "profile", description: "View your linked customer profile" },
  { command: "support", description: "Get customer support options" },
  { command: "help", description: "Show available commands" },
  { command: "terms", description: "View store terms status" },
  { command: "privacy", description: "View privacy notice status" },
] as const;

type WebAppButton = { text: string; web_app: { url: string } };
type CallbackButton = { text: string; callback_data: string };
type Button = WebAppButton | CallbackButton;
type ReplyMarkup = { inline_keyboard: Button[][] };
type TelegramMessage = {
  chat: { id: number };
  from?: { id: number; first_name?: string; username?: string };
  text?: string;
};
type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string; username?: string };
    message?: TelegramMessage;
    data?: string;
  };
};

function webAppUrl(): string {
  const value = process.env.TELEGRAM_WEB_APP_URL?.trim();
  if (!value) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL is not configured." });
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must be an absolute URL." });
  }
  if (parsed.protocol !== "https:") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must use HTTPS." });
  if (parsed.username || parsed.password) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must not include credentials." });
  if (parsed.search || parsed.hash) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must not include a query or fragment." });
  if (parsed.pathname !== "/") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must use the site root path." });
  return parsed.toString().replace(/\/$/, "");
}

function botToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TELEGRAM_BOT_TOKEN is not configured." });
  return token;
}

/** Telegram only permits these characters in the webhook secret header. */
function webhookSecret(token = botToken()): string {
  return createHmac("sha256", token).update("playnaija:telegram-webhook:v1").digest("hex");
}

function secretMatches(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const left = Buffer.from(received, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

async function telegramCall<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = botToken();
  let response: Awaited<ReturnType<typeof fetch>>;
  try {
    response = await fetch(`${API_ROOT}${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Do not log the fetch error: it may contain the token-bearing request URL.
    throw new TelegramApiFailure(method, 0);
  }
  const payload = (await response.json().catch(() => null)) as
    | { ok?: boolean; result?: T; description?: string }
    | null;
  if (!response.ok || payload?.ok !== true) {
    // Never include the request URL: it embeds the bot token.
    throw new TelegramApiFailure(method, response.status);
  }
  return payload.result as T;
}

function storeMarkup(): ReplyMarkup {
  const url = webAppUrl();
  return {
    inline_keyboard: [
      [{ text: "START SHOPPING", web_app: { url } }],
      [
        { text: "Browse games", callback_data: "games" },
        { text: "My orders", callback_data: "orders" },
      ],
      [{ text: "Customer support", callback_data: "support" }],
    ],
  };
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  replyMarkup?: ReplyMarkup
) {
  return telegramCall("sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 4000),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    link_preview_options: { is_disabled: true },
  });
}

export async function configureTelegramBot() {
  const url = webAppUrl();
  const webhookUrl = `${url}/api/telegram/webhook`;
  await telegramCall("getMe", {});
  await telegramCall("setMyName", { name: "PlayNaija" });
  await telegramCall("setMyDescription", {
    description: "Browse Android games and manage your PlayNaija shopping account from Telegram.",
  });
  await telegramCall("setMyShortDescription", {
    short_description: "Nigeria-focused Android game store",
  });
  await telegramCall("setMyCommands", { commands: COMMANDS });
  await telegramCall("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "START SHOPPING",
      web_app: { url },
    },
  });
  await telegramCall("setWebhook", {
    url: webhookUrl,
    secret_token: webhookSecret(),
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false,
  });
  return { configured: true, webhookUrl, commands: COMMANDS.map(item => item.command) };
}

/** Safe public health probe: never returns the Bot API token or its webhook secret. */
export async function getTelegramBotStatus() {
  const expectedUrl = `${webAppUrl()}/api/telegram/webhook`;
  const [me, webhook] = await Promise.all([
    telegramCall<{ username?: string }>("getMe", {}),
    telegramCall<{ url: string; pending_update_count: number }>("getWebhookInfo", {}),
  ]);
  return {
    botApiReachable: true,
    botUsername: me.username ?? null,
    webhookConfigured: webhook.url === expectedUrl,
    pendingUpdateCount: webhook.pending_update_count,
  };
}

export function safeTelegramFailureCode(error: unknown): string {
  if (error instanceof TelegramApiFailure) return `telegram_api_${error.method}_${error.status}`;
  if (error instanceof TRPCError) {
    const message = error.message;
    if (message === "TELEGRAM_WEB_APP_URL is not configured.") return "configuration_web_app_url_missing";
    if (message === "TELEGRAM_WEB_APP_URL must be an absolute URL.") return "configuration_web_app_url_invalid_absolute_url";
    if (message === "TELEGRAM_WEB_APP_URL must use HTTPS.") return "configuration_web_app_url_must_use_https";
    if (message === "TELEGRAM_WEB_APP_URL must not include credentials.") return "configuration_web_app_url_has_credentials";
    if (message === "TELEGRAM_WEB_APP_URL must not include a query or fragment.") return "configuration_web_app_url_has_query_or_fragment";
    if (message === "TELEGRAM_WEB_APP_URL must use the site root path.") return "configuration_web_app_url_not_site_root";
    if (error.message === "TELEGRAM_BOT_TOKEN is not configured.") return "configuration_bot_token_missing";
    if (message.startsWith("TELEGRAM_WEB_APP_URL")) return "configuration_web_app_url_invalid";
    return `configuration_${error.code.toLowerCase()}`;
  }
  return "telegram_configuration_or_network_error";
}

async function linkedUser(telegramId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const rows = await db
    .select({ userId: telegramProfiles.userId, name: users.name, username: telegramProfiles.username })
    .from(telegramProfiles)
    .innerJoin(users, eq(telegramProfiles.userId, users.id))
    .where(eq(telegramProfiles.telegramId, telegramId))
    .limit(1);
  return rows[0] ?? null;
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function commandReply(telegramId: string, text: string): Promise<string> {
  const command = text.trim().match(/^\/?([a-z]+)(?:@[\w]+)?(?:\s+([\s\S]*))?$/i);
  const name = command?.[1]?.toLowerCase() ?? "help";
  const arg = (command?.[2] ?? "").trim();
  const db = await getDb();
  if (!db) return "PlayNaija is temporarily unable to reach the catalogue. Please try again shortly.";

  if (name === "start") {
    return "Welcome to PlayNaija — your Nigeria-focused Android game store. Browse current listings, check game details, and manage your cart in the Mini App. Only games shown as available can be purchased; checkout and delivery depend on verified payment and authorized files.";
  }
  if (name === "games") {
    const rows = await db.select({ title: products.title, priceKobo: products.priceKobo, slug: products.slug })
      .from(products).where(and(eq(products.status, "published"), eq(products.isAvailable, true)))
      .orderBy(desc(products.updatedAt)).limit(8);
    if (!rows.length) return "There are no published games available in the catalogue right now. Open the store to check again later.";
    return `Available games:\n${rows.map(row => `• ${row.title} — ₦${(row.priceKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`).join("\n")}\n\nOpen START SHOPPING to see full details.`;
  }
  if (name === "categories") {
    const rows = await db.select({ name: categories.name }).from(categories)
      .where(eq(categories.isActive, true)).orderBy(categories.sortOrder, categories.id).limit(30);
    return rows.length ? `Browse by category:\n${rows.map(row => `• ${row.name}`).join("\n")}\n\nUse START SHOPPING to filter the catalogue.` : "No active categories are available yet.";
  }
  if (name === "search") {
    if (!arg) return "Use /search followed by a game title or keyword.";
    const rows = await db.select({ title: products.title, priceKobo: products.priceKobo })
      .from(products).where(and(eq(products.status, "published"), eq(products.isAvailable, true), like(products.title, `%${escapeLike(arg)}%`)))
      .orderBy(products.title).limit(8);
    return rows.length ? `Search results for “${arg.slice(0, 100)}”:\n${rows.map(row => `• ${row.title} — ₦${(row.priceKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`).join("\n")}\n\nOpen START SHOPPING for full details.` : `No available games matched “${arg.slice(0, 100)}”.`;
  }
  if (name === "orders" || name === "profile" || name === "cart") {
    const customer = await linkedUser(telegramId);
    if (!customer) return "Your Telegram shopping account is not linked yet. Tap START SHOPPING and open the Mini App from this bot to create or link your account.";
    if (name === "profile") return `Linked PlayNaija profile: ${customer.name || "Customer"}${customer.username ? ` (@${customer.username})` : ""}. Your Telegram identity is verified by the Mini App; account data stays private to your account.`;
    if (name === "cart") return "Open START SHOPPING to view and manage your current cart. Cart changes are not yet synchronized between bot chat and the store.";
    const rows = await db.select({ orderNumber: orders.orderNumber, status: orders.status, paymentStatus: orders.paymentStatus, deliveryStatus: orders.deliveryStatus, totalKobo: orders.totalKobo, createdAt: orders.createdAt })
      .from(orders).where(eq(orders.userId, customer.userId)).orderBy(desc(orders.createdAt)).limit(10);
    return rows.length ? `Your recent orders:\n${rows.map(row => `• ${row.orderNumber} — ${row.paymentStatus}/${row.deliveryStatus} — ₦${(row.totalKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`).join("\n")}` : "No orders are recorded for your linked PlayNaija account.";
  }
  if (name === "support") {
    const handle = process.env.TELEGRAM_SUPPORT_USERNAME?.trim().replace(/^@/, "");
    return handle && /^[A-Za-z0-9_]{5,32}$/.test(handle)
      ? `For customer support, message @${handle}. Include your order number if you have one. Do not send payment card details.`
      : "Customer support contact has not been configured by the store owner yet. Please reopen this command later; do not send card details in Telegram.";
  }
  if (name === "terms") return "Store terms are not yet published. Do not proceed with a purchase until the store publishes its terms.";
  if (name === "privacy") return "The store privacy notice is not yet published. It will be linked here before customer account services are enabled.";
  return `PlayNaija commands:\n/start — welcome and store button\n/games — available listings\n/categories — active categories\n/search <words> — search listings\n/cart — open cart\n/orders — your order history\n/profile — linked profile\n/support — support contact\n/terms and /privacy — policy status`;
}

async function processUpdate(update: TelegramUpdate) {
  if (update.message?.text) {
    const message = update.message;
    const messageText = message.text ?? "";
    const text = await commandReply(String(message.from?.id ?? ""), messageText);
    const isStart = /^\/?start(?:@[\w]+)?(?:\s|$)/i.test(messageText.trim());
    await sendTelegramMessage(message.chat.id, text, isStart ? storeMarkup() : undefined);
    return;
  }
  const callback = update.callback_query;
  if (callback?.message && callback.data) {
    await telegramCall("answerCallbackQuery", { callback_query_id: callback.id });
    const text = await commandReply(String(callback.from.id), `/${callback.data}`);
    await sendTelegramMessage(callback.message.chat.id, text, callback.data === "games" ? storeMarkup() : undefined);
  }
}

export async function telegramWebhook(req: Request, res: Response) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return res.status(503).json({ ok: false });
  if (!secretMatches(req.get("x-telegram-bot-api-secret-token"), webhookSecret(token))) {
    return res.status(401).json({ ok: false });
  }
  const update = req.body as TelegramUpdate;
  if (!update || !Number.isSafeInteger(update.update_id) || update.update_id < 0) {
    return res.status(400).json({ ok: false });
  }
  const db = await getDb();
  if (!db) return res.status(503).json({ ok: false });
  const updateId = String(update.update_id);
  try {
    await db.delete(telegramBotUpdates).where(
      lt(telegramBotUpdates.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))
    );
    await db.insert(telegramBotUpdates).values({ updateId });
  } catch (error) {
    const candidate = error as { code?: unknown; cause?: { code?: unknown } } | null;
    if (candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY") {
      return res.status(200).json({ ok: true, duplicate: true });
    }
    return res.status(503).json({ ok: false });
  }
  try {
    await processUpdate(update);
    return res.status(200).json({ ok: true });
  } catch {
    // Remove the claim so Telegram's retry can safely attempt an unhandled update.
    await db.delete(telegramBotUpdates).where(eq(telegramBotUpdates.updateId, updateId)).catch(() => undefined);
    return res.status(503).json({ ok: false });
  }
}

/** Send only from verified order/delivery event handlers; this helper does not mark an order paid. */
export async function notifyTelegramPaidOrder(telegramId: string, orderNumber: string, amountKobo: number) {
  const text = `Payment verified for order ${orderNumber}. Total: ₦${(amountKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}.`;
  return sendTelegramMessage(telegramId, text);
}

/** Send only after the private-file delivery flow has actually completed. */
export async function notifyTelegramDelivery(telegramId: string, orderNumber: string) {
  return sendTelegramMessage(telegramId, `Delivery is ready for order ${orderNumber}. Open your PlayNaija Library to access your authorized download.`);
}
