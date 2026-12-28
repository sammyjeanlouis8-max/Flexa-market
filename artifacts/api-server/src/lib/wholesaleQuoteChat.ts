/** Chat message payloads for wholesale quotations and payment requests. */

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
  deliveryLocation: string | null;
  commercialTerms: string | null;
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

export function serializeWholesaleQuoteCard(payload: WholesaleQuoteCardPayload): string {
  return JSON.stringify(payload);
}

export function wholesaleQuoteCardPreview(payload: WholesaleQuoteCardPayload): string {
  return `Wholesale quote ${payload.publicRef} · ${payload.currency} ${payload.total.toFixed(2)}`;
}

export function serializeWholesalePaymentCard(payload: WholesalePaymentCardPayload): string {
  return JSON.stringify(payload);
}

export function wholesalePaymentCardPreview(payload: WholesalePaymentCardPayload): string {
  return `Payment request ${payload.publicRef} · ${payload.currency} ${payload.amount.toFixed(2)}`;
}

export function wholesaleQuoteClientMessageId(quotationId: number, version: number): string {
  return `wholesale-quote-${quotationId}-v${version}`;
}

export function wholesalePaymentClientMessageId(paymentRequestId: number): string {
  return `wholesale-pay-req-${paymentRequestId}`;
}
