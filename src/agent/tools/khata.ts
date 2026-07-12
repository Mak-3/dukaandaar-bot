import { tool } from "@openai/agents";
import { z } from "zod";
import { khataRepo } from "../../repositories/khataRepo.js";
import { BillingError, sellOnKhata } from "../../services/billingService.js";
import { withTransaction } from "../../db/transaction.js";
import { formatMoney, toPaise } from "../../utils/currency.js";
import { normalizePhone } from "../../utils/validation.js";
import { getCtx, toolResult } from "./helpers.js";

export const sellOnKhataTool = tool({
  name: "sell_on_khata",
  description:
    "Customer took goods on credit/udhaar. Deducts stock, creates a bill, and adds the amount to their khata. USE THIS when someone 'took' or 'le gaya' products on credit — NOT add_khata_entry.",
  parameters: z.object({
    customerName: z.string(),
    customerPhone: z.string().optional(),
    lines: z.array(
      z.object({
        sku: z.string().optional(),
        description: z.string().optional(),
        quantity: z.number().positive(),
        unitPrice: z.number().nonnegative().optional(),
      })
    ).min(1),
  }),
  execute: async (args, runContext) => {
    const ctx = getCtx(runContext);
    const phone = args.customerPhone ? normalizePhone(args.customerPhone) : null;
    try {
      const bill = sellOnKhata(
        ctx.chatId,
        args.customerName,
        args.lines.map((l) => ({
          sku: l.sku,
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice != null ? toPaise(l.unitPrice) : undefined,
        })),
        {
          customerPhone: phone,
          finalizeKey: `sell-khata-${ctx.chatId}-${ctx.updateId ?? Date.now()}`,
        }
      );
      return toolResult(
        true,
        `${args.customerName} ne ${args.lines.map((l) => `${l.quantity}× ${l.description ?? l.sku ?? "item"}`).join(", ")} udhaar pe liya. ` +
          `Bill ${bill.billNumber}: ${formatMoney(bill.grandTotal)} khata pe. Stock update ho gaya. ` +
          `Naya balance: ${formatMoney(khataRepo.findCustomer(args.customerName, phone)?.balance ?? bill.creditAmount)}.`,
        bill
      );
    } catch (err) {
      if (err instanceof BillingError) return toolResult(false, err.message);
      throw err;
    }
  },
});

export const addKhataEntry = tool({
  name: "add_khata_entry",
  description:
    "Record a plain khata entry WITHOUT products — e.g. customer repaid cash (type credit) or arbitrary adjustment. Do NOT use when customer TOOK goods; use sell_on_khata instead.",
  parameters: z.object({
    customerName: z.string(),
    customerPhone: z.string().optional(),
    type: z.enum(["debit", "credit"]),
    amount: z.number().positive(),
    note: z.string().optional(),
  }),
  execute: async (args) => {
    const phone = args.customerPhone ? normalizePhone(args.customerPhone) : null;
    const entry = withTransaction((conn) => {
      const customer = khataRepo.getOrCreateCustomer(args.customerName, phone, conn);
      return khataRepo.addEntry(
        customer.id,
        args.type,
        toPaise(args.amount),
        args.note ?? null,
        null,
        conn
      );
    });
    const verb = args.type === "debit" ? "added to" : "reduced from";
    return toolResult(
      true,
      `${formatMoney(toPaise(args.amount))} ${verb} ${args.customerName}'s khata. Balance: ${formatMoney(entry.balanceAfter)}.`,
      entry
    );
  },
});

export const getKhataBalance = tool({
  name: "get_khata_balance",
  description: "Get a customer's khata balance and recent entries.",
  parameters: z.object({
    customerName: z.string(),
    customerPhone: z.string().optional(),
  }),
  execute: async (args) => {
    const phone = args.customerPhone ? normalizePhone(args.customerPhone) : null;
    const customer = khataRepo.findCustomer(args.customerName, phone);
    if (!customer) return toolResult(true, `No khata record for ${args.customerName}.`, null);
    const entries = khataRepo.getEntries(customer.id, 10);
    const history = entries
      .map(
        (e) =>
          `  ${e.createdAt.slice(0, 10)} • ${e.type === "debit" ? "+" : "-"}${formatMoney(e.amount)} → ${formatMoney(e.balanceAfter)}`
      )
      .join("\n");
    return toolResult(
      true,
      `${customer.name} owes ${formatMoney(customer.balance)}.\n${history || "  (no entries)"}`,
      { customer, entries }
    );
  },
});

export const listOutstandingKhata = tool({
  name: "list_outstanding_khata",
  description: "List all customers with outstanding khata balance.",
  parameters: z.object({}),
  execute: async () => {
    const customers = khataRepo.outstanding();
    const total = khataRepo.totalOutstanding();
    if (customers.length === 0) return toolResult(true, "No outstanding khata.", []);
    const lines = customers
      .map((c) => `• ${c.name}: ${formatMoney(c.balance)}`)
      .join("\n");
    return toolResult(true, `Outstanding (total ${formatMoney(total)}):\n${lines}`, { customers, total });
  },
});

export const khataTools = [sellOnKhataTool, addKhataEntry, getKhataBalance, listOutstandingKhata];
