/**
 * Authoritative Stripe reconciliation for admin payment verification.
 * Never marks unpaid transactions as paid.
 */
import { getStripeClient } from "./stripeClient";

export type StripeVerifyResult =
  | {
      ok: true;
      paymentIntentId: string;
      amountCents: number;
      currency: string;
      status: string;
      checkoutSessionId?: string | null;
    }
  | { ok: false; error: string; code: string };

function isStripeMethod(method: string | null | undefined): boolean {
  const m = (method ?? "").toLowerCase();
  return m.includes("stripe") || m.includes("card") || m === "apple_pay" || m === "google_pay" || m === "sepa";
}

export function transactionLooksLikeStripe(tx: {
  paymentMethod?: string | null;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
  paymentRef?: string | null;
}): boolean {
  if (tx.stripePaymentIntentId || tx.stripeCheckoutSessionId) return true;
  if (tx.paymentRef?.startsWith("pi_") || tx.paymentRef?.startsWith("cs_")) return true;
  return isStripeMethod(tx.paymentMethod);
}

/**
 * Retrieve PaymentIntent from Stripe and verify amount/currency/status against the local row.
 */
export async function reconcileStripePayment(tx: {
  id: number;
  amount: number;
  buyerTotal?: number | null;
  currency: string;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
  paymentRef?: string | null;
}): Promise<StripeVerifyResult> {
  let stripe;
  try {
    stripe = await getStripeClient();
  } catch {
    return { ok: false, error: "Stripe is not configured", code: "stripe_unconfigured" };
  }

  let paymentIntentId = tx.stripePaymentIntentId ?? null;
  let checkoutSessionId = tx.stripeCheckoutSessionId ?? null;

  if (!paymentIntentId && tx.paymentRef?.startsWith("pi_")) {
    paymentIntentId = tx.paymentRef;
  }
  if (!checkoutSessionId && tx.paymentRef?.startsWith("cs_")) {
    checkoutSessionId = tx.paymentRef;
  }

  try {
    if (!paymentIntentId && checkoutSessionId) {
      const session = await stripe.checkout.sessions.retrieve(checkoutSessionId);
      paymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null;
      if (session.payment_status !== "paid" && session.status !== "complete") {
        return {
          ok: false,
          error: `Checkout session is not paid (payment_status=${session.payment_status}, status=${session.status})`,
          code: "stripe_unpaid",
        };
      }
    }

    if (!paymentIntentId) {
      return {
        ok: false,
        error: "No Stripe PaymentIntent or Checkout Session reference on this transaction",
        code: "missing_stripe_ref",
      };
    }

    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    const expectedCents = Math.round((tx.buyerTotal ?? tx.amount) * 100);
    const verifiedCents = paymentIntent.amount_received || paymentIntent.amount;
    const currency = (paymentIntent.currency ?? "").toUpperCase();

    if (paymentIntent.status !== "succeeded") {
      return {
        ok: false,
        error: `Stripe PaymentIntent status is "${paymentIntent.status}", not succeeded`,
        code: "stripe_not_succeeded",
      };
    }
    if (currency !== (tx.currency ?? "USD").toUpperCase()) {
      return {
        ok: false,
        error: `Currency mismatch: Stripe=${currency}, local=${tx.currency}`,
        code: "currency_mismatch",
      };
    }
    if (verifiedCents !== expectedCents) {
      return {
        ok: false,
        error: `Amount mismatch: Stripe=${verifiedCents} cents, local=${expectedCents} cents`,
        code: "amount_mismatch",
      };
    }

    return {
      ok: true,
      paymentIntentId,
      amountCents: verifiedCents,
      currency,
      status: paymentIntent.status,
      checkoutSessionId,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `Stripe lookup failed: ${String(err?.message ?? err).slice(0, 300)}`,
      code: "stripe_lookup_failed",
    };
  }
}
