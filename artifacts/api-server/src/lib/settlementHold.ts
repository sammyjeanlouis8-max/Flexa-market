import { sql } from "drizzle-orm";
import type { db, transactionsTable } from "@workspace/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Purchase = typeof transactionsTable.$inferSelect;

// Both the initial claim and a worker taking over an interrupted claim must
// check this under the same purchase lock used by buyer reports and refunds.
export async function hasSettlementHold(
  q: Tx,
  purchase: Purchase,
): Promise<boolean> {
  const { id, sellerUserId, userId, deliveryMethod } = purchase;
  if (purchase.type !== "purchase" || !sellerUserId || sellerUserId === userId)
    return true;
  if (
    purchase.paymentMethod === "stripe" &&
    (!["succeeded", "paid"].includes(purchase.stripeVerifiedStatus ?? "") ||
      purchase.stripeVerifiedAmountCents !==
        Math.round((purchase.buyerTotal ?? purchase.amount) * 100) ||
      purchase.stripeVerifiedCurrency?.toUpperCase() !==
        purchase.currency.toUpperCase())
  )
    return true;

  const result = await q.execute(sql`
    SELECT 1 WHERE EXISTS (
      SELECT 1 FROM stripe_refund_ledger WHERE transaction_id = ${id}
        AND provider_status IN ('succeeded','pending','processing','approval_required','reconciliation_required')
    ) OR EXISTS (
      SELECT 1 FROM settlement_recovery_reservations WHERE transaction_id = ${id}
        AND status = 'pending' AND kind IN ('refund','dispute')
    ) OR (
      (${deliveryMethod === "self_delivery"} OR EXISTS (
        SELECT 1 FROM market_handoffs WHERE order_id = ${id}
      )) AND NOT EXISTS (
        SELECT 1 FROM market_handoffs h WHERE h.order_id = ${id}
          AND h.seller_id = ${sellerUserId} AND h.buyer_id = ${userId}
          AND ${purchase.orderStatus === "delivered"} AND h.stage = 'delivered'
          AND h.delivered_at <= now() AND (h.claim IS NULL OR h.claim = 'dismissed')
          AND (h.release_at <= now() OR (
            h.decision = 'yes' AND h.rating IN (4,5) AND h.final_at <= now()
            AND h.final_at >= h.rated_at + interval '24 hours'
          ))
      )
    )`);
  return result.rows.length > 0;
}
