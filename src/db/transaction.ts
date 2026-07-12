import type Database from "better-sqlite3";
import { getDb } from "./database.js";

export function withTransaction<T>(fn: (db: Database.Database) => T): T {
  const db = getDb();
  const tx = db.transaction(fn);
  return tx(db);
}
