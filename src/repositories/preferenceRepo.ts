import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import type { PaymentMode, ShopProfile } from "../types/index.js";

export const preferenceRepo = {
  get(key: string, conn: Database.Database = getDb()): string | null {
    const row = conn.prepare("SELECT value FROM preferences WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  },

  set(key: string, value: string, conn: Database.Database = getDb()): void {
    conn
      .prepare(
        `INSERT INTO preferences (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .run(key, value);
  },

  all(conn: Database.Database = getDb()): Record<string, string> {
    const rows = conn.prepare("SELECT key, value FROM preferences").all() as {
      key: string;
      value: string;
    }[];
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  },

  getShopProfile(conn: Database.Database = getDb()): ShopProfile {
    const all = this.all(conn);
    const mode = all.defaultPaymentMode as PaymentMode | undefined;
    return {
      shopName: all.shopName ?? "My Kirana Store",
      gstNumber: all.gstNumber ?? null,
      address: all.address ?? null,
      phone: all.phone ?? null,
      currency: all.currency ?? "₹",
      defaultGstRate: all.defaultGstRate ? Number(all.defaultGstRate) : 5,
      defaultPaymentMode: mode && ["cash", "upi", "card", "credit"].includes(mode) ? mode : "upi",
      defaultAttaSku: all.defaultAttaSku ?? null,
    };
  },
};
