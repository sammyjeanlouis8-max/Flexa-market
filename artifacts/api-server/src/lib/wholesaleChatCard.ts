/** Server-side Flexa Wholesale product card payload (mirrors marketplace helper). */

export const WHOLESALE_CARD_KIND = "wholesale_product_card" as const;
export const WHOLESALE_CARD_MESSAGE_TYPE = "wholesale_card" as const;

export type WholesaleProductCardPayload = {
  v: 1;
  kind: typeof WHOLESALE_CARD_KIND;
  productId: number;
  title: string;
  image: string | null;
  unitPrice: number;
  currency: string;
  minOrderQty: number;
  wholesaleUnitType: string;
  supplierName?: string | null;
  warehouseCity?: string | null;
  warehouseCountry?: string | null;
  /** Only present when seller showStock=true. */
  stockQuantity?: number | null;
  qty?: number;
};

export function wholesaleCardClientMessageId(productId: number): string {
  return `wholesale-card-${productId}`;
}

export function buildWholesaleCardPayload(input: {
  productId: number;
  title: string;
  image?: string | null;
  unitPrice: number;
  currency?: string | null;
  minOrderQty: number;
  wholesaleUnitType?: string | null;
  supplierName?: string | null;
  warehouseCity?: string | null;
  warehouseCountry?: string | null;
  stockQuantity?: number | null;
  qty?: number;
}): WholesaleProductCardPayload {
  return {
    v: 1,
    kind: WHOLESALE_CARD_KIND,
    productId: input.productId,
    title: String(input.title || "Wholesale product").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    unitPrice: Number(input.unitPrice) || 0,
    currency: String(input.currency || "USD").slice(0, 8),
    minOrderQty: Math.max(1, Math.floor(Number(input.minOrderQty) || 1)),
    wholesaleUnitType: String(input.wholesaleUnitType || "unit").slice(0, 40),
    supplierName: input.supplierName ? String(input.supplierName).slice(0, 120) : null,
    warehouseCity: input.warehouseCity ? String(input.warehouseCity).slice(0, 80) : null,
    warehouseCountry: input.warehouseCountry ? String(input.warehouseCountry).slice(0, 80) : null,
    ...(input.stockQuantity != null
      ? { stockQuantity: Math.max(0, Math.floor(Number(input.stockQuantity) || 0)) }
      : {}),
    ...(input.qty != null ? { qty: Math.max(1, Math.floor(Number(input.qty) || 1)) } : {}),
  };
}

export function serializeWholesaleCard(payload: WholesaleProductCardPayload): string {
  return JSON.stringify(payload);
}

export function wholesaleCardPreview(payload: WholesaleProductCardPayload): string {
  return `📦 ${payload.title}`;
}
