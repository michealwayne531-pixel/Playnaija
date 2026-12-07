import express, { type Express } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import {
  getTelegramBotStatus,
  safeTelegramFailureCode,
  telegramWebhook,
} from "../telegram/bot";

/**
 * Build the HTTP application without binding a port. This is shared by the
 * local/container listener and Vercel's request-scoped Node.js Function.
 */
export function createApp(): Express {
  const app = express();

  // Vercel terminates HTTPS at its edge and forwards the original protocol.
  app.set("trust proxy", 1);

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.post("/api/telegram/webhook", telegramWebhook);
  app.get("/api/telegram/health", async (_req, res) => {
    try {
      const status = await getTelegramBotStatus();
      return res.json(status);
    } catch (error) {
      return res.status(503).json({
        botApiReachable: false,
        webhookConfigured: false,
        errorCode: safeTelegramFailureCode(error),
      });
    }
  });
  app.get("/api/platform/config.js", (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/javascript")
      .send(publicPlatformScript());
  });

  registerOAuthRoutes(app);

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  return app;
}
