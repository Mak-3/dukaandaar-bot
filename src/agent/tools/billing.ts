import { tool } from "@openai/agents";
import { z } from "zod";
import {
  addDraftLine,
  BillingError,
  createBillOneShot,
  finalizeDraft,
  getOrCreateDraft,
  removeDraftLine,
  updateDraftLine,
  updateDraftMeta,
} from "../../services/billingService.js";
import { billRepo } from "../../repositories/billRepo.js";
import { cancelBill } from "../../services/billingService.js";
import { generateInvoicePdf } from "../../services/invoice.js";
import { formatMoney, toPaise } from "../../utils/currency.js";
import { getCtx, toolResult } from "./helpers.js";

function formatDraft(chatId: number): string {
  const draft = billRepo.getDraftForChat(chatId);
  if (!draft || draft.items.length === 0) return "Draft bill is empty.";
  const lines = draft.items.map(
    (i) => `  • ${i.description} × ${i.quantity} @ ${formatMoney(i.unitPrice)} = ${formatMoney(i.lineTotal + i.taxAmount)}`
  );
  return [
    `Draft bill (${draft.items.length} items):`,
    ...lines,
    `Subtotal: ${formatMoney(draft.subtotal)} | GST: ${formatMoney(draft.taxTotal)} | Total: ${formatMoney(draft.grandTotal)}`,
  ].join("\n");
}

export const startBill = tool({
  name: "start_bill",
  description: "Start a new multi-turn bill for this chat. Clears any existing draft.",
  parameters: z.object({
    customerName: z.string().optional(),
    paymentMode: z.enum(["cash", "upi", "card", "credit"]).optional(),
  }),
  execute: async (args, runContext) => {
    const { chatId } = getCtx(runContext);
    const existing = billRepo.getDraftForChat(chatId);
    if (existing) {
      for (const item of existing.items) billRepo.removeItem(item.id);
    }
    getOrCreateDraft(chatId);
    if (args.customerName || args.paymentMode) {
      updateDraftMeta(chatId, {
        customerName: args.customerName ?? null,
        paymentMode: args.paymentMode ?? null,
      });
    }
    return toolResult(true, "Started a new draft bill. Add items with add_bill_line.");
  },
});

export const addBillLine = tool({
  name: "add_bill_line",
  description:
    "Add a line to the current draft bill. Reference by SKU or description. Prices in rupees if overriding.",
  parameters: z.object({
    sku: z.string().optional(),
    description: z.string().optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().nonnegative().optional(),
    gstRate: z.number().optional(),
  }),
  execute: async (args, runContext) => {
    const { chatId } = getCtx(runContext);
    try {
      const draft = addDraftLine(chatId, {
        sku: args.sku,
        description: args.description,
        quantity: args.quantity,
        unitPrice: args.unitPrice != null ? toPaise(args.unitPrice) : undefined,
        gstRate: args.gstRate,
      });
      return toolResult(true, `Added line.\n${formatDraft(chatId)}`, draft);
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const updateBillLine = tool({
  name: "update_bill_line",
  description: 'Change quantity of a line in the draft bill. E.g. "make it 6 Maggi".',
  parameters: z.object({
    descriptionMatch: z.string(),
    quantity: z.number().positive(),
  }),
  execute: async (args, runContext) => {
    const { chatId } = getCtx(runContext);
    try {
      const draft = updateDraftLine(chatId, args.descriptionMatch, args.quantity);
      return toolResult(true, `Updated line.\n${formatDraft(chatId)}`, draft);
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const removeBillLine = tool({
  name: "remove_bill_line",
  description: 'Remove a line from the draft bill. E.g. "drop the butter".',
  parameters: z.object({ descriptionMatch: z.string() }),
  execute: async (args, runContext) => {
    const { chatId } = getCtx(runContext);
    try {
      const draft = removeDraftLine(chatId, args.descriptionMatch);
      return toolResult(true, `Removed line.\n${formatDraft(chatId)}`, draft);
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const showDraftBill = tool({
  name: "show_draft_bill",
  description: "Show the current draft bill being built.",
  parameters: z.object({}),
  execute: async (_args, runContext) => {
    const { chatId } = getCtx(runContext);
    const draft = billRepo.getDraftForChat(chatId);
    if (!draft) return toolResult(true, "No draft bill in progress.");
    return toolResult(true, formatDraft(chatId), draft);
  },
});

export const finalizeBill = tool({
  name: "finalize_bill",
  description:
    "Finalize the draft bill: deduct stock, assign invoice number, record payment/khata. Idempotent if retried.",
  parameters: z.object({
    paymentMode: z.enum(["cash", "upi", "card", "credit"]).optional(),
    paymentReference: z.string().optional(),
    paidAmount: z.number().nonnegative().optional(),
    creditAmount: z.number().nonnegative().optional(),
    customerName: z.string().optional(),
    customerPhone: z.string().optional(),
    discount: z.number().nonnegative().optional(),
  }),
  execute: async (args, runContext) => {
    const ctx = getCtx(runContext);
    const finalizeKey = `finalize-${ctx.chatId}-${ctx.updateId ?? Date.now()}`;
    try {
      if (args.discount != null) {
        updateDraftMeta(ctx.chatId, { discount: toPaise(args.discount) });
      }
      const bill = finalizeDraft({
        chatId: ctx.chatId,
        finalizeKey,
        paymentMode: args.paymentMode,
        paymentReference: args.paymentReference ?? null,
        paidAmount: args.paidAmount != null ? toPaise(args.paidAmount) : undefined,
        creditAmount: args.creditAmount != null ? toPaise(args.creditAmount) : undefined,
        customerName: args.customerName ?? null,
        customerPhone: args.customerPhone ?? null,
      });
      let pdfNote = "";
      try {
        const pdfPath = await generateInvoicePdf(bill);
        await ctx.sendDocument(pdfPath, `Invoice ${bill.billNumber}`);
        pdfNote = " PDF sent.";
      } catch {
        pdfNote = " (PDF generation failed.)";
      }
      return toolResult(
        true,
        `Bill ${bill.billNumber} finalized: ${formatMoney(bill.grandTotal)} via ${bill.paymentMode ?? "cash"}.${pdfNote}`,
        bill
      );
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const createBill = tool({
  name: "create_bill",
  description: "Create and finalize a bill in one shot (for simple sales).",
  parameters: z.object({
    customerName: z.string().optional(),
    lines: z.array(
      z.object({
        sku: z.string().optional(),
        description: z.string().optional(),
        quantity: z.number().positive(),
        unitPrice: z.number().nonnegative().optional(),
      })
    ),
    paymentMode: z.enum(["cash", "upi", "card", "credit"]).optional(),
    paymentReference: z.string().optional(),
    paidAmount: z.number().nonnegative().optional(),
    creditAmount: z.number().nonnegative().optional(),
    discount: z.number().nonnegative().optional(),
  }),
  execute: async (args, runContext) => {
    const ctx = getCtx(runContext);
    const finalizeKey = `create-${ctx.chatId}-${ctx.updateId ?? Date.now()}`;
    try {
      const bill = createBillOneShot(
        ctx.chatId,
        args.lines.map((l) => ({
          sku: l.sku,
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice != null ? toPaise(l.unitPrice) : undefined,
        })),
        {
          finalizeKey,
          customerName: args.customerName ?? null,
          paymentMode: args.paymentMode,
          paymentReference: args.paymentReference ?? null,
          paidAmount: args.paidAmount != null ? toPaise(args.paidAmount) : undefined,
          creditAmount: args.creditAmount != null ? toPaise(args.creditAmount) : undefined,
        }
      );
      try {
        const pdfPath = await generateInvoicePdf(bill);
        await ctx.sendDocument(pdfPath, `Invoice ${bill.billNumber}`);
      } catch {
        void 0;
      }
      return toolResult(true, `Bill ${bill.billNumber}: ${formatMoney(bill.grandTotal)}.`, bill);
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const getBillPdf = tool({
  name: "get_bill_pdf",
  description: "Fetch a finalized bill by invoice number and send its PDF.",
  parameters: z.object({ billNumber: z.string() }),
  execute: async (args, runContext) => {
    const ctx = getCtx(runContext);
    const bill = billRepo.getByNumber(args.billNumber);
    if (!bill) return toolResult(false, `No bill ${args.billNumber}.`);
    const full = billRepo.getWithItems(bill.id)!;
    const pdfPath = await generateInvoicePdf(full);
    await ctx.sendDocument(pdfPath, `Invoice ${full.billNumber}`);
    return toolResult(true, `Sent PDF for ${full.billNumber} (${formatMoney(full.grandTotal)}).`, full);
  },
});

export const cancelBillTool = tool({
  name: "cancel_bill",
  description: "Cancel a finalized bill, restock items, and reverse khata credit.",
  parameters: z.object({ billNumber: z.string() }),
  execute: async (args) => {
    const bill = billRepo.getByNumber(args.billNumber);
    if (!bill) return toolResult(false, `No bill ${args.billNumber}.`);
    try {
      const cancelled = cancelBill(bill.id);
      return toolResult(true, `Cancelled ${cancelled.billNumber} and restocked.`, cancelled);
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const billingTools = [
  startBill,
  addBillLine,
  updateBillLine,
  removeBillLine,
  showDraftBill,
  finalizeBill,
  createBill,
  getBillPdf,
  cancelBillTool,
];
