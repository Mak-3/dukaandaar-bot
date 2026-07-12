import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { logger } from "../utils/logger.js";
import { getStoragePaths } from "../utils/runtime.js";
import { runMigrations } from "./migrations.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

let db: Database.Database | null = null;

export function getDatabasePath(): string {
  return getStoragePaths().databasePath;
}

export function getDb(): Database.Database {
  if (db) return db;

  const path = getDatabasePath();
  logger.info(`Opening SQLite database at ${path}`);
  db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  applySchema(db);
  return db;
}

export function applySchema(connection: Database.Database): void {
  const schemaPath = resolve(__dirname, "schema.sql");
  const sql = readFileSync(schemaPath, "utf8");
  connection.exec(sql);
  runMigrations();
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
