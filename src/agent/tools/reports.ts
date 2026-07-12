import { tool } from "@openai/agents";
import { z } from "zod";
import { getDb } from "../../db/database.js";
import { billRepo } from "../../repositories/billRepo.js";
import { khataRepo } from "../../repositories/khataRepo.js";
import { dailyClose, formatDailyClose } from "../../services/dailyClose.js";
import { generateSalesPpt } from "../../services/ppt.js";
import { formatMoney } from "../../utils/currency.js";
import { getCtx, toolResult } from "./helpers.js";

function periodRange(period: string): { from: string; to: string; label: string } {
  const now = new Date();
  const end = new Date(now);
  const start = new Date(now);
  switch (period) {
    case "today":
      start.setHours(0, 0, 0, 0);
      break;
    case "week":
      start.setDate(start.getDate() - 7);
      break;
    case "month":
      start.setMonth(start.getMonth() - 1);
      break;
    default:
      start.setDate(start.getDate() - 7);
  }
  const toIso = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19);
  return { from: toIso(start), to: toIso(end), label: period };
}

export const closeDay = tool({
  name: "close_day",
  description: "Daily close: today's sales total, GST collected, cash vs UPI vs card breakdown, top items.",
  parameters: z.object({}),
  execute: async () => {
    const report = dailyClose();
    return toolResult(true, formatDailyClose(report), report);
  },
});

export const salesReport = tool({
  name: "sales_report",
  description: "Generate a sales analysis deck (PPTX) for a period with charts.",
  parameters: z.object({
    period: z.enum(["today", "week", "month"]).default("week"),
  }),
  execute: async (args, runContext) => {
    const ctx = getCtx(runContext);
    const { from, to, label } = periodRange(args.period);
    const bills = billRepo.listBetween(from, to);
    const totalSales = bills.reduce((s, b) => s + b.grandTotal, 0);
    const totalTax = bills.reduce((s, b) => s + b.taxTotal, 0);
    const top = getDb()
      .prepare(
        `SELECT bi.description AS name, SUM(bi.quantity) AS quantity,
                SUM(bi.line_total + bi.tax_amount) AS revenue
         FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
         WHERE b.status = 'finalized' AND b.created_at >= ? AND b.created_at < ?
         GROUP BY bi.description ORDER BY revenue DESC LIMIT 8`
      )
      .all(from, to) as { name: string; quantity: number; revenue: number }[];
    const outstanding = khataRepo.totalOutstanding();
    const byPayment = { cash: 0, upi: 0, card: 0, credit: 0 };
    for (const b of bills) {
      const m = (b.paymentMode ?? "cash") as keyof typeof byPayment;
      byPayment[m] += b.grandTotal;
    }
    try {
      const file = await generateSalesPpt({
        title: "Sales Analysis",
        periodLabel: label,
        totalSales,
        totalTax,
        billCount: bills.length,
        topProducts: top,
        outstandingKhata: outstanding,
        paymentBreakdown: byPayment,
      });
      await ctx.sendDocument(file, `Sales analysis (${label})`);
      return toolResult(
        true,
        `Sales report (${label}): ${bills.length} bills, ${formatMoney(totalSales)} revenue. PPT sent.`,
        { file }
      );
    } catch (err) {
      return toolResult(false, `PPT failed: ${(err as Error).message}`);
    }
  },
});

export const reportTools = [closeDay, salesReport];
