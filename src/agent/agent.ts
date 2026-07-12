import { Agent, run } from "@openai/agents";
import type { AgentInputItem } from "@openai/agents";
import type { AgentRunContext } from "../types/index.js";
import { buildSystemPrompt } from "./systemPrompt.js";
import { allTools } from "./tools/index.js";
import { getSessionForChat } from "./session.js";
import { logger } from "../utils/logger.js";

function model(): string {
  return process.env.OPENAI_MODEL || "gpt-4o-mini";
}

function createAgent(): Agent<AgentRunContext> {
  return new Agent<AgentRunContext>({
    name: "Dukaan Assistant",
    instructions: buildSystemPrompt(),
    tools: allTools,
    model: model(),
  });
}

export interface RunAgentOptions {
  imageDataUrl?: string;
}

export async function runAgent(
  userMessage: string,
  ctx: AgentRunContext,
  options: RunAgentOptions = {}
): Promise<string> {
  const session = getSessionForChat(ctx.chatId);
  const agent = createAgent();

  logger.debug(`Agent turn chat=${ctx.chatId} update=${ctx.updateId ?? "?"} image=${!!options.imageDataUrl}`);

  let input: string | AgentInputItem[] = userMessage;

  if (options.imageDataUrl) {
    input = [
      {
        type: "message",
        role: "user",
        content: [
          { type: "input_text", text: userMessage },
          { type: "input_image", image: options.imageDataUrl, detail: "high" },
        ],
      },
    ];
  }

  const result = await run(agent, input, {
    context: ctx,
    session,
    maxTurns: 12,
  });

  const output = result.finalOutput;
  if (typeof output === "string" && output.trim()) {
    return output;
  }
  return "Done.";
}
