import "dotenv/config";
import type http from "http";
import { validateEnv } from "./core/env";
import { connectDB, disconnectDB } from "./core/db";
import { logger } from "./core/logger";
import { createApp } from "./app";
import startMonthlyJob from "../jobs/monthlyReport";

async function bootstrap(): Promise<void> {
  // Fail fast if required environment variables are missing or insecure
  const env = validateEnv(process.env);
  const app = createApp(env);

  await connectDB(env.MONGO_URI);

  const server: http.Server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "Server listening");
  });

  if (env.NODE_ENV !== "test") {
    startMonthlyJob();
  }

  const shutdown = (signal: string) => {
    logger.info({ signal }, "Shutting down gracefully...");
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
