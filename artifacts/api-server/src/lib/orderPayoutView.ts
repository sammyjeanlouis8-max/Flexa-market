import { isPayoutBlocked } from "./settlementEligibility";
import { sellerSettlementUsd } from "./escrowSettlement";

export type OrderPayoutStatus =
  | "waiting_delivery" | "protection" | "hold" | "setup_required" | "processing" | "stripe_balance" | "released" | "closed";

type Order = {
  amount: number;
  currency: string | null;
  sellerEarnings: number | null;
  deliveryMethod: string | null;
  deliveryFeeUsd: number | null;
  orderStatus: string | null;
  paymentStatus: string | null;
  settlementStatus: string | null;
  settlementMethod: string | null;
  settlementError: string | null;
  escrowReleased: boolean;
  autoReleaseAt: Date | string | null;
};

const CLOSED = ["cancelled", "refunded", "returned", "return_refunded", "failed"];

/**
 * What the seller may see about the money for one order. Read-only: it never
 * authorizes a release. A Stripe transfer is reported as a Stripe balance,
 * never as a bank deposit, and a date is only an estimate after delivery.
 */
export function orderPayoutView(order: Order, handoffClaim: string | null, financialHold = false) {
  let amountUsd: number | null = null;
  if (order.sellerEarnings != null && (order.currency ?? "").toUpperCase() === "USD") {
    try { amountUsd = sellerSettlementUsd(order); } catch { amountUsd = null; }
  }
  const view = (status: OrderPayoutStatus, estimatedReleaseAt: Date | string | null = null) => ({ status, amountUsd, estimatedReleaseAt });

  if (CLOSED.includes(order.orderStatus ?? "") || CLOSED.includes(order.paymentStatus ?? "")) return view("closed");
  if (financialHold || isPayoutBlocked(order.orderStatus, order.paymentStatus) || (handoffClaim && handoffClaim !== "dismissed")) return view("hold");
  if (order.paymentStatus !== "completed") return view("hold");
  if (order.escrowReleased && order.settlementStatus !== "paid") return view("hold");
  if (order.escrowReleased) return view(order.settlementMethod === "stripe_connect" ? "stripe_balance" : "released");
  if (["processing", "manual_pending"].includes(order.settlementStatus ?? "")) return view("processing");
  if (order.settlementStatus === "failed" && order.settlementError?.startsWith("Stripe seller destination is not ready")) return view("setup_required");
  if (!["pending", null, undefined].includes(order.settlementStatus)) return view("hold");
  if (order.orderStatus === "delivered" && order.autoReleaseAt) return view("protection", order.autoReleaseAt);
  return view("waiting_delivery");
}
