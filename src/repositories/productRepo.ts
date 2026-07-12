import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import type { NewProduct, Product, ProductUpdate } from "../types/index.js";

interface ProductRow {
  id: number;
  sku: string;
  name: string;
  price: number;
  cost_price: number;
  mrp: number;
  stock: number;
  reorder_level: number;
  unit: string;
  gst_rate: number;
  hsn_code: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: ProductRow): Product {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    price: row.price,
    costPrice: row.cost_price,
    mrp: row.mrp ?? row.price,
    stock: row.stock,
    reorderLevel: row.reorder_level ?? 10,
    unit: row.unit,
    gstRate: row.gst_rate,
    hsnCode: row.hsn_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const productRepo = {
  create(input: NewProduct, conn: Database.Database = getDb()): Product {
    const info = conn
      .prepare(
        `INSERT INTO products
          (sku, name, price, cost_price, mrp, stock, reorder_level, unit, gst_rate, hsn_code)
         VALUES (@sku, @name, @price, @costPrice, @mrp, @stock, @reorderLevel, @unit, @gstRate, @hsnCode)`
      )
      .run({
        sku: input.sku,
        name: input.name,
        price: input.price,
        costPrice: input.costPrice,
        mrp: input.mrp,
        stock: input.stock,
        reorderLevel: input.reorderLevel,
        unit: input.unit,
        gstRate: input.gstRate,
        hsnCode: input.hsnCode,
      });
    return this.getById(Number(info.lastInsertRowid), conn)!;
  },

  getById(id: number, conn: Database.Database = getDb()): Product | null {
    const row = conn.prepare("SELECT * FROM products WHERE id = ?").get(id) as
      | ProductRow
      | undefined;
    return row ? mapRow(row) : null;
  },

  getBySku(sku: string, conn: Database.Database = getDb()): Product | null {
    const row = conn.prepare("SELECT * FROM products WHERE sku = ?").get(sku) as
      | ProductRow
      | undefined;
    return row ? mapRow(row) : null;
  },

  search(query: string, limit = 20, conn: Database.Database = getDb()): Product[] {
    const like = `%${query.trim()}%`;
    const rows = conn
      .prepare(
        `SELECT * FROM products
         WHERE name LIKE ? COLLATE NOCASE OR sku LIKE ? COLLATE NOCASE
         ORDER BY name LIMIT ?`
      )
      .all(like, like, limit) as ProductRow[];
    return rows.map(mapRow);
  },

  list(limit = 100, conn: Database.Database = getDb()): Product[] {
    const rows = conn
      .prepare("SELECT * FROM products ORDER BY name LIMIT ?")
      .all(limit) as ProductRow[];
    return rows.map(mapRow);
  },

  lowStock(conn: Database.Database = getDb()): Product[] {
    const rows = conn
      .prepare("SELECT * FROM products WHERE stock <= reorder_level ORDER BY stock ASC")
      .all() as ProductRow[];
    return rows.map(mapRow);
  },

  update(id: number, patch: ProductUpdate, conn: Database.Database = getDb()): Product | null {
    const existing = this.getById(id, conn);
    if (!existing) return null;
    const merged: Product = { ...existing, ...patch };
    conn
      .prepare(
        `UPDATE products SET
           name = @name, price = @price, cost_price = @costPrice, mrp = @mrp,
           stock = @stock, reorder_level = @reorderLevel, unit = @unit,
           gst_rate = @gstRate, hsn_code = @hsnCode, updated_at = datetime('now')
         WHERE id = @id`
      )
      .run({
        id,
        name: merged.name,
        price: merged.price,
        costPrice: merged.costPrice,
        mrp: merged.mrp,
        stock: merged.stock,
        reorderLevel: merged.reorderLevel,
        unit: merged.unit,
        gstRate: merged.gstRate,
        hsnCode: merged.hsnCode,
      });
    return this.getById(id, conn);
  },

  adjustStock(id: number, delta: number, conn: Database.Database = getDb()): Product | null {
    conn
      .prepare(
        "UPDATE products SET stock = stock + ?, updated_at = datetime('now') WHERE id = ?"
      )
      .run(delta, id);
    return this.getById(id, conn);
  },
};
