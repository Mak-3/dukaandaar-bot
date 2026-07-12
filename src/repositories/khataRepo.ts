import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import type { Customer, KhataEntry, KhataEntryType } from "../types/index.js";

interface CustomerRow {
  id: number;
  name: string;
  phone: string | null;
  balance: number;
  created_at: string;
  updated_at: string;
}

interface KhataRow {
  id: number;
  customer_id: number;
  type: KhataEntryType;
  amount: number;
  balance_after: number;
  note: string | null;
  bill_id: number | null;
  created_at: string;
}

function mapCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    balance: row.balance,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEntry(row: KhataRow): KhataEntry {
  return {
    id: row.id,
    customerId: row.customer_id,
    type: row.type,
    amount: row.amount,
    balanceAfter: row.balance_after,
    note: row.note,
    billId: row.bill_id,
    createdAt: row.created_at,
  };
}

export const khataRepo = {
  findCustomer(name: string, phone: string | null, conn: Database.Database = getDb()): Customer | null {
    let row: CustomerRow | undefined;
    if (phone) {
      row = conn.prepare("SELECT * FROM customers WHERE phone = ?").get(phone) as
        | CustomerRow
        | undefined;
    }
    if (!row) {
      row = conn
        .prepare("SELECT * FROM customers WHERE name = ? COLLATE NOCASE ORDER BY id LIMIT 1")
        .get(name) as CustomerRow | undefined;
    }
    return row ? mapCustomer(row) : null;
  },

  getCustomer(id: number, conn: Database.Database = getDb()): Customer | null {
    const row = conn.prepare("SELECT * FROM customers WHERE id = ?").get(id) as
      | CustomerRow
      | undefined;
    return row ? mapCustomer(row) : null;
  },

  getOrCreateCustomer(name: string, phone: string | null, conn: Database.Database = getDb()): Customer {
    const existing = this.findCustomer(name, phone, conn);
    if (existing) return existing;
    const info = conn
      .prepare("INSERT INTO customers (name, phone, balance) VALUES (?, ?, 0)")
      .run(name, phone);
    return this.getCustomer(Number(info.lastInsertRowid), conn)!;
  },

  searchCustomers(query: string, limit = 20, conn: Database.Database = getDb()): Customer[] {
    const like = `%${query.trim()}%`;
    const rows = conn
      .prepare(
        "SELECT * FROM customers WHERE name LIKE ? COLLATE NOCASE OR phone LIKE ? ORDER BY name LIMIT ?"
      )
      .all(like, like, limit) as CustomerRow[];
    return rows.map(mapCustomer);
  },

  addEntry(
    customerId: number,
    type: KhataEntryType,
    amount: number,
    note: string | null,
    billId: number | null,
    conn: Database.Database = getDb()
  ): KhataEntry {
    const customer = this.getCustomer(customerId, conn);
    if (!customer) throw new Error(`Customer ${customerId} not found`);

    const delta = type === "debit" ? amount : -amount;
    const balanceAfter = customer.balance + delta;

    conn
      .prepare("UPDATE customers SET balance = ?, updated_at = datetime('now') WHERE id = ?")
      .run(balanceAfter, customerId);

    const info = conn
      .prepare(
        `INSERT INTO khata_entries (customer_id, type, amount, balance_after, note, bill_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(customerId, type, amount, balanceAfter, note, billId);

    const row = conn
      .prepare("SELECT * FROM khata_entries WHERE id = ?")
      .get(Number(info.lastInsertRowid)) as KhataRow;
    return mapEntry(row);
  },

  getEntries(customerId: number, limit = 50, conn: Database.Database = getDb()): KhataEntry[] {
    const rows = conn
      .prepare("SELECT * FROM khata_entries WHERE customer_id = ? ORDER BY id DESC LIMIT ?")
      .all(customerId, limit) as KhataRow[];
    return rows.map(mapEntry);
  },

  outstanding(conn: Database.Database = getDb()): Customer[] {
    const rows = conn
      .prepare("SELECT * FROM customers WHERE balance != 0 ORDER BY balance DESC")
      .all() as CustomerRow[];
    return rows.map(mapCustomer);
  },

  totalOutstanding(conn: Database.Database = getDb()): number {
    const row = conn
      .prepare("SELECT COALESCE(SUM(balance), 0) AS total FROM customers WHERE balance > 0")
      .get() as { total: number };
    return row.total;
  },
};
