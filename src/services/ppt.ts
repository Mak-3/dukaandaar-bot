import PptxGenJS from "pptxgenjs";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { formatMoney, toRupees } from "../utils/currency.js";
import { preferenceRepo } from "../repositories/preferenceRepo.js";

function outputDir(): string {
  const dir = resolve(process.cwd(), process.env.OUTPUT_DIR ?? "generated");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export interface SalesReportData {
  title: string;
  periodLabel: string;
  totalSales: number;
  totalTax: number;
  billCount: number;
  topProducts: { name: string; quantity: number; revenue: number }[];
  outstandingKhata: number;
  paymentBreakdown?: { cash: number; upi: number; card: number; credit: number };
}

export async function generateSalesPpt(data: SalesReportData): Promise<string> {
  const profile = preferenceRepo.getShopProfile();
  const currency = profile.currency;
  const pptx = new PptxGenJS();
  pptx.author = profile.shopName;
  pptx.title = data.title;

  const BRAND = "1F4E79";
  const ACCENT = "2E75B6";

  const cover = pptx.addSlide();
  cover.background = { color: BRAND };
  cover.addText(profile.shopName, { x: 0.5, y: 1.6, w: 9, h: 1, fontSize: 32, bold: true, color: "FFFFFF" });
  cover.addText(`${data.title} — ${data.periodLabel}`, { x: 0.5, y: 2.7, w: 9, h: 0.6, fontSize: 18, color: "D6E4F0" });

  const summary = pptx.addSlide();
  summary.addText("Summary", { x: 0.5, y: 0.3, fontSize: 24, bold: true, color: BRAND });
  const kpis = [
    { label: "Total Sales", value: formatMoney(data.totalSales, currency) },
    { label: "GST Collected", value: formatMoney(data.totalTax, currency) },
    { label: "Bills", value: String(data.billCount) },
    { label: "Khata Outstanding", value: formatMoney(data.outstandingKhata, currency) },
  ];
  kpis.forEach((kpi, i) => {
    const x = 0.5 + (i % 2) * 4.7;
    const y = 1.3 + Math.floor(i / 2) * 1.9;
    summary.addShape(pptx.ShapeType.roundRect, { x, y, w: 4.3, h: 1.6, fill: { color: "EEF3FA" }, line: { color: ACCENT, width: 1 } });
    summary.addText(kpi.value, { x, y: y + 0.2, w: 4.3, h: 0.8, fontSize: 26, bold: true, color: BRAND, align: "center" });
    summary.addText(kpi.label, { x, y: y + 1.0, w: 4.3, h: 0.5, fontSize: 12, color: "555555", align: "center" });
  });

  if (data.paymentBreakdown) {
    const paySlide = pptx.addSlide();
    paySlide.addText("Payment Breakdown", { x: 0.5, y: 0.3, fontSize: 24, bold: true, color: BRAND });
    paySlide.addChart(pptx.ChartType.bar, [
      {
        name: "Sales",
        labels: ["Cash", "UPI", "Card", "Credit"],
        values: [
          toRupees(data.paymentBreakdown.cash),
          toRupees(data.paymentBreakdown.upi),
          toRupees(data.paymentBreakdown.card),
          toRupees(data.paymentBreakdown.credit),
        ],
      },
    ], { x: 0.8, y: 1.2, w: 8.5, h: 4.5, showValue: true, chartColors: [ACCENT] });
  }

  const prodSlide = pptx.addSlide();
  prodSlide.addText("Top Products", { x: 0.5, y: 0.3, fontSize: 24, bold: true, color: BRAND });

  if (data.topProducts.length > 0) {
    prodSlide.addChart(pptx.ChartType.pie, [
      {
        name: "Revenue",
        labels: data.topProducts.map((p) => p.name.slice(0, 20)),
        values: data.topProducts.map((p) => toRupees(p.revenue)),
      },
    ], { x: 0.5, y: 1.0, w: 4.5, h: 4.0, showPercent: true });

    const header = ["Product", "Qty", "Revenue"].map((t) => ({
      text: t,
      options: { bold: true, color: "FFFFFF", fill: { color: ACCENT } },
    }));
    const rows = data.topProducts.map((p) => [
      { text: p.name },
      { text: String(p.quantity) },
      { text: formatMoney(p.revenue, currency) },
    ]);
    prodSlide.addTable([header, ...rows] as unknown as PptxGenJS.TableRow[], {
      x: 5.2, y: 1.2, w: 4.3, fontSize: 11,
      border: { type: "solid", color: "CCCCCC", pt: 1 },
    });
  } else {
    prodSlide.addText("No sales in this period.", { x: 0.5, y: 2, fontSize: 16, color: "666666" });
  }

  const filePath = resolve(outputDir(), `${data.title.replace(/\s+/g, "-")}-${Date.now()}.pptx`);
  await pptx.writeFile({ fileName: filePath });
  return filePath;
}
