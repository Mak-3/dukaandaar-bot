import { z } from "zod";

export const VALID_GST_RATES = [0, 3, 5, 12, 18, 28] as const;

export const gstRateSchema = z
  .number()
  .refine((r) => (VALID_GST_RATES as readonly number[]).includes(r), {
    message: `GST rate must be one of ${VALID_GST_RATES.join(", ")}`,
  });

export const positiveMoneySchema = z.number().nonnegative("amount cannot be negative");

export const quantitySchema = z.number().positive("quantity must be greater than 0");

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function isValidGstin(value: string): boolean {
  return GSTIN_REGEX.test(value.toUpperCase().trim());
}

export function normalizePhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return null;
}

export function parseArgs<S extends z.ZodTypeAny>(schema: S, args: unknown):
  | { ok: true; value: z.infer<S> }
  | { ok: false; error: string } {
  const result = schema.safeParse(args);
  if (result.success) {
    return { ok: true, value: result.data };
  }
  const message = result.error.issues
    .map((i) => `${i.path.join(".") || "arg"}: ${i.message}`)
    .join("; ");
  return { ok: false, error: message };
}

export function slugifySku(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}
