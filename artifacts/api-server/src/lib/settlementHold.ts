import { sql } from "drizzle-orm";
import type { db, transactionsTable } from "@workspace/db";
import { dueForCountry } from "./handoffPolicy";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Purchase = typeof transactionsTable.$inferSelect;

/** Derive the protection window only from recorded delivery evidence, never
 * from the shipping timer or a seller-entered order status. */
export async function verifiedDeliveryWindow(q: Tx, purchase: Purchase) {
  const result = await q.execute(sql`
    SELECT MAX(proof_at) AS proof_at FROM (
      SELECT h.delivered_at AS proof_at FROM market_handoffs h
        WHERE h.order_id = ${purchase.id} AND h.stage = 'delivered'
          AND h.buyer_id = ${purchase.userId} AND h.seller_id = ${purchase.sellerUserId}
      UNION ALL
      SELECT d.delivered_at FROM deliveries d
        WHERE d.transaction_id = ${purchase.id} AND d.status = 'delivered'
          AND d.code_verified_at IS NOT NULL
          AND d.buyer_id = ${purchase.userId} AND d.seller_id = ${purchase.sellerUserId}
      UNION ALL
      SELECT s.last_update FROM shipments s
        WHERE s.order_id = ${purchase.id} AND s.tracking_status = 'delivered'
          AND s.buyer_id = ${purchase.userId} AND s.seller_id = ${purchase.sellerUserId}
          AND s.raw_snapshot IS NOT NULL
      UNION ALL
      SELECT ${purchase.buyerConfirmedAt?.toISOString() ?? null}::timestamptz
        WHERE ${purchase.orderStatus === "delivered"} AND ${purchase.deliveryMethod !== "self_delivery"}
          AND NOT EXISTS (SELECT 1 FROM market_handoffs h WHERE h.order_id = ${purchase.id})
    ) evidence
  `);
  const proof = result.rows[0]?.proof_at;
  if (!proof) return null;
  const deliveredAt = proof instanceof Date ? proof : new Date(String(proof));
  if (!Number.isFinite(deliveredAt.getTime()) || deliveredAt > new Date()) return null;
  return { deliveredAt, releaseAt: dueForCountry(deliveredAt, purchase.listingCountry ?? "") };
}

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

  const window = await verifiedDeliveryWindow(q, purchase);
  if (!window || window.releaseAt > new Date()) return true;

  const result = await q.execute(sql`
    SELECT 1 WHERE ${financialHoldCondition(purchase)} OR (
      (${deliveryMethod === "self_delivery"} OR EXISTS (
        SELECT 1 FROM market_handoffs WHERE order_id = ${id}
      )) AND NOT EXISTS (
        SELECT 1 FROM market_handoffs h WHERE h.order_id = ${id}
          AND h.seller_id = ${sellerUserId} AND h.buyer_id = ${userId}
          AND ${purchase.orderStatus === "delivered"} AND h.stage = 'delivered'
          AND h.delivered_at <= now() AND (h.claim IS NULL OR h.claim = 'dismissed')
          AND h.release_at <= now()
      )
    )`);
  return result.rows.length > 0;
}


// Share the financial blockers with the seller display without requiring that
// the delivery protection period has already expired just to show an estimate.
export function financialHoldCondition(purchase: Purchase) {
  const { id } = purchase;
  return sql`(EXISTS (
      SELECT 1 FROM stripe_refund_ledger WHERE transaction_id = ${id}
        AND provider_status IN ('succeeded','pending','processing','approval_required','reconciliation_required')
    ) OR EXISTS (
      SELECT 1 FROM settlement_recovery_reservations WHERE transaction_id = ${id}
        AND status = 'pending' AND kind IN ('refund','dispute')
    ) OR EXISTS (
      SELECT 1 FROM chargebacks WHERE stripe_payment_intent_id = ${purchase.stripePaymentIntentId ?? null}
        AND status IN ('open','lost')
    ) OR EXISTS (
      SELECT 1 FROM order_returns WHERE order_id = ${id}
        AND status IN ('requested','seller_accepted','seller_rejected','buyer_shipped','processing')
    ))`;
}
