import { Bot } from "grammy";
import { logger } from "../utils/logger.js";
import { registerCommands } from "./commands.js";
import { registerHandlers } from "./handlers.js";

function allowedUsers(): Set<number> {
  const raw = process.env.ALLOWED_USER_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
}

export function createBot(): Bot {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set.");

  const bot = new Bot(token);
  const allow = allowedUsers();

  bot.use(async (ctx, next) => {
    if (allow.size === 0) return next();
    const uid = ctx.from?.id;
    if (uid && allow.has(uid)) return next();
    logger.warn(`Blocked message from unauthorized user ${uid}`);
    await ctx.reply("Sorry, you are not authorized to use this bot.");
  });

  registerCommands(bot);
  registerHandlers(bot);

  bot.catch((err) => {
    logger.error("Bot error", err.error);
  });

  return bot;
}
