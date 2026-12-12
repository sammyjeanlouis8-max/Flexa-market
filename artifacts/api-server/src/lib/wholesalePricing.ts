/** Server-side wholesale quotation totals — never trust client-submitted totals. */

export type QuoteLineInput = {
  quantity: number;
  unitPrice: number;
  minOrderQty?: number;
};

export type QuoteTotalsInput = {
  lines: QuoteLineInput[];
  discountType?: "none" | "percent" | "fixed" | string | null;
  discountValue?: number | null;
  shippingCost?: number | null;
  taxPercent?: number | null;
};

export type QuoteTotals = {
  subtotal: number;
  discountAmount: number;
  shippingCost: number;
  taxAmount: number;
  total: number;
  totalMinor: number;
  lines: Array<{ quantity: number; unitPrice: number; lineSubtotal: number }>;
};

function money(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function calculateWholesaleQuoteTotals(input: QuoteTotalsInput): QuoteTotals {
  const lines = (input.lines || []).map((line) => {
    // Do not silently raise quantity to MOQ — callers must submit a validated qty.
    // Negotiated quotation unit prices are preserved as provided.
    const quantity = Number(line.quantity);
    const qty = Number.isSafeInteger(quantity) && quantity >= 1 ? quantity : 1;
    const unitPrice = money(Math.max(0, Number(line.unitPrice) || 0));
    return { quantity: qty, unitPrice, lineSubtotal: money(qty * unitPrice) };
  });

  const subtotal = money(lines.reduce((sum, l) => sum + l.lineSubtotal, 0));
  const discountType = String(input.discountType || "none").toLowerCase();
  const discountValue = Math.max(0, Number(input.discountValue) || 0);
  let discountAmount = 0;
  if (discountType === "percent") {
    discountAmount = money(subtotal * Math.min(100, discountValue) / 100);
  } else if (discountType === "fixed") {
    discountAmount = money(Math.min(subtotal, discountValue));
  }
  const shippingCost = money(Math.max(0, Number(input.shippingCost) || 0));
  const taxable = money(Math.max(0, subtotal - discountAmount + shippingCost));
  const taxPercent = Math.max(0, Math.min(100, Number(input.taxPercent) || 0));
  const taxAmount = money(taxable * taxPercent / 100);
  const total = money(taxable + taxAmount);
  const totalMinor = Math.round(total * 100);

  return { subtotal, discountAmount, shippingCost, taxAmount, total, totalMinor, lines };
}

export function makeWholesalePublicRef(prefix: string, id: number): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  return `${prefix}-${id}-${stamp}`;
}
