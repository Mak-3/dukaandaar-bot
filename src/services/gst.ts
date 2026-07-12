import type { GstBreakdown } from "../types/index.js";
import { roundPaise } from "../utils/currency.js";

export interface GstOptions {
  interState?: boolean;
  inclusive?: boolean;
}

export function computeGst(amount: number, rate: number, opts: GstOptions = {}): GstBreakdown {
  const { interState = false, inclusive = false } = opts;

  let taxable: number;
  let total: number;

  if (inclusive) {
    taxable = roundPaise(amount / (1 + rate / 100));
    total = amount - taxable;
  } else {
    taxable = amount;
    total = roundPaise((amount * rate) / 100);
  }

  if (interState) {
    return { taxable, rate, cgst: 0, sgst: 0, igst: total, total };
  }

  const half = roundPaise(total / 2);
  const cgst = half;
  const sgst = total - half;
  return { taxable, rate, cgst, sgst, igst: 0, total };
}

export function sumGst(breakdowns: GstBreakdown[]): Omit<GstBreakdown, "rate"> {
  return breakdowns.reduce(
    (acc, b) => ({
      taxable: acc.taxable + b.taxable,
      cgst: acc.cgst + b.cgst,
      sgst: acc.sgst + b.sgst,
      igst: acc.igst + b.igst,
      total: acc.total + b.total,
    }),
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }
  );
}
