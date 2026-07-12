import "dotenv/config";
import { createBot } from "./bot/bot.js";
import { closeDb } from "./db/database.js";
import { bootstrapDatabase } from "./db/bootstrap.js";
import { ensureRuntimeDirs } from "./utils/runtime.js";
import { logger } from "./utils/logger.js";

async function main(): Promise<void> {
  ensureRuntimeDirs();
  bootstrapDatabase();

  const bot = createBot();

  await bot.api.deleteWebhook({ drop_pending_updates: true });

  await bot.api.setMyCommands([
    { command: "start", description: "Introduction" },
    { command: "help", description: "How to use the bot" },
    { command: "profile", description: "Show shop profile" },
    { command: "new", description: "New chat (keeps preferences)" },
  ]);

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}, shutting down...`);
    bot.stop();
    closeDb();
    process.exit(0);
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));

  logger.info("Starting Dukaan Assistant bot (long polling)...");
  await bot.start({
    drop_pending_updates: true,
    onStart: (info) => logger.info(`Bot @${info.username} is live.`),
  });
}

main().catch((err) => {
  logger.error("Fatal startup error", err);
  process.exit(1);
});
