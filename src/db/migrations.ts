import { getDb } from "./database.js";
import { logger } from "../utils/logger.js";

export function runMigrations(): void {
  const db = getDb();
  const cols = db.prepare("PRAGMA table_info(products)").all() as { name: string }[];
  const colNames = new Set(cols.map((c) => c.name));

  const addCol = (sql: string) => {
    try {
      db.exec(sql);
    } catch (err) {
      const msg = (err as Error).message;
      if (!msg.includes("duplicate column")) logger.debug(`Migration skip: ${msg}`);
    }
  };

  if (!colNames.has("mrp")) addCol("ALTER TABLE products ADD COLUMN mrp INTEGER NOT NULL DEFAULT 0");
  if (!colNames.has("reorder_level")) {
    addCol("ALTER TABLE products ADD COLUMN reorder_level REAL NOT NULL DEFAULT 10");
  }

  const billCols = db.prepare("PRAGMA table_info(bills)").all() as { name: string }[];
  const billColNames = new Set(billCols.map((c) => c.name));
  if (!billColNames.has("chat_id")) addCol("ALTER TABLE bills ADD COLUMN chat_id INTEGER");
  if (!billColNames.has("payment_mode")) addCol("ALTER TABLE bills ADD COLUMN payment_mode TEXT");
  if (!billColNames.has("payment_reference")) {
    addCol("ALTER TABLE bills ADD COLUMN payment_reference TEXT");
  }
  if (!billColNames.has("paid_amount")) {
    addCol("ALTER TABLE bills ADD COLUMN paid_amount INTEGER NOT NULL DEFAULT 0");
  }
  if (!billColNames.has("finalize_key")) addCol("ALTER TABLE bills ADD COLUMN finalize_key TEXT");

  const itemCols = db.prepare("PRAGMA table_info(bill_items)").all() as { name: string }[];
  const itemColNames = new Set(itemCols.map((c) => c.name));
  if (!itemColNames.has("cgst")) addCol("ALTER TABLE bill_items ADD COLUMN cgst INTEGER NOT NULL DEFAULT 0");
  if (!itemColNames.has("sgst")) addCol("ALTER TABLE bill_items ADD COLUMN sgst INTEGER NOT NULL DEFAULT 0");
  if (!itemColNames.has("igst")) addCol("ALTER TABLE bill_items ADD COLUMN igst INTEGER NOT NULL DEFAULT 0");

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_bills_chat_draft ON bills(chat_id, status);
    CREATE TABLE IF NOT EXISTS agent_sessions (
      chat_id INTEGER PRIMARY KEY,
      session_id TEXT NOT NULL,
      items_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS processed_updates (
      update_id INTEGER PRIMARY KEY,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  try {
    db.exec("DROP TABLE IF EXISTS conversation_messages");
  } catch {
    void 0;
  }
}
