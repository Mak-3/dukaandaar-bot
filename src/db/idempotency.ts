import { getDb } from "../db/database.js";

export function isDuplicateUpdate(updateId: number): boolean {
  const row = getDb()
    .prepare("SELECT 1 FROM processed_updates WHERE update_id = ?")
    .get(updateId);
  return !!row;
}

export function markUpdateProcessed(updateId: number): void {
  getDb()
    .prepare("INSERT OR IGNORE INTO processed_updates (update_id) VALUES (?)")
    .run(updateId);
}

export function pruneOldUpdates(): void {
  getDb()
    .prepare("DELETE FROM processed_updates WHERE processed_at < datetime('now', '-7 days')")
    .run();
}
