import { getDatabasePath, getDb } from "./database.js";
import { productRepo } from "../repositories/productRepo.js";
import { logger } from "../utils/logger.js";

function seedDefaults(): void {
  const db = getDb();
  const upsertPref = db.prepare(
    `INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING`
  );
  const defaults: Record<string, string> = {
    shopName: "Sharma Kirana Store",
    currency: "₹",
    defaultGstRate: "5",
    defaultPaymentMode: "upi",
    defaultAttaSku: "AASHIRVAAD-ATTA-5KG",
  };
  for (const [key, value] of Object.entries(defaults)) {
    upsertPref.run(key, value);
  }
  db.prepare(`INSERT INTO counters (name, value) VALUES ('invoice', 0) ON CONFLICT(name) DO NOTHING`).run();
}

function seedProducts(): void {
  const catalog: Array<{
    sku: string;
    name: string;
    price: number;
    costPrice: number;
    mrp: number;
    stock: number;
    reorderLevel: number;
    unit: string;
    gstRate: number;
    hsnCode: string;
  }> = [
    { sku: "AASHIRVAAD-ATTA-5KG", name: "Aashirvaad Atta 5kg", price: 28000, costPrice: 25000, mrp: 29000, stock: 40, reorderLevel: 10, unit: "pkt", gstRate: 5, hsnCode: "11010000" },
    { sku: "TATA-SALT-1KG", name: "Tata Salt 1kg", price: 2800, costPrice: 2200, mrp: 3000, stock: 100, reorderLevel: 20, unit: "pkt", gstRate: 0, hsnCode: "25010010" },
    { sku: "AMUL-BUTTER-100G", name: "Amul Butter 100g", price: 5800, costPrice: 5200, mrp: 6200, stock: 30, reorderLevel: 10, unit: "pc", gstRate: 12, hsnCode: "04051000" },
    { sku: "FORTUNE-OIL-1L", name: "Fortune Sunflower Oil 1L", price: 14500, costPrice: 13000, mrp: 15000, stock: 25, reorderLevel: 8, unit: "btl", gstRate: 5, hsnCode: "15121910" },
    { sku: "MAGGI-70G", name: "Maggi Noodles 70g", price: 1400, costPrice: 1200, mrp: 1400, stock: 200, reorderLevel: 50, unit: "pkt", gstRate: 12, hsnCode: "19023010" },
    { sku: "PARLE-G", name: "Parle-G 80g", price: 1000, costPrice: 800, mrp: 1000, stock: 150, reorderLevel: 40, unit: "pkt", gstRate: 18, hsnCode: "19053100" },
    { sku: "SURF-EXCEL-1KG", name: "Surf Excel 1kg", price: 22000, costPrice: 19000, mrp: 23000, stock: 15, reorderLevel: 5, unit: "pkt", gstRate: 18, hsnCode: "34022010" },
    { sku: "LOOSE-SUGAR", name: "Sugar (loose)", price: 4500, costPrice: 4200, mrp: 4500, stock: 100, reorderLevel: 20, unit: "kg", gstRate: 0, hsnCode: "17011410" },
    { sku: "LOOSE-RICE", name: "Rice Sona Masoori (loose)", price: 5500, costPrice: 5000, mrp: 5500, stock: 80, reorderLevel: 15, unit: "kg", gstRate: 0, hsnCode: "10063020" },
    { sku: "LOOSE-DAL-TOOR", name: "Toor Dal (loose)", price: 12000, costPrice: 11000, mrp: 12000, stock: 50, reorderLevel: 10, unit: "kg", gstRate: 0, hsnCode: "07136000" },
  ];

  for (const p of catalog) {
    if (!productRepo.getBySku(p.sku)) {
      productRepo.create({
        sku: p.sku,
        name: p.name,
        price: p.price,
        costPrice: p.costPrice,
        mrp: p.mrp,
        stock: p.stock,
        reorderLevel: p.reorderLevel,
        unit: p.unit,
        gstRate: p.gstRate,
        hsnCode: p.hsnCode,
      });
    }
  }
}

export function bootstrapDatabase(): void {
  getDb();
  seedDefaults();
  seedProducts();
  logger.info(`Database ready at ${getDatabasePath()}`);
}
