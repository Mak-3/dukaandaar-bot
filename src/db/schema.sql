-- Telegram shop agent schema. All monetary columns are integer paise.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  sku            TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  price          INTEGER NOT NULL DEFAULT 0,
  cost_price     INTEGER NOT NULL DEFAULT 0,
  mrp            INTEGER NOT NULL DEFAULT 0,
  stock          REAL NOT NULL DEFAULT 0,
  reorder_level  REAL NOT NULL DEFAULT 10,
  unit           TEXT NOT NULL DEFAULT 'pc',
  gst_rate       REAL NOT NULL DEFAULT 0,
  hsn_code       TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);

CREATE TABLE IF NOT EXISTS customers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  phone         TEXT,
  balance       INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(name, phone)
);

CREATE TABLE IF NOT EXISTS bills (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_number       TEXT NOT NULL UNIQUE,
  chat_id           INTEGER,
  customer_name     TEXT,
  customer_phone    TEXT,
  status            TEXT NOT NULL DEFAULT 'draft',
  payment_mode      TEXT,
  payment_reference TEXT,
  paid_amount       INTEGER NOT NULL DEFAULT 0,
  subtotal          INTEGER NOT NULL DEFAULT 0,
  tax_total         INTEGER NOT NULL DEFAULT 0,
  discount          INTEGER NOT NULL DEFAULT 0,
  grand_total       INTEGER NOT NULL DEFAULT 0,
  credit_amount     INTEGER NOT NULL DEFAULT 0,
  finalize_key      TEXT UNIQUE,
  notes             TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bills_created ON bills(created_at);
CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(status);

CREATE TABLE IF NOT EXISTS bill_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id      INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  product_id   INTEGER REFERENCES products(id) ON DELETE SET NULL,
  description  TEXT NOT NULL,
  quantity     REAL NOT NULL DEFAULT 1,
  unit_price   INTEGER NOT NULL DEFAULT 0,
  gst_rate     REAL NOT NULL DEFAULT 0,
  line_total   INTEGER NOT NULL DEFAULT 0,
  tax_amount   INTEGER NOT NULL DEFAULT 0,
  cgst         INTEGER NOT NULL DEFAULT 0,
  sgst         INTEGER NOT NULL DEFAULT 0,
  igst         INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items(bill_id);

CREATE TABLE IF NOT EXISTS khata_entries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id   INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  amount        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  note          TEXT,
  bill_id       INTEGER REFERENCES bills(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_khata_customer ON khata_entries(customer_id);

CREATE TABLE IF NOT EXISTS preferences (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- OpenAI Agents SDK session history (per Telegram chat).
CREATE TABLE IF NOT EXISTS agent_sessions (
  chat_id     INTEGER PRIMARY KEY,
  session_id  TEXT NOT NULL,
  items_json  TEXT NOT NULL DEFAULT '[]',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Telegram update deduplication (idempotency).
CREATE TABLE IF NOT EXISTS processed_updates (
  update_id     INTEGER PRIMARY KEY,
  processed_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Monotonic counters (e.g. invoice numbering).
CREATE TABLE IF NOT EXISTS counters (
  name    TEXT PRIMARY KEY,
  value   INTEGER NOT NULL DEFAULT 0
);
