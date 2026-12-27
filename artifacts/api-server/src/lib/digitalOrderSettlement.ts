import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import type Stripe from "stripe";
import { getStripeClient } from "./stripeClient";
import { recordEarnings } from "./sellerSettlementLedger";
import { digitalPayoutRoute, digitalSettlementAmount, digitalTransferGroup } from "./digitalOrderSettlementPolicy";
import { logger } from "./logger";

type Order = {
  id: number; seller_id: number; buyer_id: number; buyer_accepted_at: Date | null;
  status: string; payment_status: string; amount_cents: number; currency: string;
  commission_cents: number | null; seller_net_cents: number | null;
};
type Settlement = {
  order_id: number; seller_id: number; route: string | null; country: string | null;
  amount_cents: number | null; currency: string; status: string;
  stripe_destination: string | null;
};
type Session = {
  stripe_session_id: string; payment_request_id: number; amount_cents: number;
  refunded_cents: number; provider_id: number; client_id: number; currency: string; payment_method?: string;
};
type WalletDebitProof = { payment_ref: string; user_id: number; amount_usd: number; type: string; status: string };
class SettlementReview extends Error {}
function requireReview(condition: unknown, message: string): asserts condition {
  if (!condition) throw new SettlementReview(message);
}
function rows<T>(value: unknown): T[] { return (value as {rows: T[]}).rows; }
function row<T>(value: unknown): T | undefined { return rows<T>(value)[0]; }

/** Independently verify captured Stripe funds, not just the local paid flag.
 * An unidentified, disputed, pending, or partially refunded charge fails closed. */
export async function verifyDigitalSettlementPayments(stripe: Stripe, order: Order, sessions: Session[], walletDebits: WalletDebitProof[] = []) {
  const intents = new Set<string>();
  let total = 0;
  requireReview(sessions.length > 0 && sessions.length <= 100, "Missing or excessive payment sessions");
  for (const session of sessions) {
    requireReview(session.provider_id === order.seller_id && session.client_id === order.buyer_id &&
      session.currency.toUpperCase() === order.currency.toUpperCase(), "Payment parties or currency mismatch");
    if (session.payment_method === "fm_card") {
      const ref = session.stripe_session_id;
      const proofs = walletDebits.filter(entry => entry.payment_ref === ref);
      const proof = proofs[0];
      requireReview(order.currency.toUpperCase() === "USD" && ref.startsWith("fm_digital_") &&
        !intents.has(ref) && proofs.length === 1 && proof &&
        Number(proof.user_id) === order.buyer_id && proof.status === "completed" &&
        proof.type === "digital_fm_card_debit" && Math.round(Number(proof.amount_usd) * 100) === -session.amount_cents &&
        Number(session.refunded_cents) === 0 && Number.isSafeInteger(session.amount_cents) && session.amount_cents > 0,
        "FM Card debit not verified");
      intents.add(ref);
      total += session.amount_cents;
      continue;
    }
    requireReview(!session.payment_method || session.payment_method === "stripe", "Unknown payment method");
    let intentId = session.stripe_session_id;
    if (intentId.startsWith("cs_")) {
      const checkout = await stripe.checkout.sessions.retrieve(intentId);
      requireReview(checkout.payment_status === "paid" && checkout.amount_total === session.amount_cents,
        "Checkout has not been paid in full");
      intentId = typeof checkout.payment_intent === "string" ? checkout.payment_intent : checkout.payment_intent?.id ?? "";
    }
    requireReview(intentId.startsWith("pi_") && !intents.has(intentId), "Missing or duplicate payment intent");
    intents.add(intentId);
    const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] });
    const charge = intent.latest_charge;
    const metadata = intent.metadata;
    requireReview(intent.status === "succeeded" && intent.amount_received === session.amount_cents &&
      intent.currency.toUpperCase() === order.currency.toUpperCase() &&
      metadata.flexaModule === "services_chat_payment" && metadata.orderId === String(order.id) &&
      metadata.paymentRequestId === String(session.payment_request_id) &&
      metadata.providerId === String(order.seller_id) && metadata.clientId === String(order.buyer_id) &&
      charge && typeof charge !== "string" && charge.paid && charge.captured && !charge.disputed &&
      !intent.transfer_data && !charge.transfer &&
      charge.amount_captured === session.amount_cents && charge.amount_refunded === session.refunded_cents,
      "Charge not verified or already transferred");
    if (session.refunded_cents) {
      const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 });
      requireReview(!refunds.has_more && refunds.data.every(r => r.status === "succeeded") &&
        refunds.data.reduce((sum, r) => sum + r.amount, 0) === session.refunded_cents,
        "Refund not fully reconciled");
    }
    const net = session.amount_cents - session.refunded_cents;
    requireReview(Number.isSafeInteger(net) && net >= 0, "Invalid charge amount");
    total += net;
  }
  requireReview(total === order.amount_cents, "Captured funds do not equal order total");
}

export async function releaseDigitalOrderSettlement(orderId: number, stripe: Stripe) {
  // Explicit operational enablement, never switched on by migrations or CI.
  if (process.env.DIGITAL_SERVICE_PAYOUTS_ENABLED !== "true") return;
  await db.transaction(async tx => {
    const order = row<Order>(await tx.execute(sql`SELECT * FROM digital_service_orders WHERE id = ${orderId} FOR UPDATE`));
    const settlement = row<Settlement>(await tx.execute(sql`SELECT * FROM digital_service_settlements WHERE order_id = ${orderId} FOR UPDATE`));
    if (!order || !settlement || settlement.status !== "held" || order.status !== "completed" ||
        !order.buyer_accepted_at || order.payment_status !== "paid") return;
    try {
      const dispute = row(await tx.execute(sql`SELECT id FROM digital_service_disputes
        WHERE order_id = ${orderId} AND status <> 'resolved' LIMIT 1`));
      if (dispute) return; // stay held until human resolution
      requireReview(settlement.seller_id === order.seller_id && settlement.route &&
        settlement.currency === order.currency.toUpperCase(), "Settlement snapshot mismatch");
      const amount = digitalSettlementAmount({ gross: order.amount_cents, net: order.seller_net_cents, commission: order.commission_cents });
      requireReview(amount === settlement.amount_cents, "Settlement amount mismatch");
      // Existing FM wallet entries are USD. Do not invent an FX rate, even for Connect.
      requireReview(settlement.currency === "USD", "Non-USD payout requires currency reconciliation");
      const seller = row<{ country: string | null; stripe_account_id: string | null; stripe_account_status: string }>(
        await tx.execute(sql`SELECT country, stripe_account_id, stripe_account_status FROM users WHERE id = ${order.seller_id} FOR SHARE`));
      requireReview(seller && digitalPayoutRoute(seller.country) === settlement.route, "Seller payout country changed");
      const sessions = rows<Session>(await tx.execute(sql`
        SELECT s.stripe_session_id, s.payment_request_id, s.amount_cents, s.refunded_cents, s.payment_method, r.provider_id, r.client_id, r.currency
        FROM digital_chat_checkout_sessions s JOIN digital_chat_payment_requests r ON r.id = s.payment_request_id
        WHERE r.order_id = ${orderId} AND s.status = 'paid' ORDER BY s.stripe_session_id
      `));
      const hasWalletPayment = sessions.some(s => s.payment_method === "fm_card");
      requireReview(!hasWalletPayment || settlement.route === "fm_wallet", "FM Card cannot fund a foreign payout");
      const walletDebits = hasWalletPayment ? rows<WalletDebitProof>(await tx.execute(sql`
        SELECT w.payment_ref, w.user_id, w.amount_usd, w.type, w.status
        FROM wallet_transactions w JOIN digital_chat_checkout_sessions s ON s.stripe_session_id = w.payment_ref
        JOIN digital_chat_payment_requests r ON r.id = s.payment_request_id
        WHERE r.order_id = ${orderId} AND s.status = 'paid' AND s.payment_method = 'fm_card'
      `)) : [];
      await verifyDigitalSettlementPayments(stripe, order, sessions, walletDebits);
      const reference = `digital-order-${orderId}-release`;
      let transferId: string | null = null;
      if (settlement.route === "fm_wallet") {
        await recordEarnings(tx, order.seller_id, amount / 100, "sale_earnings", reference,
          `Digital service earnings — order #${orderId}`, true);
      } else {
        if (!seller.stripe_account_id || seller.stripe_account_status !== "active") return; // onboarding pending
        const destination = settlement.stripe_destination ?? seller.stripe_account_id;
        requireReview(destination === seller.stripe_account_id, "Stripe account changed after payout attempt");
        const group = digitalTransferGroup(orderId);
        const existing = await stripe.transfers.list({ transfer_group: group, limit: 100 });
        if (existing.data.length || existing.has_more) {
          const prior = existing.data[0];
          requireReview(!existing.has_more && existing.data.length === 1 && prior &&
            prior.amount === amount && prior.currency === "usd" &&
            (typeof prior.destination === "string" ? prior.destination : prior.destination?.id) === destination &&
            !prior.reversed && prior.amount_reversed === 0 && prior.metadata.digitalOrderId === String(orderId),
            "Existing transfer needs reconciliation");
          transferId = prior.id;
        } else {
          const account = await stripe.accounts.retrieve(destination);
          if (account.capabilities?.transfers !== "active" || !account.payouts_enabled) return;
          const transfer = await stripe.transfers.create({
            amount, currency: "usd", destination, transfer_group: group,
            metadata: { digitalOrderId: String(orderId) },
          }, { idempotencyKey: reference });
          transferId = transfer.id;
        }
        await recordEarnings(tx, order.seller_id, amount / 100, "sale_earnings", reference,
          `Digital Stripe Connect transfer ${transferId}`, false);
        await tx.execute(sql`UPDATE digital_service_settlements SET stripe_destination = ${destination} WHERE order_id = ${orderId}`);
      }
      await tx.execute(sql`UPDATE digital_service_settlements SET status = 'paid',
        stripe_transfer_id = ${transferId}, last_error = NULL, updated_at = NOW() WHERE order_id = ${orderId}`);
    } catch (err) {
      if (!(err instanceof SettlementReview)) throw err; // rollback and safe retry
      await tx.execute(sql`UPDATE digital_service_settlements SET status = 'review',
        last_error = ${err.message}, updated_at = NOW() WHERE order_id = ${orderId}`);
      logger.warn({ orderId, reason: err.message }, "Digital payout requires reconciliation");
    }
  });
}

export async function sweepDigitalOrderSettlements() {
  if (process.env.DIGITAL_SERVICE_PAYOUTS_ENABLED !== "true") return;
  const pending = rows<{order_id: number}>(await db.execute(sql`
    SELECT s.order_id FROM digital_service_settlements s JOIN digital_service_orders o ON o.id = s.order_id
    WHERE s.status = 'held' AND o.status = 'completed' AND o.buyer_accepted_at IS NOT NULL AND o.payment_status = 'paid'
      AND NOT EXISTS (SELECT 1 FROM digital_service_disputes d WHERE d.order_id = o.id AND d.status <> 'resolved')
    ORDER BY s.updated_at LIMIT 20
  `));
  if (!pending.length) return;
  const stripe = await getStripeClient();
  for (const {order_id} of pending) {
    try { await releaseDigitalOrderSettlement(order_id, stripe); }
    catch (err) { logger.error({ err, orderId: order_id }, "Digital payout retry required"); }
    // Rotate held rows so missing onboarding cannot starve the queue.
    await db.execute(sql`UPDATE digital_service_settlements SET updated_at = NOW() WHERE order_id = ${order_id} AND status = 'held'`);
  }
}
