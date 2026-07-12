import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import type { Bill, BillItem, BillStatus, BillWithItems, PaymentMode } from "../types/index.js";

interface BillRow {
  id: number;
  bill_number: string;
  chat_id: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  status: BillStatus;
  payment_mode: string | null;
  payment_reference: string | null;
  paid_amount: number;
  subtotal: number;
  tax_total: number;
  discount: number;
  grand_total: number;
  credit_amount: number;
  finalize_key: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface BillItemRow {
  id: number;
  bill_id: number;
  product_id: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  gst_rate: number;
  line_total: number;
  tax_amount: number;
  cgst: number;
  sgst: number;
  igst: number;
}

function mapBill(row: BillRow): Bill {
  return {
    id: row.id,
    billNumber: row.bill_number,
    chatId: row.chat_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    status: row.status,
    paymentMode: row.payment_mode as PaymentMode | null,
    paymentReference: row.payment_reference,
    paidAmount: row.paid_amount,
    subtotal: row.subtotal,
    taxTotal: row.tax_total,
    discount: row.discount,
    grandTotal: row.grand_total,
    creditAmount: row.credit_amount,
    finalizeKey: row.finalize_key,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapItem(row: BillItemRow): BillItem {
  return {
    id: row.id,
    billId: row.bill_id,
    productId: row.product_id,
    description: row.description,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    gstRate: row.gst_rate,
    lineTotal: row.line_total,
    taxAmount: row.tax_amount,
    cgst: row.cgst ?? 0,
    sgst: row.sgst ?? 0,
    igst: row.igst ?? 0,
  };
}

export interface CreateBillInput {
  billNumber: string;
  chatId?: number | null;
  customerName: string | null;
  customerPhone: string | null;
  status: BillStatus;
  paymentMode?: PaymentMode | null;
  paymentReference?: string | null;
  paidAmount?: number;
  subtotal: number;
  taxTotal: number;
  discount: number;
  grandTotal: number;
  creditAmount: number;
  notes: string | null;
}

export const billRepo = {
  nextBillNumber(conn: Database.Database = getDb()): string {
    conn.prepare("UPDATE counters SET value = value + 1 WHERE name = 'invoice'").run();
    const row = conn.prepare("SELECT value FROM counters WHERE name = 'invoice'").get() as
      | { value: number }
      | undefined;
    const seq = row?.value ?? 1;
    const year = new Date().getFullYear();
    return `INV-${year}-${String(seq).padStart(5, "0")}`;
  },

  create(input: CreateBillInput, conn: Database.Database = getDb()): Bill {
    const info = conn
      .prepare(
        `INSERT INTO bills
          (bill_number, chat_id, customer_name, customer_phone, status, payment_mode,
           payment_reference, paid_amount, subtotal, tax_total, discount, grand_total,
           credit_amount, notes)
         VALUES
          (@billNumber, @chatId, @customerName, @customerPhone, @status, @paymentMode,
           @paymentReference, @paidAmount, @subtotal, @taxTotal, @discount, @grandTotal,
           @creditAmount, @notes)`
      )
      .run({
        billNumber: input.billNumber,
        chatId: input.chatId ?? null,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        status: input.status,
        paymentMode: input.paymentMode ?? null,
        paymentReference: input.paymentReference ?? null,
        paidAmount: input.paidAmount ?? 0,
        subtotal: input.subtotal,
        taxTotal: input.taxTotal,
        discount: input.discount,
        grandTotal: input.grandTotal,
        creditAmount: input.creditAmount,
        notes: input.notes,
      });
    return this.getById(Number(info.lastInsertRowid), conn)!;
  },

  createDraft(chatId: number, conn: Database.Database = getDb()): Bill {
    const billNumber = `DRAFT-${chatId}-${Date.now()}`;
    return this.create(
      {
        billNumber,
        chatId,
        customerName: null,
        customerPhone: null,
        status: "draft",
        subtotal: 0,
        taxTotal: 0,
        discount: 0,
        grandTotal: 0,
        creditAmount: 0,
        notes: null,
      },
      conn
    );
  },

  getDraftForChat(chatId: number, conn: Database.Database = getDb()): BillWithItems | null {
    const row = conn
      .prepare(
        "SELECT * FROM bills WHERE chat_id = ? AND status = 'draft' ORDER BY id DESC LIMIT 1"
      )
      .get(chatId) as BillRow | undefined;
    if (!row) return null;
    return { ...mapBill(row), items: this.getItems(row.id, conn) };
  },

  getByFinalizeKey(key: string, conn: Database.Database = getDb()): Bill | null {
    const row = conn.prepare("SELECT * FROM bills WHERE finalize_key = ?").get(key) as
      | BillRow
      | undefined;
    return row ? mapBill(row) : null;
  },

  addItem(
    billId: number,
    item: Omit<BillItem, "id" | "billId">,
    conn: Database.Database = getDb()
  ): BillItem {
    const info = conn
      .prepare(
        `INSERT INTO bill_items
          (bill_id, product_id, description, quantity, unit_price, gst_rate,
           line_total, tax_amount, cgst, sgst, igst)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        billId,
        item.productId,
        item.description,
        item.quantity,
        item.unitPrice,
        item.gstRate,
        item.lineTotal,
        item.taxAmount,
        item.cgst,
        item.sgst,
        item.igst
      );
    const row = conn
      .prepare("SELECT * FROM bill_items WHERE id = ?")
      .get(Number(info.lastInsertRowid)) as BillItemRow;
    return mapItem(row);
  },

  updateItem(
    itemId: number,
    patch: Partial<Pick<BillItem, "quantity" | "unitPrice" | "gstRate" | "lineTotal" | "taxAmount" | "cgst" | "sgst" | "igst">>,
    conn: Database.Database = getDb()
  ): void {
    const row = conn.prepare("SELECT * FROM bill_items WHERE id = ?").get(itemId) as
      | BillItemRow
      | undefined;
    if (!row) return;
    conn
      .prepare(
        `UPDATE bill_items SET
           quantity = @quantity, unit_price = @unitPrice, gst_rate = @gstRate,
           line_total = @lineTotal, tax_amount = @taxAmount,
           cgst = @cgst, sgst = @sgst, igst = @igst
         WHERE id = @id`
      )
      .run({
        id: itemId,
        quantity: patch.quantity ?? row.quantity,
        unitPrice: patch.unitPrice ?? row.unit_price,
        gstRate: patch.gstRate ?? row.gst_rate,
        lineTotal: patch.lineTotal ?? row.line_total,
        taxAmount: patch.taxAmount ?? row.tax_amount,
        cgst: patch.cgst ?? row.cgst,
        sgst: patch.sgst ?? row.sgst,
        igst: patch.igst ?? row.igst,
      });
  },

  removeItem(itemId: number, conn: Database.Database = getDb()): boolean {
    const info = conn.prepare("DELETE FROM bill_items WHERE id = ?").run(itemId);
    return info.changes > 0;
  },

  updateTotals(
    billId: number,
    totals: {
      subtotal: number;
      taxTotal: number;
      discount: number;
      grandTotal: number;
      creditAmount: number;
      paidAmount?: number;
    },
    conn: Database.Database = getDb()
  ): void {
    conn
      .prepare(
        `UPDATE bills SET subtotal = ?, tax_total = ?, discount = ?, grand_total = ?,
         credit_amount = ?, paid_amount = COALESCE(?, paid_amount),
         updated_at = datetime('now') WHERE id = ?`
      )
      .run(
        totals.subtotal,
        totals.taxTotal,
        totals.discount,
        totals.grandTotal,
        totals.creditAmount,
        totals.paidAmount ?? null,
        billId
      );
  },

  updateMeta(
    billId: number,
    patch: {
      customerName?: string | null;
      customerPhone?: string | null;
      paymentMode?: PaymentMode | null;
      paymentReference?: string | null;
      discount?: number;
      notes?: string | null;
    },
    conn: Database.Database = getDb()
  ): void {
    const bill = this.getById(billId, conn);
    if (!bill) return;
    conn
      .prepare(
        `UPDATE bills SET
           customer_name = ?, customer_phone = ?, payment_mode = ?,
           payment_reference = ?, discount = ?, notes = ?,
           updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        patch.customerName !== undefined ? patch.customerName : bill.customerName,
        patch.customerPhone !== undefined ? patch.customerPhone : bill.customerPhone,
        patch.paymentMode !== undefined ? patch.paymentMode : bill.paymentMode,
        patch.paymentReference !== undefined ? patch.paymentReference : bill.paymentReference,
        patch.discount !== undefined ? patch.discount : bill.discount,
        patch.notes !== undefined ? patch.notes : bill.notes,
        billId
      );
  },

  finalize(
    billId: number,
    billNumber: string,
    finalizeKey: string,
    conn: Database.Database = getDb()
  ): void {
    conn
      .prepare(
        `UPDATE bills SET status = 'finalized', bill_number = ?, finalize_key = ?,
         updated_at = datetime('now') WHERE id = ? AND status = 'draft'`
      )
      .run(billNumber, finalizeKey, billId);
  },

  getById(id: number, conn: Database.Database = getDb()): Bill | null {
    const row = conn.prepare("SELECT * FROM bills WHERE id = ?").get(id) as
      | BillRow
      | undefined;
    return row ? mapBill(row) : null;
  },

  getByNumber(billNumber: string, conn: Database.Database = getDb()): Bill | null {
    const row = conn.prepare("SELECT * FROM bills WHERE bill_number = ?").get(billNumber) as
      | BillRow
      | undefined;
    return row ? mapBill(row) : null;
  },

  getItems(billId: number, conn: Database.Database = getDb()): BillItem[] {
    const rows = conn
      .prepare("SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id")
      .all(billId) as BillItemRow[];
    return rows.map(mapItem);
  },

  getWithItems(id: number, conn: Database.Database = getDb()): BillWithItems | null {
    const bill = this.getById(id, conn);
    if (!bill) return null;
    return { ...bill, items: this.getItems(id, conn) };
  },

  updateStatus(id: number, status: BillStatus, conn: Database.Database = getDb()): void {
    conn
      .prepare("UPDATE bills SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .run(status, id);
  },

  listBetween(from: string, to: string, conn: Database.Database = getDb()): Bill[] {
    const rows = conn
      .prepare(
        `SELECT * FROM bills
         WHERE created_at >= ? AND created_at < ? AND status = 'finalized'
         ORDER BY created_at`
      )
      .all(from, to) as BillRow[];
    return rows.map(mapBill);
  },

  listToday(conn: Database.Database = getDb()): Bill[] {
    const rows = conn
      .prepare(
        `SELECT * FROM bills
         WHERE date(created_at) = date('now', 'localtime') AND status = 'finalized'
         ORDER BY created_at`
      )
      .all() as BillRow[];
    return rows.map(mapBill);
  },

  recent(limit = 10, conn: Database.Database = getDb()): Bill[] {
    const rows = conn
      .prepare("SELECT * FROM bills WHERE status = 'finalized' ORDER BY created_at DESC LIMIT ?")
      .all(limit) as BillRow[];
    return rows.map(mapBill);
  },
};
