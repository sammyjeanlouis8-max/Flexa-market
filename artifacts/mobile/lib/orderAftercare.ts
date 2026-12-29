/** Rules and wording for returns, cancellation and seller payment. No React here, so tests can run it. */
export const RETURN_REASONS = [
  { key: "not_as_described", text: "Not as described" },
  { key: "damaged", text: "Damaged" },
  { key: "wrong_item", text: "Wrong item" },
  { key: "defective", text: "Defective" },
  { key: "not_received", text: "Not received" },
  { key: "changed_mind", text: "Changed my mind" },
] as const;

/** The server also checks the return window. Haiti and Dominican local deliveries have no returns. */
export function canRequestReturn(
  order: { returnWindowOpen?: boolean; isBuyer: boolean; orderStatus: string; listingCountry: string | null },
  existing: { status: string } | null,
): boolean {
  return (
    order.returnWindowOpen !== false &&
    order.isBuyer &&
    order.orderStatus === "completed" &&
    !["Haiti", "Dominican Republic"].includes(order.listingCountry ?? "") &&
    (!existing || existing.status === "admin_rejected")
  );
}

export function returnStatusText(status: string): string {
  const text: Record<string, string> = {
    requested: "Waiting for the seller to respond.",
    seller_accepted: "Seller accepted the return.",
    seller_rejected: "Seller declined the return.",
    buyer_shipped: "Item sent back. Waiting for verification.",
    refunded: "Return refunded.",
    admin_rejected: "Return rejected by Flexa.",
  };
  return text[status] ?? "Return is being processed.";
}

export function cancellationText(status: string): string {
  const text: Record<string, string> = {
    requested: "Refund requested, awaiting verification.",
    processing: "Refund processing, not yet confirmed by Stripe.",
    refunded: "Stripe confirmed the refund to your original card.",
  };
  return text[status] ?? "This refund needs an administrator review.";
}

export type PayoutStatus =
  | "waiting_delivery" | "protection" | "hold" | "setup_required" | "processing" | "stripe_balance" | "released" | "closed";

/** Never says that money reached a bank: a Stripe balance is not a bank deposit. */
export function payoutText(status: string): string {
  const text: Record<PayoutStatus, string> = {
    waiting_delivery: "Payment confirmed. Funds are held until delivery.",
    protection: "Delivered. The buyer protection period is running.",
    hold: "On hold — this order needs a review before payment.",
    setup_required: "Connect Stripe to receive this payment.",
    processing: "Payment is being released.",
    stripe_balance: "Released to your Stripe balance. Not in your bank yet — see Stripe for the deposit date.",
    released: "Payment released.",
    closed: "Refunded or cancelled. No payment will be sent.",
  };
  return text[status as PayoutStatus] ?? text.hold;
}

export function missingReturnAddress(a: Record<string, string>): boolean {
  return ["recipientName", "phone", "line1", "city", "state", "postalCode", "country"].some((k) => !a[k]?.trim());
}
