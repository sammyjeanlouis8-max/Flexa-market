/**
 * Stripe Checkout for physical marketplace goods (allowed on iOS + Android).
 * Opens hosted Stripe Checkout URL via system browser — not an in-app marketplace shell.
 * Digital goods (wallet top-up, boost, subscription, music) stay blocked by server guard.
 *
 * Body fields match POST /api/stripe/checkout (shippingName, shippingStreet, …).
 * Payment success is ONLY confirmed via GET /api/stripe/checkout/session (authenticated).
 */
import { Platform } from "react-native";
import { getApiBase } from "./api";

const NATIVE_UA =
  Platform.OS === "ios" ? "FlexaMarketiOS/1.0" : "FlexaMarketAndroid/1.0";

export type StripeCheckoutBody = {
  listingId: number;
  /** Accepted private offer — server uses negotiated price; public listing price unchanged. */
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

export type StripeCheckoutSession = {
  sessionId: string;
  url: string | null;
  publishableKey?: string | null;
  uiMode?: string;
  capabilities?: { card?: boolean; reason?: string };
};

export type CheckoutPaymentState =
  | "pending"
  | "processing"
  | "paid"
  | "canceled"
  | "failed"
  | "expired";

export type StripeCheckoutSessionStatus = {
  /** Raw Stripe payment_status */
  status: string;
  /** Normalized marketplace state */
  paymentState: CheckoutPaymentState;
  sessionStatus?: string | null;
  paymentIntentStatus?: string | null;
  amount: number;
  currency: string;
  listingId?: number | null;
  quantity?: number;
  buyerUserId?: number | null;
  transaction: {
    id: number;
    paymentStatus: string;
    orderStatus: string;
    amount: number;
    currency: string;
    listingId: number | null;
    buyerTotal?: number | null;
    deliveryFeeUsd?: number | null;
    shippingName?: string | null;
    sellerUserId?: number | null;
  } | null;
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
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
      // Identify platform for logging/guards; physical /stripe/checkout is not digital-blocked.
      "User-Agent": NATIVE_UA,
    },
    body: JSON.stringify({
      listingId: body.listingId,
      offerId: body.offerId,
      quantity: body.quantity,
      shippingName: body.shippingName,
      shippingPhone: body.shippingPhone,
      shippingEmail: body.shippingEmail,
      shippingStreet: body.shippingStreet,
      shippingCity: body.shippingCity,
      shippingRegion: body.shippingRegion,
      shippingZip: body.shippingZip,
      shippingCountry: body.shippingCountry,
      deliveryFeeUsd: body.deliveryFeeUsd,
      deliveryMethod: body.deliveryMethod,
      deliveryPickupCity: body.deliveryPickupCity,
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
    sessionId: String(data.sessionId ?? ""),
    url: data.url ?? null,
    publishableKey: data.publishableKey ?? null,
    uiMode: data.uiMode,
    capabilities: data.capabilities,
  };
}

/**
 * Authenticated payment verification — ownership bound on the server.
 * Never invent txIds or treat browser dismiss as paid.
 */
export async function getStripeCheckoutSession(
  sessionId: string,
  opts: AuthOpts,
): Promise<StripeCheckoutSessionStatus> {
  const qs = `session_id=${encodeURIComponent(sessionId)}`;
  const res = await fetch(`${getApiBase()}/stripe/checkout/session?${qs}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
      "User-Agent": NATIVE_UA,
    },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    const err = new Error(data.error || `Session lookup failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = data.code;
    err.status = res.status;
    throw err;
  }

  const rawState = String(data.paymentState || "").toLowerCase();
  const paymentState: CheckoutPaymentState =
    rawState === "paid" ||
    rawState === "processing" ||
    rawState === "canceled" ||
    rawState === "failed" ||
    rawState === "expired" ||
    rawState === "pending"
      ? (rawState as CheckoutPaymentState)
      : data.status === "paid"
        ? "paid"
        : "pending";

  return {
    status: String(data.status ?? "unpaid"),
    paymentState,
    sessionStatus: data.sessionStatus ?? null,
    paymentIntentStatus: data.paymentIntentStatus ?? null,
    amount: Number(data.amount ?? 0) || 0,
    currency: String(data.currency ?? "usd"),
    listingId: data.listingId != null ? Number(data.listingId) : null,
    quantity: data.quantity != null ? Number(data.quantity) : 1,
    buyerUserId: data.buyerUserId != null ? Number(data.buyerUserId) : null,
    transaction: data.transaction
      ? {
          id: Number(data.transaction.id),
          paymentStatus: String(data.transaction.paymentStatus ?? ""),
          orderStatus: String(data.transaction.orderStatus ?? ""),
          amount: Number(data.transaction.amount ?? 0),
          currency: String(data.transaction.currency ?? "USD"),
          listingId:
            data.transaction.listingId != null
              ? Number(data.transaction.listingId)
              : null,
          buyerTotal:
            data.transaction.buyerTotal != null
              ? Number(data.transaction.buyerTotal)
              : null,
          deliveryFeeUsd:
            data.transaction.deliveryFeeUsd != null
              ? Number(data.transaction.deliveryFeeUsd)
              : null,
          shippingName: data.transaction.shippingName ?? null,
          sellerUserId:
            data.transaction.sellerUserId != null
              ? Number(data.transaction.sellerUserId)
              : null,
        }
      : null,
  };
}

/** Poll until paid / terminal failure, or until attempts exhausted (still pending). */
export async function pollStripeCheckoutSession(
  sessionId: string,
  opts: AuthOpts & { attempts?: number; delayMs?: number },
): Promise<StripeCheckoutSessionStatus> {
  const attempts = opts.attempts ?? 8;
  const delayMs = opts.delayMs ?? 1500;
  let last: StripeCheckoutSessionStatus | null = null;
  for (let i = 0; i < attempts; i++) {
    last = await getStripeCheckoutSession(sessionId, opts);
    if (
      last.paymentState === "paid" ||
      last.paymentState === "failed" ||
      last.paymentState === "canceled" ||
      last.paymentState === "expired"
    ) {
      return last;
    }
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return last!;
}
