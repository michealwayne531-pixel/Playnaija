import "dotenv/config";
import { configureTelegramBot } from "../server/telegram/bot";

try {
  const result = await configureTelegramBot();
  console.log(`Telegram bot configured for Mini App URL ${process.env.TELEGRAM_WEB_APP_URL?.replace(/\/$/, "")}.`);
  console.log(`Webhook registered at ${result.webhookUrl}; registered ${result.commands.length} commands.`);
} catch {
  // Do not print provider request URLs or exception details because the Bot API
  // request URL contains the bot token.
  console.error("Telegram setup failed. Check the secret values, HTTPS URL, and Telegram Bot API status.");
  process.exitCode = 1;
}
