import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { withTransaction } from "../db/transaction.js";
import { billRepo } from "../repositories/billRepo.js";
import { khataRepo } from "../repositories/khataRepo.js";
import { preferenceRepo } from "../repositories/preferenceRepo.js";
import { productRepo } from "../repositories/productRepo.js";
import type { BillWithItems, PaymentMode } from "../types/index.js";
import { computeGst } from "./gst.js";
import { roundPaise } from "../utils/currency.js";

export class BillingError extends Error {}

export interface BillLineInput {
  productId?: number;
  sku?: string;
  description?: string;
  quantity: number;
  unitPrice?: number;
  gstRate?: number;
}

export interface ResolveLineResult {
  productId: number | null;
  description: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  lineTotal: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
}

export function resolveLine(
  line: BillLineInput,
  interState = false,
  conn: Database.Database = getDb()
): ResolveLineResult {
  const profile = preferenceRepo.getShopProfile(conn);
  let productId: number | null = null;
  let description = line.description ?? "";
  let unitPrice = line.unitPrice;
  let gstRate = line.gstRate;

  const product =
    line.productId != null
      ? productRepo.getById(line.productId, conn)
      : line.sku
        ? productRepo.getBySku(line.sku, conn)
        : line.description
          ? productRepo.search(line.description, 1, conn)[0] ?? null
          : null;

  if ((line.productId != null || line.sku) && !product) {
    throw new BillingError(`Product not found: ${line.productId ?? line.sku}`);
  }

  if (product) {
    productId = product.id;
    if (!description) description = product.name;
    if (unitPrice == null) unitPrice = product.price;
    if (gstRate == null) gstRate = product.gstRate;
  }

  if (unitPrice == null) {
    throw new BillingError(`No price for "${description}". Supply unitPrice or a valid product.`);
  }
  if (gstRate == null) gstRate = profile.defaultGstRate;
  if (!description) throw new BillingError("Each line needs a description or product reference.");

  if (product && unitPrice < product.costPrice) {
    throw new BillingError(
      `Cannot sell ${product.name} below cost (${product.costPrice / 100} ₹). Selling price is ${unitPrice / 100} ₹.`
    );
  }

  const lineTotal = roundPaise(unitPrice * line.quantity);
  const gst = computeGst(lineTotal, gstRate, { interState });
  return {
    productId,
    description,
    quantity: line.quantity,
    unitPrice,
    gstRate,
    lineTotal,
    taxAmount: gst.total,
    cgst: gst.cgst,
    sgst: gst.sgst,
    igst: gst.igst,
  };
}

function recalcBillTotals(billId: number, conn: Database.Database): void {
  const items = billRepo.getItems(billId, conn);
  const bill = billRepo.getById(billId, conn)!;
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const taxTotal = items.reduce((s, i) => s + i.taxAmount, 0);
  const grandTotal = Math.max(0, subtotal + taxTotal - bill.discount);
  billRepo.updateTotals(
    billId,
    { subtotal, taxTotal, discount: bill.discount, grandTotal, creditAmount: bill.creditAmount },
    conn
  );
}

export function getOrCreateDraft(chatId: number): BillWithItems {
  return withTransaction((conn) => {
    const existing = billRepo.getDraftForChat(chatId, conn);
    if (existing) return existing;
    const draft = billRepo.createDraft(chatId, conn);
    return billRepo.getWithItems(draft.id, conn)!;
  });
}

export function addDraftLine(chatId: number, line: BillLineInput): BillWithItems {
  return withTransaction((conn) => {
    const draft = billRepo.getDraftForChat(chatId, conn) ?? billRepo.createDraft(chatId, conn);
    const resolved = resolveLine(line, false, conn);
    billRepo.addItem(draft.id, resolved, conn);
    recalcBillTotals(draft.id, conn);
    return billRepo.getWithItems(draft.id, conn)!;
  });
}

export function updateDraftLine(
  chatId: number,
  descriptionMatch: string,
  quantity?: number
): BillWithItems {
  return withTransaction((conn) => {
    const draft = billRepo.getDraftForChat(chatId, conn);
    if (!draft) throw new BillingError("No draft bill in progress. Start one first.");
    const item = draft.items.find((i) =>
      i.description.toLowerCase().includes(descriptionMatch.toLowerCase())
    );
    if (!item) throw new BillingError(`No line matching "${descriptionMatch}" in the draft bill.`);

    const newQty = quantity ?? item.quantity;
    const lineTotal = roundPaise(item.unitPrice * newQty);
    const gst = computeGst(lineTotal, item.gstRate);
    billRepo.updateItem(
      item.id,
      {
        quantity: newQty,
        lineTotal,
        taxAmount: gst.total,
        cgst: gst.cgst,
        sgst: gst.sgst,
        igst: gst.igst,
      },
      conn
    );
    recalcBillTotals(draft.id, conn);
    return billRepo.getWithItems(draft.id, conn)!;
  });
}

export function removeDraftLine(chatId: number, descriptionMatch: string): BillWithItems {
  return withTransaction((conn) => {
    const draft = billRepo.getDraftForChat(chatId, conn);
    if (!draft) throw new BillingError("No draft bill in progress.");
    const item = draft.items.find((i) =>
      i.description.toLowerCase().includes(descriptionMatch.toLowerCase())
    );
    if (!item) throw new BillingError(`No line matching "${descriptionMatch}".`);
    billRepo.removeItem(item.id, conn);
    recalcBillTotals(draft.id, conn);
    return billRepo.getWithItems(draft.id, conn)!;
  });
}

export function updateDraftMeta(
  chatId: number,
  meta: {
    customerName?: string | null;
    customerPhone?: string | null;
    paymentMode?: PaymentMode | null;
    paymentReference?: string | null;
    discount?: number;
    notes?: string | null;
  }
): BillWithItems {
  return withTransaction((conn) => {
    const draft = billRepo.getDraftForChat(chatId, conn);
    if (!draft) throw new BillingError("No draft bill in progress.");
    billRepo.updateMeta(draft.id, meta, conn);
    if (meta.discount != null) recalcBillTotals(draft.id, conn);
    return billRepo.getWithItems(draft.id, conn)!;
  });
}

export interface FinalizeInput {
  chatId: number;
  finalizeKey: string;
  paymentMode?: PaymentMode;
  paymentReference?: string | null;
  paidAmount?: number;
  creditAmount?: number;
  customerName?: string | null;
  customerPhone?: string | null;
  interState?: boolean;
}

export function finalizeDraft(input: FinalizeInput): BillWithItems {
  const existing = billRepo.getByFinalizeKey(input.finalizeKey);
  if (existing) {
    return billRepo.getWithItems(existing.id)!;
  }

  const profile = preferenceRepo.getShopProfile();

  return withTransaction((conn): BillWithItems => {
    const draft = billRepo.getDraftForChat(input.chatId, conn);
    if (!draft) throw new BillingError("No draft bill to finalize.");
    if (draft.items.length === 0) throw new BillingError("Draft bill has no items.");

    const paymentMode = input.paymentMode ?? draft.paymentMode ?? profile.defaultPaymentMode;
    const customerName = input.customerName ?? draft.customerName;
    const customerPhone = input.customerPhone ?? draft.customerPhone;

    billRepo.updateMeta(
      draft.id,
      {
        customerName,
        customerPhone,
        paymentMode,
        paymentReference: input.paymentReference ?? draft.paymentReference,
      },
      conn
    );

    for (const item of draft.items) {
      if (item.productId != null) {
        const product = productRepo.getById(item.productId, conn)!;
        if (product.stock < item.quantity) {
          throw new BillingError(
            `Insufficient stock for ${product.name}: have ${product.stock} ${product.unit}, need ${item.quantity}.`
          );
        }
        productRepo.adjustStock(item.productId, -item.quantity, conn);
      }
    }

    const refreshed = billRepo.getWithItems(draft.id, conn)!;

    let creditAmount: number;
    let paidAmount: number;

    if (paymentMode === "credit" && input.creditAmount == null && refreshed.creditAmount === 0) {
      creditAmount = refreshed.grandTotal;
      paidAmount = 0;
    } else {
      creditAmount = Math.min(input.creditAmount ?? refreshed.creditAmount, refreshed.grandTotal);
      paidAmount = input.paidAmount ?? refreshed.grandTotal - creditAmount;
    }

    billRepo.updateTotals(
      draft.id,
      {
        subtotal: refreshed.subtotal,
        taxTotal: refreshed.taxTotal,
        discount: refreshed.discount,
        grandTotal: refreshed.grandTotal,
        creditAmount,
        paidAmount,
      },
      conn
    );

    const billNumber = billRepo.nextBillNumber(conn);
    billRepo.finalize(draft.id, billNumber, input.finalizeKey, conn);

    if (creditAmount > 0) {
      if (!customerName) {
        throw new BillingError("Credit sale requires a customer name for khata.");
      }
      const customer = khataRepo.getOrCreateCustomer(customerName, customerPhone ?? null, conn);
      khataRepo.addEntry(
        customer.id,
        "debit",
        creditAmount,
        `Credit for bill ${billNumber}`,
        draft.id,
        conn
      );
    }

    return billRepo.getWithItems(draft.id, conn)!;
  });
}

export function sellOnKhata(
  chatId: number,
  customerName: string,
  lines: BillLineInput[],
  opts: {
    customerPhone?: string | null;
    finalizeKey?: string;
  } = {}
): BillWithItems {
  return createBillOneShot(chatId, lines, {
    finalizeKey: opts.finalizeKey ?? `khata-${chatId}-${Date.now()}`,
    customerName,
    customerPhone: opts.customerPhone ?? null,
    paymentMode: "credit",
    paidAmount: 0,
  });
}

export function createBillOneShot(
  chatId: number,
  lines: BillLineInput[],
  opts: Omit<FinalizeInput, "chatId" | "finalizeKey"> & { finalizeKey?: string }
): BillWithItems {
  withTransaction((conn) => {
    const existing = billRepo.getDraftForChat(chatId, conn);
    if (existing) {
      for (const item of existing.items) billRepo.removeItem(item.id, conn);
    } else {
      billRepo.createDraft(chatId, conn);
    }
    return null;
  });

  for (const line of lines) addDraftLine(chatId, line);
  if (opts.customerName || opts.paymentMode) {
    updateDraftMeta(chatId, {
      customerName: opts.customerName,
      customerPhone: opts.customerPhone,
      paymentMode: opts.paymentMode,
      paymentReference: opts.paymentReference,
    });
  }

  return finalizeDraft({
    chatId,
    finalizeKey: opts.finalizeKey ?? `oneshot-${chatId}-${Date.now()}`,
    ...opts,
  });
}

export function cancelBill(billId: number): BillWithItems {
  return withTransaction((conn): BillWithItems => {
    const bill = billRepo.getWithItems(billId, conn);
    if (!bill) throw new BillingError(`Bill ${billId} not found.`);
    if (bill.status === "cancelled") return bill;

    for (const item of bill.items) {
      if (item.productId != null) {
        productRepo.adjustStock(item.productId, item.quantity, conn);
      }
    }

    if (bill.creditAmount > 0 && bill.customerName) {
      const customer = khataRepo.findCustomer(bill.customerName, bill.customerPhone);
      if (customer) {
        khataRepo.addEntry(
          customer.id,
          "credit",
          bill.creditAmount,
          `Reversal for cancelled bill ${bill.billNumber}`,
          bill.id,
          conn
        );
      }
    }

    billRepo.updateStatus(billId, "cancelled", conn);
    return billRepo.getWithItems(billId, conn)!;
  });
}
