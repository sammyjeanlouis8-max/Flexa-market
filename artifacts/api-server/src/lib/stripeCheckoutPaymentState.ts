/**
 * Normalize Stripe Checkout Session + PaymentIntent + local transaction status
 * into marketplace payment states for clients (web + native).
 */
export type CheckoutPaymentState =
  | "pending"
  | "processing"
  | "paid"
  | "canceled"
  | "failed"
  | "expired";

export function mapStripeCheckoutPaymentState(input: {
  sessionStatus?: string | null;
  paymentStatus?: string | null;
  paymentIntentStatus?: string | null;
  transactionPaymentStatus?: string | null;
}): CheckoutPaymentState {
  const tx = String(input.transactionPaymentStatus || "").toLowerCase();
  const pay = String(input.paymentStatus || "").toLowerCase();
  const session = String(input.sessionStatus || "").toLowerCase();
  const pi = String(input.paymentIntentStatus || "").toLowerCase();

  if (tx === "completed" || pay === "paid" || pay === "no_payment_required") {
    return "paid";
  }
  if (tx === "amount_mismatch" || tx === "failed" || pi === "payment_failed") {
    return "failed";
  }
  if (session === "expired") {
    return "expired";
  }
  if (pi === "canceled" || tx === "canceled" || tx === "cancelled") {
    return "canceled";
  }
  if (
    pi === "processing" ||
    pi === "requires_action" ||
    pi === "requires_confirmation" ||
    pi === "requires_capture"
  ) {
    return "processing";
  }
  if (session === "complete" && pay === "unpaid") {
    // Async methods may complete the session before funds clear.
    return "processing";
  }
  return "pending";
}
