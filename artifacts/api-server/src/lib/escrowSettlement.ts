import type Stripe from "stripe";

export type SettlementRoute = "stripe_connect" | "fm_wallet";

export function resolveSettlementRoute(input: {
  paymentMethod: string;
  requiresStripePayout?: boolean;
  payoutPreference?: string | null;
  stripeAccountId?: string | null;
  stripeAccountStatus?: string | null;
}): SettlementRoute {
  if (input.requiresStripePayout) return "stripe_connect";
  return input.paymentMethod === "stripe" &&
    input.payoutPreference === "stripe" &&
    !!input.stripeAccountId &&
    input.stripeAccountStatus === "active"
    ? "stripe_connect"
    : "fm_wallet";
}

export function escrowTransferIdempotencyKey(transactionId: number): string {
  return `escrow-release-${transactionId}`;
}

export function escrowTransferGroup(transactionId: number): string {
  return `FM_ESCROW_${transactionId}`;
}
/** Use the order's frozen fee, in cents. Only direct seller delivery carries
 * this share through the product's payment rail. A separate driver's fee is
 * settled by delivery, including the Haiti seller takeover flow. */
export function sellerSettlementUsd(order: {
  amount: number;
  sellerEarnings: number | null;
  deliveryMethod: string | null;
  deliveryFeeUsd: number | null;
}): number {
  const sale = Math.round((order.sellerEarnings ?? order.amount) * 100);
  const fee =
    order.deliveryMethod === "self_delivery"
      ? Math.round((order.deliveryFeeUsd ?? 0) * 100)
      : 0;
  if (
    !Number.isSafeInteger(sale) ||
    sale < 0 ||
    !Number.isSafeInteger(fee) ||
    fee < 0
  ) {
    throw new Error("Invalid seller payment or delivery fee");
  }
  return (sale + Math.round((fee * 80) / 100)) / 100;
}

// Stripe compares the full body on retries, including metadata and description.
export function sellerTransferParams(
  id: number,
  destination: string,
  amountUsd: number,
) {
  return {
    amount: Math.round(amountUsd * 100),
    currency: "usd",
    destination,
    description: `FlexaMarket escrow release — order #${id}`,
    transfer_group: escrowTransferGroup(id),
    metadata: { transactionId: String(id) },
  };
}

export function matchingSellerTransfer(
  transfers: readonly {
    id: string;
    amount: number;
    currency: string;
    destination: string | { id: string } | null;
    reversed: boolean;
    amount_reversed: number;
    transfer_group: string | null;
  }[],
  expected: ReturnType<typeof sellerTransferParams>,
) {
  if (!transfers.length) return null;
  const t = transfers[0]!;
  const dest =
    typeof t.destination === "string" ? t.destination : t.destination?.id;
  if (
    transfers.length !== 1 ||
    t.amount !== expected.amount ||
    t.currency !== expected.currency ||
    t.transfer_group !== expected.transfer_group ||
    dest !== expected.destination ||
    t.reversed ||
    t.amount_reversed !== 0
  ) {
    throw new Error("Existing Stripe transfer needs manual reconciliation");
  }
  return t.id;
}

/** New transfers must be backed by the actual captured charge; never fall
 * back to the platform balance. Existing transfers are reconciled separately
 * so pre-migration transfers do not get reissued. */
export function verifiedTransferSource(input: {
  paymentStatus: string;
  paymentCurrency: string;
  amountReceived: number;
  charge: {
    id: string;
    currency: string;
    amount: number;
    amount_captured: number;
    amount_refunded: number;
    paid: boolean;
    captured: boolean;
    disputed: boolean;
  } | null;
  expectedPaymentCents: number;
  transfer: ReturnType<typeof sellerTransferParams>;
}): string {
  const c = input.charge;
  if (!c || !c.id.startsWith("ch_") || input.paymentStatus !== "succeeded" ||
      input.paymentCurrency !== input.transfer.currency || c.currency !== input.transfer.currency ||
      !Number.isSafeInteger(input.expectedPaymentCents) || input.expectedPaymentCents <= 0 ||
      input.amountReceived !== input.expectedPaymentCents || c.amount !== input.expectedPaymentCents ||
      !c.paid || !c.captured || c.disputed || c.amount_refunded !== 0 ||
      !Number.isSafeInteger(input.transfer.amount) || input.transfer.amount <= 0 ||
      !Number.isSafeInteger(c.amount_captured) || c.amount_captured !== input.expectedPaymentCents ||
      c.amount_captured < input.transfer.amount) {
    throw new Error("Stripe seller transfer requires a matching captured, undisputed source charge");
  }
  return c.id;
}

export async function withVerifiedSellerTransferSource(
  stripe: Stripe,
  params: ReturnType<typeof sellerTransferParams>,
  paymentIntentId: string | null | undefined,
  expectedPaymentCents: number,
) {
  if (!paymentIntentId || !paymentIntentId.startsWith("pi_")) {
    throw new Error("Stripe seller transfer missing source PaymentIntent; manual review required");
  }
  const payment = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
  const charge = typeof payment.latest_charge === "string"
    ? await stripe.charges.retrieve(payment.latest_charge)
    : payment.latest_charge;
  if (payment.id !== paymentIntentId || charge?.livemode !== payment.livemode) {
    throw new Error("Stripe seller source payment mismatch");
  }
  return {
    ...params,
    source_transaction: verifiedTransferSource({
      paymentStatus: payment.status,
      paymentCurrency: payment.currency,
      amountReceived: payment.amount_received,
      charge,
      expectedPaymentCents,
      transfer: params,
    }),
  };
}
