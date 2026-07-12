import { tool } from "@openai/agents";
import { z } from "zod";
import { productRepo } from "../../repositories/productRepo.js";
import { preferenceRepo } from "../../repositories/preferenceRepo.js";
import { formatMoney, toPaise } from "../../utils/currency.js";
import { gstRateSchema, slugifySku } from "../../utils/validation.js";
import { getCtx, toolResult } from "./helpers.js";

export const addProduct = tool({
  name: "add_product",
  description: "Add a new product to inventory. Prices in rupees.",
  parameters: z.object({
    name: z.string(),
    price: z.number().nonnegative(),
    costPrice: z.number().nonnegative().optional(),
    mrp: z.number().nonnegative().optional(),
    stock: z.number().nonnegative().default(0),
    reorderLevel: z.number().nonnegative().default(10),
    unit: z.string().default("pc"),
    gstRate: gstRateSchema.optional(),
    hsnCode: z.string().optional(),
    sku: z.string().optional(),
  }),
  execute: async (args) => {
    const profile = preferenceRepo.getShopProfile();
    let sku = args.sku ?? slugifySku(args.name);
    if (productRepo.getBySku(sku)) sku = `${sku}-${Date.now().toString().slice(-4)}`;
    const product = productRepo.create({
      sku,
      name: args.name,
      price: toPaise(args.price),
      costPrice: toPaise(args.costPrice ?? 0),
      mrp: toPaise(args.mrp ?? args.price),
      stock: args.stock,
      reorderLevel: args.reorderLevel,
      unit: args.unit,
      gstRate: args.gstRate ?? profile.defaultGstRate,
      hsnCode: args.hsnCode ?? null,
    });
    return toolResult(true, `Added ${product.name} (${product.sku}) at ${formatMoney(product.price)}, stock ${product.stock} ${product.unit}.`, product);
  },
});

export const receiveStock = tool({
  name: "receive_stock",
  description:
    "Receive incoming stock for an existing product by SKU. Updates quantity and optionally cost/MRP/sell price. Use when stock arrives from supplier.",
  parameters: z.object({
    sku: z.string(),
    quantity: z.number().positive(),
    costPrice: z.number().nonnegative().optional(),
    mrp: z.number().nonnegative().optional(),
    sellPrice: z.number().nonnegative().optional(),
  }),
  execute: async (args) => {
    const product = productRepo.getBySku(args.sku);
    if (!product) return toolResult(false, `No product with SKU ${args.sku}.`);
    productRepo.adjustStock(product.id, args.quantity);
    const patch: Record<string, number> = {};
    if (args.costPrice != null) patch.costPrice = toPaise(args.costPrice);
    if (args.mrp != null) patch.mrp = toPaise(args.mrp);
    if (args.sellPrice != null) patch.price = toPaise(args.sellPrice);
    const updated = Object.keys(patch).length
      ? productRepo.update(product.id, patch)!
      : productRepo.getById(product.id)!;
    return toolResult(
      true,
      `Received ${args.quantity} ${updated.unit} of ${updated.name}. Stock now ${updated.stock}.`,
      updated
    );
  },
});

export const searchProducts = tool({
  name: "search_products",
  description: "Search products by name or SKU.",
  parameters: z.object({ query: z.string() }),
  execute: async (args) => {
    const results = productRepo.search(args.query);
    if (results.length === 0) return toolResult(true, `No products matched "${args.query}".`, []);
    const lines = results
      .map((p) => `• ${p.name} (${p.sku}) — ${formatMoney(p.price)}, stock ${p.stock} ${p.unit}`)
      .join("\n");
    return toolResult(true, lines, results);
  },
});

export const listProducts = tool({
  name: "list_products",
  description: "List all products in inventory.",
  parameters: z.object({}),
  execute: async () => {
    const products = productRepo.list();
    if (products.length === 0) return toolResult(true, "Inventory is empty.", []);
    const lines = products
      .map((p) => `• ${p.name} (${p.sku}) — ${formatMoney(p.price)}, stock ${p.stock} ${p.unit}`)
      .join("\n");
    return toolResult(true, lines, products);
  },
});

export const adjustStock = tool({
  name: "adjust_stock",
  description: "Adjust stock by delta. Positive = restock, negative = reduce (damage/wastage). Refuses to go below zero.",
  parameters: z.object({
    sku: z.string(),
    delta: z.number().refine((n) => n !== 0),
    reason: z.string().optional(),
  }),
  execute: async (args) => {
    const product = productRepo.getBySku(args.sku);
    if (!product) return toolResult(false, `No product with SKU ${args.sku}.`);
    if (product.stock + args.delta < 0) {
      return toolResult(false, `Cannot reduce ${product.name} below zero (have ${product.stock}).`);
    }
    const updated = productRepo.adjustStock(product.id, args.delta)!;
    return toolResult(true, `${updated.name} stock ${args.delta > 0 ? "+" : ""}${args.delta} → ${updated.stock} ${updated.unit}.`, updated);
  },
});

export const lowStockReport = tool({
  name: "low_stock_report",
  description: "List products at or below their reorder level.",
  parameters: z.object({}),
  execute: async () => {
    const products = productRepo.lowStock();
    if (products.length === 0) return toolResult(true, "Nothing running low.", []);
    const lines = products
      .map((p) => `• ${p.name} (${p.sku}): ${p.stock} ${p.unit} (reorder at ${p.reorderLevel})`)
      .join("\n");
    return toolResult(true, `Low stock:\n${lines}`, products);
  },
});

export const inventoryTools = [addProduct, receiveStock, searchProducts, listProducts, adjustStock, lowStockReport];
