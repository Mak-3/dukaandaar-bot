export function toPaise(rupees: number | string): number {
  const value = typeof rupees === "string" ? Number(rupees.replace(/[,\s₹]/g, "")) : rupees;
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid rupee amount: ${rupees}`);
  }
  return Math.round(value * 100);
}

export function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatMoney(paise: number, currency = "₹"): string {
  const rupees = toRupees(paise);
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${currency}${formatted}`;
}

export function roundPaise(paise: number): number {
  return Math.round(paise);
}
