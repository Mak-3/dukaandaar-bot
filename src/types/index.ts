export type ID = number;
export type Timestamp = string;

export type PaymentMode = "cash" | "upi" | "card" | "credit";

export interface Product {
  id: ID;
  sku: string;
  name: string;
  price: number;
  costPrice: number;
  mrp: number;
  stock: number;
  reorderLevel: number;
  unit: string;
  gstRate: number;
  hsnCode: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type NewProduct = Omit<Product, "id" | "createdAt" | "updatedAt">;
export type ProductUpdate = Partial<Omit<Product, "id" | "createdAt" | "updatedAt" | "sku">>;

export type BillStatus = "draft" | "finalized" | "cancelled";

export interface BillItem {
  id: ID;
  billId: ID;
  productId: ID | null;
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

export interface Bill {
  id: ID;
  billNumber: string;
  chatId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  status: BillStatus;
  paymentMode: PaymentMode | null;
  paymentReference: string | null;
  paidAmount: number;
  subtotal: number;
  taxTotal: number;
  discount: number;
  grandTotal: number;
  creditAmount: number;
  finalizeKey: string | null;
  notes: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BillWithItems extends Bill {
  items: BillItem[];
}

export interface Customer {
  id: ID;
  name: string;
  phone: string | null;
  balance: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type KhataEntryType = "debit" | "credit";

export interface KhataEntry {
  id: ID;
  customerId: ID;
  type: KhataEntryType;
  amount: number;
  balanceAfter: number;
  note: string | null;
  billId: ID | null;
  createdAt: Timestamp;
}

export interface ShopProfile {
  shopName: string;
  gstNumber: string | null;
  address: string | null;
  phone: string | null;
  currency: string;
  defaultGstRate: number;
  defaultPaymentMode: PaymentMode;
  defaultAttaSku: string | null;
}

export interface GstBreakdown {
  taxable: number;
  rate: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface AgentRunContext {
  chatId: number;
  userId: number;
  updateId?: number;
  reply: (text: string) => Promise<void>;
  sendDocument: (filePath: string, caption?: string) => Promise<void>;
}

export interface ToolResult {
  ok: boolean;
  message: string;
  data?: unknown;
}
