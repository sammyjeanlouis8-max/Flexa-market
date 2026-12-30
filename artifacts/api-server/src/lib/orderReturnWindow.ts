import { getReturnWindowDays } from "./internationalShipping";

type Order = {
  orderStatus: string | null;
  listingCountry: string | null;
  escrowReleasedAt: Date | null;
  deliveredAt: Date | null;
  buyerConfirmedAt: Date | null;
};

// Read-only preview. POST /orders/:id/return still checks the locked row,
// the buyer, final handoff and any earlier request before inserting.
export function returnWindowOpen(order: Order, finalHandoff: boolean, now = Date.now()) {
  if (finalHandoff || order.orderStatus !== "completed") return false;
  const days = getReturnWindowDays(order.listingCountry ?? "");
  const start = order.escrowReleasedAt ?? order.deliveredAt ?? order.buyerConfirmedAt;
  if (!start || days <= 0) return false;
  const elapsed = now - start.getTime();
  return elapsed >= 0 && elapsed <= days * 86_400_000;
}
