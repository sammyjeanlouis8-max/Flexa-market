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
