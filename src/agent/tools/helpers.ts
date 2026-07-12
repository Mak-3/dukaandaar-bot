import type { RunContext } from "@openai/agents";
import type { AgentRunContext } from "../../types/index.js";

export function getCtx(runContext?: RunContext<unknown>): AgentRunContext {
  const ctx = runContext?.context as AgentRunContext | undefined;
  if (!ctx) {
    throw new Error("Agent run context is missing (chatId/userId not wired).");
  }
  return ctx;
}

export function toolResult(ok: boolean, message: string, data?: unknown) {
  return JSON.stringify({ ok, message, data });
}
