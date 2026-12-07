import "dotenv/config";
import { createServer } from "http";
import { configureTelegramBot, safeTelegramFailureCode } from "../telegram/bot";
import { createApp } from "./app";
import { serveStatic, setupVite } from "./vite";

async function startServer() {
  const app = createApp();
  const server = createServer(app);

  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid PORT");
  }

  server.on("error", (error) => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () =>
    console.log(`Server listening on port ${port}`),
  );

  // Preserve existing container deployment behavior. Vercel imports app.ts
  // directly and does not run startup hooks for each serverless invocation.
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.TELEGRAM_BOT_TOKEN &&
    process.env.TELEGRAM_WEB_APP_URL
  ) {
    void configureTelegramBot()
      .then(() =>
        console.log(
          "[Telegram] Bot API commands, Mini App button, and webhook configured.",
        ),
      )
      .catch((error) =>
        console.error(
          `[Telegram] Bot API configuration failed (${safeTelegramFailureCode(error)}).`,
        ),
      );
  }
}

startServer().catch((error) => {
  console.error(error);
  process.exit(1);
});
