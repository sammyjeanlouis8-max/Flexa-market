/** Shared Flexa Wholesale product-card payload for Market chat. */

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

export function parseWholesaleCard(content: string | null | undefined): WholesaleProductCardPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith("{")) {
    // Legacy opener: "From Flexa Wholesale · Title · qty N [wholesale:ID]"
    const m = trimmed.match(/\[wholesale:(\d+)\]/);
    if (!m) return null;
    const productId = Number(m[1]);
    if (!Number.isFinite(productId) || productId <= 0) return null;
    const titleMatch = trimmed.match(/^From Flexa Wholesale · (.+?) · qty /);
    return {
      v: 1,
      kind: WHOLESALE_CARD_KIND,
      productId,
      title: titleMatch?.[1]?.trim() || "Wholesale product",
      image: null,
      unitPrice: 0,
      currency: "USD",
      minOrderQty: 1,
      wholesaleUnitType: "unit",
      supplierName: null,
      warehouseCity: null,
      warehouseCountry: null,
    };
  }
  try {
    const data = JSON.parse(trimmed) as Partial<WholesaleProductCardPayload>;
    if (data?.kind !== WHOLESALE_CARD_KIND) return null;
    const productId = Number(data.productId);
    if (!Number.isFinite(productId) || productId <= 0) return null;
    return {
      v: 1,
      kind: WHOLESALE_CARD_KIND,
      productId,
      title: String(data.title || "Wholesale product").slice(0, 160),
      image: data.image ? String(data.image) : null,
      unitPrice: Number(data.unitPrice) || 0,
      currency: String(data.currency || "USD"),
      minOrderQty: Math.max(1, Math.floor(Number(data.minOrderQty) || 1)),
      wholesaleUnitType: String(data.wholesaleUnitType || "unit"),
      supplierName: data.supplierName ? String(data.supplierName) : null,
      warehouseCity: data.warehouseCity ? String(data.warehouseCity) : null,
      warehouseCountry: data.warehouseCountry ? String(data.warehouseCountry) : null,
      ...(data.stockQuantity != null
        ? { stockQuantity: Math.max(0, Math.floor(Number(data.stockQuantity) || 0)) }
        : {}),
      ...(data.qty != null ? { qty: Math.max(1, Math.floor(Number(data.qty) || 1)) } : {}),
    };
  } catch {
    return null;
  }
}

export function wholesaleCardPreview(payload: WholesaleProductCardPayload): string {
  return `📦 ${payload.title}`;
}

export const WHOLESALE_QUOTE_CARD_KIND = "wholesale_quote_card" as const;
export const WHOLESALE_QUOTE_MESSAGE_TYPE = "wholesale_quote" as const;
export const WHOLESALE_PAYMENT_CARD_KIND = "wholesale_payment_request_card" as const;
export const WHOLESALE_PAYMENT_MESSAGE_TYPE = "wholesale_payment_request" as const;

export type WholesaleQuoteCardPayload = {
  v: 1;
  kind: typeof WHOLESALE_QUOTE_CARD_KIND;
  quotationId: number;
  publicRef: string;
  status: string;
  supplierName: string | null;
  currency: string;
  items: Array<{
    productId: number | null;
    title: string;
    imageUrl: string | null;
    quantity: number;
    unitPrice: number;
    lineSubtotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  shippingCost: number;
  taxAmount: number;
  total: number;
  expiresAt: string | null;
  deliveryEstimateDays: number | null;
  version: number;
};

export type WholesalePaymentCardPayload = {
  v: 1;
  kind: typeof WHOLESALE_PAYMENT_CARD_KIND;
  paymentRequestId: number;
  publicRef: string;
  quotationRef: string;
  orderRef: string | null;
  amount: number;
  currency: string;
  status: string;
  allowedMethods: string[];
};

export function parseWholesaleQuoteCard(content: string | null | undefined): WholesaleQuoteCardPayload | null {
  if (!content?.trim().startsWith("{")) return null;
  try {
    const data = JSON.parse(content) as Partial<WholesaleQuoteCardPayload>;
    if (data?.kind !== WHOLESALE_QUOTE_CARD_KIND) return null;
    const quotationId = Number(data.quotationId);
    if (!Number.isFinite(quotationId) || quotationId <= 0) return null;
    return {
      v: 1,
      kind: WHOLESALE_QUOTE_CARD_KIND,
      quotationId,
      publicRef: String(data.publicRef || `WQ-${quotationId}`),
      status: String(data.status || "pending"),
      supplierName: data.supplierName ? String(data.supplierName) : null,
      currency: String(data.currency || "USD"),
      items: Array.isArray(data.items) ? data.items as WholesaleQuoteCardPayload["items"] : [],
      subtotal: Number(data.subtotal) || 0,
      discountAmount: Number(data.discountAmount) || 0,
      shippingCost: Number(data.shippingCost) || 0,
      taxAmount: Number(data.taxAmount) || 0,
      total: Number(data.total) || 0,
      expiresAt: data.expiresAt ? String(data.expiresAt) : null,
      deliveryEstimateDays: data.deliveryEstimateDays != null ? Number(data.deliveryEstimateDays) : null,
      version: Number(data.version) || 1,
    };
  } catch {
    return null;
  }
}

export function parseWholesalePaymentCard(content: string | null | undefined): WholesalePaymentCardPayload | null {
  if (!content?.trim().startsWith("{")) return null;
  try {
    const data = JSON.parse(content) as Partial<WholesalePaymentCardPayload>;
    if (data?.kind !== WHOLESALE_PAYMENT_CARD_KIND) return null;
    const paymentRequestId = Number(data.paymentRequestId);
    if (!Number.isFinite(paymentRequestId) || paymentRequestId <= 0) return null;
    return {
      v: 1,
      kind: WHOLESALE_PAYMENT_CARD_KIND,
      paymentRequestId,
      publicRef: String(data.publicRef || `WPR-${paymentRequestId}`),
      quotationRef: String(data.quotationRef || ""),
      orderRef: data.orderRef ? String(data.orderRef) : null,
      amount: Number(data.amount) || 0,
      currency: String(data.currency || "USD"),
      status: String(data.status || "pending"),
      allowedMethods: Array.isArray(data.allowedMethods) ? data.allowedMethods.map(String) : ["stripe"],
    };
  } catch {
    return null;
  }
}
