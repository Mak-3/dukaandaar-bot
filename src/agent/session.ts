import type { AgentInputItem } from "@openai/agents";
import { randomUUID } from "node:crypto";
import { getDb } from "../db/database.js";
import { logger } from "../utils/logger.js";

export class SqliteSession {
  private readonly chatId: number;
  private sessionId: string;

  constructor(chatId: number) {
    this.chatId = chatId;
    const row = getDb()
      .prepare("SELECT session_id FROM agent_sessions WHERE chat_id = ?")
      .get(chatId) as { session_id: string } | undefined;
    this.sessionId = row?.session_id ?? randomUUID();
    if (!row) {
      getDb()
        .prepare(
          "INSERT INTO agent_sessions (chat_id, session_id, items_json) VALUES (?, ?, '[]')"
        )
        .run(chatId, this.sessionId);
    }
  }

  async getSessionId(): Promise<string> {
    return this.sessionId;
  }

  async getItems(limit?: number): Promise<AgentInputItem[]> {
    const row = getDb()
      .prepare("SELECT items_json FROM agent_sessions WHERE chat_id = ?")
      .get(this.chatId) as { items_json: string } | undefined;
    const items = row ? (JSON.parse(row.items_json) as AgentInputItem[]) : [];
    if (limit != null && limit > 0) {
      return items.slice(-limit);
    }
    return items;
  }

  async addItems(items: AgentInputItem[]): Promise<void> {
    if (items.length === 0) return;
    const existing = await this.getItems();
    const merged = [...existing, ...items];
    getDb()
      .prepare(
        `UPDATE agent_sessions SET items_json = ?, updated_at = datetime('now') WHERE chat_id = ?`
      )
      .run(JSON.stringify(merged), this.chatId);
    logger.debug(`Session ${this.chatId}: +${items.length} items (total ${merged.length})`);
  }

  async popItem(): Promise<AgentInputItem | undefined> {
    const items = await this.getItems();
    if (items.length === 0) return undefined;
    const popped = items[items.length - 1];
    const remaining = items.slice(0, -1);
    getDb()
      .prepare(
        `UPDATE agent_sessions SET items_json = ?, updated_at = datetime('now') WHERE chat_id = ?`
      )
      .run(JSON.stringify(remaining), this.chatId);
    return popped;
  }

  async clearSession(): Promise<void> {
    getDb()
      .prepare(
        `UPDATE agent_sessions SET items_json = '[]', updated_at = datetime('now') WHERE chat_id = ?`
      )
      .run(this.chatId);
    logger.info(`Cleared agent session for chat ${this.chatId}`);
  }
}

export function getSessionForChat(chatId: number): SqliteSession {
  return new SqliteSession(chatId);
}
