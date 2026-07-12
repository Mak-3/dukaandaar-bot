import PDFDocument from "pdfkit";
import { createWriteStream, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { BillWithItems } from "../types/index.js";
import { preferenceRepo } from "../repositories/preferenceRepo.js";
import { productRepo } from "../repositories/productRepo.js";
import { formatMoney } from "../utils/currency.js";

function outputDir(): string {
  const dir = resolve(process.cwd(), process.env.OUTPUT_DIR ?? "generated");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function generateInvoicePdf(bill: BillWithItems): Promise<string> {
  const profile = preferenceRepo.getShopProfile();
  const filePath = resolve(outputDir(), `${bill.billNumber}.pdf`);

  return new Promise((resolvePromise, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const stream = createWriteStream(filePath);
    doc.pipe(stream);
    const currency = profile.currency;

    doc.fontSize(20).text(profile.shopName);
    doc.fontSize(9).fillColor("#555");
    if (profile.address) doc.text(profile.address);
    if (profile.phone) doc.text(`Phone: ${profile.phone}`);
    if (profile.gstNumber) doc.text(`GSTIN: ${profile.gstNumber}`);
    doc.fillColor("#000");

    doc.moveDown(0.4);
    doc.fontSize(14).text("TAX INVOICE", { align: "right" });
    doc.fontSize(9);
    doc.text(`Invoice #: ${bill.billNumber}`, { align: "right" });
    doc.text(`Date: ${bill.createdAt.slice(0, 10)}`, { align: "right" });
    if (bill.paymentMode) doc.text(`Payment: ${bill.paymentMode.toUpperCase()}`, { align: "right" });

    doc.moveDown(0.6);
    doc.fontSize(10).text(`Bill To: ${bill.customerName ?? "Walk-in customer"}`);
    if (bill.customerPhone) doc.text(`Phone: ${bill.customerPhone}`);

    doc.moveDown(0.5);
    const startY = doc.y;
    const cols = { desc: 50, hsn: 200, qty: 260, rate: 310, gst: 370, cgst: 420, amount: 480 };
    doc.fontSize(8);
    doc.text("Item", cols.desc, startY);
    doc.text("HSN", cols.hsn, startY);
    doc.text("Qty", cols.qty, startY);
    doc.text("Rate", cols.rate, startY);
    doc.text("GST%", cols.gst, startY);
    doc.text("CGST/SGST", cols.cgst, startY);
    doc.text("Amount", cols.amount, startY);
    doc.moveTo(50, startY + 12).lineTo(545, startY + 12).stroke("#ccc");

    let y = startY + 16;
    let totalCgst = 0;
    let totalSgst = 0;

    for (const item of bill.items) {
      const product = item.productId ? productRepo.getById(item.productId) : null;
      const hsn = product?.hsnCode ?? "—";
      totalCgst += item.cgst;
      totalSgst += item.sgst;
      doc.fontSize(8);
      doc.text(item.description, cols.desc, y, { width: 145 });
      doc.text(hsn, cols.hsn, y);
      doc.text(String(item.quantity), cols.qty, y);
      doc.text(formatMoney(item.unitPrice, currency), cols.rate, y);
      doc.text(`${item.gstRate}%`, cols.gst, y);
      doc.text(`${formatMoney(item.cgst, currency)}/${formatMoney(item.sgst, currency)}`, cols.cgst, y);
      doc.text(formatMoney(item.lineTotal + item.taxAmount, currency), cols.amount, y);
      y += 16;
      if (y > 700) {
        doc.addPage();
        y = 60;
      }
    }

    doc.moveTo(50, y + 2).lineTo(545, y + 2).stroke("#ccc");
    y += 10;

    const label = (l: string, v: string, dy: number) => {
      doc.text(l, 360, dy);
      doc.text(v, cols.amount, dy);
    };
    label("Taxable Value", formatMoney(bill.subtotal, currency), y);
    y += 14;
    label("CGST", formatMoney(totalCgst, currency), y);
    y += 14;
    label("SGST", formatMoney(totalSgst, currency), y);
    y += 14;
    label("Total GST", formatMoney(bill.taxTotal, currency), y);
    y += 14;
    if (bill.discount > 0) {
      label("Discount", `- ${formatMoney(bill.discount, currency)}`, y);
      y += 14;
    }
    doc.font("Helvetica-Bold").fontSize(11);
    label("Grand Total", formatMoney(bill.grandTotal, currency), y);
    doc.font("Helvetica").fontSize(9);
    y += 18;
    if (bill.creditAmount > 0) {
      doc.fillColor("#b00");
      label("On Credit (Khata)", formatMoney(bill.creditAmount, currency), y);
      doc.fillColor("#000");
    }

    doc.fontSize(8).fillColor("#999").text("Computer-generated GST invoice.", 50, 780, { align: "center" });
    doc.end();
    stream.on("finish", () => resolvePromise(filePath));
    stream.on("error", reject);
  });
}
