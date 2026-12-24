/**
 * Stripe Checkout for physical marketplace goods (allowed on Android).
 * Opens hosted Stripe Checkout URL via system browser — not an in-app marketplace shell.
 * Digital goods (wallet top-up, boost, subscription, music) stay blocked by server guard.
 *
 * Body fields match POST /api/stripe/checkout (shippingName, shippingStreet, …).
 */
import { withNativeStoreHeaders } from "./nativeStoreUa";
import { getApiBase } from "./api";

export type StripeCheckoutBody = {
  doorstep?:boolean;unit?:string;instructions?:string;
  checkoutAttemptId?: string;
  listingId: number;
  offerId?: number;
  quantity?: number;
  shippingName: string;
  shippingPhone: string;
  shippingEmail?: string;
  shippingStreet: string;
  shippingCity: string;
  shippingRegion?: string;
  shippingZip?: string;
  shippingCountry?: string;
  deliveryFeeUsd?: number;
  deliveryMethod?: "motorcycle" | "car" | "pickup" | string;
  deliveryPickupCity?: string;
  /** Prefer hosted so we can open session.url in the system browser. */
  uiMode?: "hosted" | "embedded";
  saveCard?: boolean;
};

export type MarketCheckoutQuote = {
  listingId: number;
  quantity: number;
  originalCurrency: string;
  originalUnitPrice: number;
  originalSubtotal: number;
  paymentCurrency: string;
  convertedSubtotal: number;
  deliveryFee: number;
  buyerFees: number;
  discount: number;
  total: number;
  expiresAt?: string | null;
};

export type StripeCheckoutSession = {
  orderId?: number;
  sessionId: string;
  url: string | null;
  publishableKey?: string | null;
  uiMode?: string;
  capabilities?: { card?: boolean; reason?: string };
};

type AuthOpts = { token: string; signal?: AbortSignal };

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function createStripeCheckoutSession(
  body: StripeCheckoutBody,
  opts: AuthOpts,
): Promise<StripeCheckoutSession> {
  const res = await fetch(`${getApiBase()}/stripe/checkout`, {
    method: "POST",
    headers: withNativeStoreHeaders({
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
    }),
    body: JSON.stringify({
      listingId: body.listingId,
      offerId: body.offerId,
      quantity: body.quantity ?? 1,
      shippingName: body.shippingName,
      shippingPhone: body.shippingPhone,
      shippingEmail: body.shippingEmail,
      shippingStreet: body.shippingStreet,
      shippingCity: body.shippingCity,
      shippingRegion: body.shippingRegion,
      shippingZip: body.shippingZip,
      shippingCountry: body.shippingCountry,
      doorstep:body.doorstep,unit:body.unit,instructions:body.instructions,
      deliveryFeeUsd: body.deliveryFeeUsd,
      deliveryMethod: body.deliveryMethod,
      deliveryPickupCity: body.deliveryPickupCity,
      checkoutAttemptId: body.checkoutAttemptId,
      uiMode: body.uiMode === "embedded" ? "embedded" : undefined,
      saveCard: body.saveCard,
    }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    const err = new Error(data.error || `Stripe checkout failed (${res.status})`) as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return {
    orderId: Number(data.orderId) || undefined,
    sessionId: String(data.sessionId ?? ""),
    url: data.url ?? null,
    publishableKey: data.publishableKey ?? null,
    uiMode: data.uiMode,
    capabilities: data.capabilities,
  };
}

export type MarketPaymentIntentResult = {
  orderId?: number;
  clientSecret: string;
  paymentIntentId: string;
  publishableKey?: string | null;
  uiMode?: string;
  flexaModule?: string;
  capabilities?: { card?: boolean; reason?: string };
};

/** PaymentIntent for native PaymentSheet — never returns Checkout Session secrets. */
export async function createMarketPaymentIntent(
  body: StripeCheckoutBody,
  opts: AuthOpts,
): Promise<MarketPaymentIntentResult> {
  const res = await fetch(`${getApiBase()}/stripe/payment-intent`, {
    method: "POST",
    headers: withNativeStoreHeaders({
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
    }),
    body: JSON.stringify({
      listingId: body.listingId,
      offerId: body.offerId,
      quantity: body.quantity ?? 1,
      shippingName: body.shippingName,
      shippingPhone: body.shippingPhone,
      shippingEmail: body.shippingEmail,
      shippingStreet: body.shippingStreet,
      shippingCity: body.shippingCity,
      shippingRegion: body.shippingRegion,
      shippingZip: body.shippingZip,
      shippingCountry: body.shippingCountry,
      doorstep:body.doorstep,unit:body.unit,instructions:body.instructions,
      deliveryFeeUsd: body.deliveryFeeUsd,
      deliveryMethod: body.deliveryMethod,
      deliveryPickupCity: body.deliveryPickupCity,
      checkoutAttemptId: body.checkoutAttemptId,
      saveCard: body.saveCard,
    }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    const err = new Error(data.error || `PaymentIntent failed (${res.status})`) as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  const clientSecret = String(data.clientSecret ?? "");
  if (!clientSecret || clientSecret.startsWith("cs_")) {
    throw new Error("Invalid PaymentIntent client secret");
  }
  return {
    clientSecret,
    orderId: Number(data.orderId) || undefined,
    paymentIntentId: String(data.paymentIntentId ?? ""),
    publishableKey: data.publishableKey ?? null,
    uiMode: data.uiMode,
    flexaModule: data.flexaModule,
    capabilities: data.capabilities,
  };
}

/** Authoritative backend quote — no charge. Reuses Stripe checkout pricing path. */
export async function fetchMarketCheckoutQuote(
  body: {
    listingId: number;
    offerId?: number;
    quantity?: number;
    deliveryMethod?: string;
    shippingCity?: string;
    shippingCountry?: string;
    deliveryPickupCity?: string;
  },
  opts: AuthOpts,
): Promise<MarketCheckoutQuote> {
  const res = await fetch(`${getApiBase()}/stripe/checkout/quote`, {
    method: "POST",
    headers: withNativeStoreHeaders({
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
    }),
    body: JSON.stringify({
      listingId: body.listingId,
      offerId: body.offerId,
      quantity: body.quantity ?? 1,
      deliveryMethod: body.deliveryMethod,
      shippingCity: body.shippingCity,
      shippingCountry: body.shippingCountry,
      deliveryPickupCity: body.deliveryPickupCity,
    }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    const err = new Error(data.error || `Checkout quote failed (${res.status})`) as Error & {
      code?: string;
    };
    err.code = data.code || data.error;
    throw err;
  }
  // Older servers quote the public price even when an offer is supplied.
  if (body.offerId !== undefined && data?.offerId !== body.offerId) {
    throw new Error("The accepted offer could not be verified.");
  }
  if (!data || !Number.isFinite(Number(data.originalUnitPrice)) || Number(data.originalUnitPrice) <= 0
      || Number(data.listingId) !== body.listingId || Number(data.quantity) !== (body.quantity ?? 1)
      || !Number.isFinite(Number(data.total)) || Number(data.total) <= 0
      || data.deliveryFee == null || !Number.isFinite(Number(data.deliveryFee)) || Number(data.deliveryFee) < 0) {
    throw new Error("Invalid checkout quote");
  }
  return {
    listingId: Number(data.listingId),
    quantity: Number(data.quantity),
    originalCurrency: String(data.originalCurrency || "USD"),
    originalUnitPrice: Number(data.originalUnitPrice) || 0,
    originalSubtotal: Number(data.originalSubtotal) || 0,
    paymentCurrency: String(data.paymentCurrency || "USD"),
    convertedSubtotal: Number(data.convertedSubtotal) || 0,
    deliveryFee: Number(data.deliveryFee) || 0,
    buyerFees: Number(data.buyerFees) || 0,
    discount: Number(data.discount) || 0,
    total: Number(data.total) || 0,
    expiresAt: data.expiresAt ?? null,
  };
}

export async function fetchListingPaymentStatus(orderId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/stripe/checkout/order-status/${orderId}`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${opts.token}` },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok || data.orderId !== orderId || !Number.isSafeInteger(data.listingId)) {
    throw new Error("Cannot verify this order");
  }
  return data as { listingId: number; orderId: number; paymentStatus: string };
}
