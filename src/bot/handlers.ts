import type { Bot, Context } from "grammy";
import { InputFile } from "grammy";
import { runAgent } from "../agent/agent.js";
import type { AgentRunContext } from "../types/index.js";
import { isDuplicateUpdate, markUpdateProcessed, pruneOldUpdates } from "../db/idempotency.js";
import { downloadPhotoAsDataUrl } from "../utils/telegramImage.js";
import { logger } from "../utils/logger.js";

function buildAgentContext(ctx: Context): AgentRunContext | null {
  if (!ctx.chat || !ctx.from) return null;
  return {
    chatId: ctx.chat.id,
    userId: ctx.from.id,
    updateId: ctx.update.update_id,
    reply: async (message: string) => {
      await ctx.reply(message);
    },
    sendDocument: async (filePath: string, caption?: string) => {
      await ctx.replyWithDocument(new InputFile(filePath), caption ? { caption } : undefined);
    },
  };
}

async function handleAgentTurn(
  ctx: Context,
  text: string,
  imageDataUrl?: string
): Promise<void> {
  const updateId = ctx.update.update_id;
  if (isDuplicateUpdate(updateId)) {
    logger.debug(`Skipping duplicate update ${updateId}`);
    return;
  }

  const agentCtx = buildAgentContext(ctx);
  if (!agentCtx) return;

  await ctx.replyWithChatAction("typing").catch(() => {});

  try {
    const answer = await runAgent(text, agentCtx, { imageDataUrl });
    markUpdateProcessed(updateId);
    pruneOldUpdates();
    if (answer.trim()) {
      await ctx.reply(answer);
    }
  } catch (err) {
    logger.error("Agent run failed", err);
    await ctx.reply(`Sorry, kuch gadbad ho gayi: ${(err as Error).message}`);
  }
}

export function registerHandlers(bot: Bot): void {
  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text;
    if (text.startsWith("/")) return;
    await handleAgentTurn(ctx, text);
  });

  bot.on("message:photo", async (ctx) => {
    const photos = ctx.message.photo;
    if (!photos || photos.length === 0) return;

    const caption = ctx.message.caption?.trim();
    const prompt =
      caption ||
      "Is photo ko dekho. Agar yeh bill/invoice hai to items, qty aur amount batao aur system mein bill banane ke liye tools use karo. Agar product hai to pehchano aur inventory se match karo. Hinglish mein jawab do.";

    try {
      await ctx.replyWithChatAction("typing").catch(() => {});
      const largest = photos[photos.length - 1];
      const imageDataUrl = await downloadPhotoAsDataUrl(ctx.api, largest.file_id);
      await handleAgentTurn(ctx, prompt, imageDataUrl);
    } catch (err) {
      logger.error("Photo handling failed", err);
      await ctx.reply(`Photo process nahi ho payi: ${(err as Error).message}`);
    }
  });
}
