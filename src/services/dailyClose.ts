import { billRepo } from "../repositories/billRepo.js";
import { khataRepo } from "../repositories/khataRepo.js";
import { getDb } from "../db/database.js";
import { formatMoney } from "../utils/currency.js";
import type { PaymentMode } from "../types/index.js";

export interface DailyCloseReport {
  date: string;
  billCount: number;
  totalSales: number;
  totalTax: number;
  totalDiscount: number;
  byPayment: Record<PaymentMode, number>;
  topProducts: { name: string; quantity: number; revenue: number }[];
  outstandingKhata: number;
}

export function dailyClose(): DailyCloseReport {
  const bills = billRepo.listToday();
  const byPayment: Record<PaymentMode, number> = { cash: 0, upi: 0, card: 0, credit: 0 };

  for (const b of bills) {
    const mode = (b.paymentMode ?? "cash") as PaymentMode;
    byPayment[mode] = (byPayment[mode] ?? 0) + b.grandTotal;
  }

  const today = new Date().toISOString().slice(0, 10);
  const from = `${today} 00:00:00`;
  const to = `${today} 23:59:59`;

  const topProducts = getDb()
    .prepare(
      `SELECT bi.description AS name, SUM(bi.quantity) AS quantity,
              SUM(bi.line_total + bi.tax_amount) AS revenue
       FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
       WHERE b.status = 'finalized' AND b.created_at >= ? AND b.created_at <= ?
       GROUP BY bi.description ORDER BY revenue DESC LIMIT 8`
    )
    .all(from, to) as { name: string; quantity: number; revenue: number }[];

  return {
    date: today,
    billCount: bills.length,
    totalSales: bills.reduce((s, b) => s + b.grandTotal, 0),
    totalTax: bills.reduce((s, b) => s + b.taxTotal, 0),
    totalDiscount: bills.reduce((s, b) => s + b.discount, 0),
    byPayment,
    topProducts,
    outstandingKhata: khataRepo.totalOutstanding(),
  };
}

export function formatDailyClose(report: DailyCloseReport): string {
  const lines = [
    `Daily close — ${report.date}`,
    `Bills: ${report.billCount}`,
    `Sales: ${formatMoney(report.totalSales)}`,
    `GST collected: ${formatMoney(report.totalTax)}`,
    `Discounts: ${formatMoney(report.totalDiscount)}`,
    `Cash: ${formatMoney(report.byPayment.cash)} | UPI: ${formatMoney(report.byPayment.upi)} | Card: ${formatMoney(report.byPayment.card)} | Credit: ${formatMoney(report.byPayment.credit)}`,
    `Khata outstanding: ${formatMoney(report.outstandingKhata)}`,
  ];
  if (report.topProducts.length > 0) {
    lines.push("Top items:");
    for (const p of report.topProducts) {
      lines.push(`  • ${p.name}: ${p.quantity} sold, ${formatMoney(p.revenue)}`);
    }
  }
  return lines.join("\n");
}
