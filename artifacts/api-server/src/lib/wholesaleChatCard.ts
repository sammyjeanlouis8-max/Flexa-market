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
  itemsPerPackage?: number;
  quantityIncrement?: number;
  totalItems?: number;
  estimatedTotal?: number;
  supplierName?: string | null;
  warehouseCity?: string | null;
  warehouseCountry?: string | null;
  warehouseName?: string | null;
  /** Only present when seller showStock=true. */
  stockQuantity?: number | null;
  qty?: number;
  label?: string;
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
  itemsPerPackage?: number | null;
  quantityIncrement?: number | null;
  supplierName?: string | null;
  warehouseCity?: string | null;
  warehouseCountry?: string | null;
  warehouseName?: string | null;
  stockQuantity?: number | null;
  qty?: number;
}): WholesaleProductCardPayload {
  const qty = input.qty != null ? Math.max(1, Math.floor(Number(input.qty) || 1)) : undefined;
  const itemsPerPackage = Math.max(1, Math.floor(Number(input.itemsPerPackage) || 1));
  const unitPrice = Number(input.unitPrice) || 0;
  return {
    v: 1,
    kind: WHOLESALE_CARD_KIND,
    productId: input.productId,
    title: String(input.title || "Wholesale product").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    unitPrice,
    currency: String(input.currency || "USD").slice(0, 8),
    minOrderQty: Math.max(1, Math.floor(Number(input.minOrderQty) || 1)),
    wholesaleUnitType: String(input.wholesaleUnitType || "carton").slice(0, 40),
    itemsPerPackage,
    quantityIncrement: Math.max(1, Math.floor(Number(input.quantityIncrement) || 1)),
    supplierName: input.supplierName ? String(input.supplierName).slice(0, 120) : null,
    warehouseCity: input.warehouseCity ? String(input.warehouseCity).slice(0, 80) : null,
    warehouseCountry: input.warehouseCountry ? String(input.warehouseCountry).slice(0, 80) : null,
    warehouseName: input.warehouseName ? String(input.warehouseName).slice(0, 120) : null,
    label: "From Flexa Wholesale",
    ...(input.stockQuantity != null
      ? { stockQuantity: Math.max(0, Math.floor(Number(input.stockQuantity) || 0)) }
      : {}),
    ...(qty != null
      ? {
          qty,
          totalItems: qty * itemsPerPackage,
          estimatedTotal: Math.round(unitPrice * qty * 100) / 100,
        }
      : {}),
  };
}

export function serializeWholesaleCard(payload: WholesaleProductCardPayload): string {
  return JSON.stringify(payload);
}

export function wholesaleCardPreview(payload: WholesaleProductCardPayload): string {
  const pack = payload.wholesaleUnitType || "package";
  const qty = payload.qty != null ? `${payload.qty} ${pack}` : pack;
  return `From Flexa Wholesale · ${payload.title} · ${qty}`;
}
