import { isPickupOrder, orderAddressFields } from "../lib/pickupPrivacy";
import { returnWindowOpen } from "../lib/orderReturnWindow";
import { orderPayoutView } from "../lib/orderPayoutView";
import { recordSellerSettlement } from "../lib/sellerSettlementLedger";
import { financialHoldCondition, hasSettlementHold, verifiedDeliveryWindow } from "../lib/settlementHold";
import { openSellerAlert } from "../lib/handoffJobs";
import { contactOnlyError, hasContactOnlyListing } from "../lib/contactOnlyCheckout";
import crypto from "node:crypto";
import { Router } from "express";
import { db, transactionsTable, usersTable, listingsTable, offersTable, notificationsTable, promoWalletTable, walletTransactionsTable, walletTransfersTable, sellerPayoutAccountsTable, marketplaceSellerPayoutsTable, deliveriesTable, driversTable, stripeRefundLedgerTable, shipmentsTable } from "@workspace/db";
import { eq, desc, and, or, sql, notInArray, inArray, aliasedTable } from "drizzle-orm";
import { requireAuth, requireAdmin, requireSuperAdmin, requireFinanceAdmin, requireCardNotBlocked, hasFinanceAdminAccess } from "../middlewares/auth";
import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";
import { handleSellerSalesReport } from "./sellerSalesReport";
import { sendPushToUser } from "../lib/push";
import { sendOrderPush } from "../lib/orderNotificationPush";
import { orderLabelDelivery } from "../lib/orderLabelDelivery";
import { orderDistanceKm } from "../lib/orderDistance";
import { sendExpoPushToUser, sendNewOrderAlertsForSeller } from "../lib/expo-push";
import { logger } from "../lib/logger";
import { sendEmail } from "../lib/email";
import { escrowReleasedSellerEmail } from "../lib/emailTemplates";
import { notifyBuyerHaitiDeliveryPin } from "../lib/haitiDeliveryPinNotify";
import { isDomesticHaitiPinDelivery } from "../lib/deliveryConfirmationPolicy";
import { getStripeClient } from "../lib/stripeClient";
import { requireActiveStripeDestination } from "../lib/usSellerPayoutPolicy";
import { requireNewSalePayout, NEW_SALE_PAYOUT_ERROR } from "../lib/newSalePayoutPolicy";
import { sellerSettlementUsd, sellerTransferParams, matchingSellerTransfer, escrowTransferIdempotencyKey, resolveSettlementRoute, withVerifiedSellerTransferSource } from "../lib/escrowSettlement";
import {
  getDefaultCommissionRate, setDefaultCommissionRate,
  getMoncashRate, setMoncashRate, getStripeRate, setStripeRate,
  getBuyerFeeRate, setBuyerFeeRate,
  quoteForListing,
  quoteStripeMarketplacePurchase,
  MIN_RATE, MAX_RATE,
  DEFAULT_RATE_MONCASH, DEFAULT_RATE_STRIPE, DEFAULT_BUYER_FEE_STRIPE,
} from "../lib/commission";
import { getDisplayRate, setExchangeRate, setSpread, getExchangeRate, getSpread, getDopRate, setDopRate, getAllRates, convertToUsd, setCashoutHtgRate } from "../lib/exchange-rate";
import {
  PAYOUT_BLOCKED_ORDER_STATUSES,
  PAYOUT_BLOCKED_PAYMENT_STATUSES,
  isPayoutBlocked,
  payoutEligibilityPredicate,
} from "../lib/settlementEligibility";
import { getEmergencyBlock } from "../lib/emergencyControls";

import { dominicanOrderMode } from "../lib/dominicanFulfillment";
import { cardPayment, requestCardCancellation } from "../lib/cardCancellation";
import { randomInt } from "node:crypto";
import rateLimit from "express-rate-limit";

const router = Router();
const sellerDeliveryCodeLimit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 5, skipSuccessfulRequests: true,
  keyGenerator: req => `${req.userId}:${req.params.id}`,
  message: { error: "Twòp tantativ pou kòd sa a. Eseye ankò apre 15 minit." },
});

const CARRIERS = [
  "UPS", "FedEx", "DHL", "USPS", "Canada Post",
  "Royal Mail", "La Poste", "Australia Post", "Colissimo",
  "Amazon Logistics", "Other",
] as const;

// ─── Escrow release ────────────────────────────────────────────────────────────

export async function releaseEscrow(
  txId: number,
  triggeredBy: "buyer" | "auto" | "carrier",
): Promise<void> {
  const payoutFreeze = await getEmergencyBlock("payouts");
  if (payoutFreeze) {
    logger.warn({ txId, triggeredBy, code: payoutFreeze.code }, "Escrow release blocked: emergency payout freeze");
    return;
  }
  const [tx] = await db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.id, txId));

  if (!tx || tx.escrowReleased || !tx.sellerUserId) return;
  if(tx.deliveryMethod==="self_delivery" && tx.orderStatus!=="delivered")return;
  const sellerUserId = tx.sellerUserId;
  // Carrier delivery is evidence of movement, not permission to pay. These
  // guards run before every payment-method-specific settlement branch.
  if (isPayoutBlocked(tx.orderStatus, tx.paymentStatus)) {
    logger.warn({ txId, orderStatus: tx.orderStatus, paymentStatus: tx.paymentStatus, triggeredBy }, "Escrow release blocked: order/payment is not payout eligible");
    return;
  }
  if (tx.paymentStatus !== "completed") {
    logger.warn({ txId, paymentStatus: tx.paymentStatus, triggeredBy }, "Escrow release blocked: payment is not completed");
    return;
  }
  if (tx.stripeTransferId || !["pending", "failed", "legacy_review"].includes(tx.settlementStatus)) return;
  if (tx.paymentMethod === "stripe" && tx.settlementStatus !== "legacy_review") {
    const expectedCents = Math.round((tx.buyerTotal ?? tx.amount) * 100);
    const verifiedPaymentMatches =
      ["succeeded", "paid"].includes(tx.stripeVerifiedStatus ?? "") &&
      tx.stripeVerifiedAmountCents === expectedCents &&
      (tx.stripeVerifiedCurrency ?? "").toUpperCase() === tx.currency.toUpperCase();
    if (!verifiedPaymentMatches) {
      await db.update(transactionsTable).set({
        settlementError: "Seller payout blocked: Stripe provider amount, currency, or captured status is not an exact match",
      }).where(eq(transactionsTable.id, txId));
      logger.error({ txId, expectedCents, verifiedCents: tx.stripeVerifiedAmountCents, verifiedStatus: tx.stripeVerifiedStatus }, "Escrow release blocked: Stripe verification mismatch");
      return;
    }
  }
  if (tx.paymentMethod === "stripe") {
    const [refundState] = await db.select({
      refundedCents: sql<number>`COALESCE(SUM(${stripeRefundLedgerTable.amountCents}), 0)`,
    }).from(stripeRefundLedgerTable).where(and(
      eq(stripeRefundLedgerTable.transactionId, txId),
      eq(stripeRefundLedgerTable.providerStatus, "succeeded"),
    ));
    if (Number(refundState?.refundedCents ?? 0) > 0) {
      await db.update(transactionsTable).set({
        settlementError: "Seller payout blocked: Stripe payment has a successful full or partial refund",
      }).where(eq(transactionsTable.id, txId));
      logger.error({ txId, refundedCents: refundState?.refundedCents }, "Escrow release blocked: refunded Stripe payment");
      return;
    }
  }

  // Record the protection window from verified evidence, not shipment time.
  // The settlement claim checks the same evidence again under the purchase lock.
  const deliveryWindow = await db.transaction(async q => {
    const [locked] = await q.select().from(transactionsTable)
      .where(eq(transactionsTable.id, txId)).for("update");
    if (!locked || locked.escrowReleased || locked.paymentStatus !== "completed" ||
        isPayoutBlocked(locked.orderStatus, locked.paymentStatus)) return null;
    const window = await verifiedDeliveryWindow(q, locked);
    if (!window) {
      await q.update(transactionsTable).set({
        settlementError: "Verified delivery evidence missing; manual review required",
        autoReleaseAt: null,
      }).where(eq(transactionsTable.id, txId));
      return null;
    }
    await q.update(transactionsTable).set({
      autoReleaseAt: window.releaseAt,
      deliveredAt: window.deliveredAt,
      orderStatus: locked.orderStatus === "completed" ? "completed" : "delivered",
    }).where(eq(transactionsTable.id, txId));
    return window;
  });
  if (!deliveryWindow || deliveryWindow.releaseAt > new Date()) return;

  const sellerEarnings = sellerSettlementUsd(tx);
  const [sellerRecord] = await db
    .select({
      stripeAccountId: usersTable.stripeAccountId,
      stripeAccountStatus: usersTable.stripeAccountStatus,
    })
    .from(usersTable)
    .where(eq(usersTable.id, tx.sellerUserId));
  const [payoutAccount] = await db
    .select({ cardPayoutMethod: sellerPayoutAccountsTable.cardPayoutMethod })
    .from(sellerPayoutAccountsTable)
    .where(eq(sellerPayoutAccountsTable.userId, tx.sellerUserId));

  // A retry must keep the claimed payment rail even after a preference change.
  const route = resolveSettlementRoute({
    paymentMethod: tx.paymentMethod,
    requiresStripePayout: tx.requiresStripePayout || tx.settlementMethod === "stripe_connect",
    payoutPreference: payoutAccount?.cardPayoutMethod,
    stripeAccountId: sellerRecord?.stripeAccountId,
    stripeAccountStatus: sellerRecord?.stripeAccountStatus,
  });
  if (route === "stripe_connect") {
    try {
      await requireActiveStripeDestination(sellerRecord?.stripeAccountId);
    } catch (err) {
      logger.warn({ err, txId }, "Required Stripe seller destination is not ready; holding escrow");
      await db.update(transactionsTable).set({
        settlementMethod: "stripe_connect",
        settlementStatus: "failed",
        settlementError: "Stripe seller destination is not ready; funds held, no FM wallet fallback",
      }).where(and(
        eq(transactionsTable.id, txId),
        eq(transactionsTable.escrowReleased, false),
        inArray(transactionsTable.settlementStatus, ["pending", "failed"]),
      ));
      return;
    }
  }

  let isLegacyPrepaid = false;
  if (tx.settlementStatus === "legacy_review") {
    try {
      const stripe = await getStripeClient();
      let paymentIntentId = tx.stripePaymentIntentId;
      if (!paymentIntentId) {
        const checkoutSessionId = tx.stripeCheckoutSessionId ??
          (tx.paymentRef?.startsWith("cs_") ? tx.paymentRef : null);
        if (!checkoutSessionId) {
          await db.update(transactionsTable)
            .set({ settlementError: "Legacy settlement needs manual review: no Stripe Checkout Session or PaymentIntent reference" })
            .where(eq(transactionsTable.id, txId));
          return;
        }
        const session = await stripe.checkout.sessions.retrieve(checkoutSessionId);
        paymentIntentId = typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null;
        if (!paymentIntentId) {
          await db.update(transactionsTable)
            .set({ settlementError: "Legacy settlement needs manual review: Checkout Session has no PaymentIntent" })
            .where(eq(transactionsTable.id, txId));
          return;
        }
        await db.update(transactionsTable)
          .set({ stripePaymentIntentId: paymentIntentId })
          .where(eq(transactionsTable.id, txId));
      }
      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
      const expectedCents = Math.round((tx.buyerTotal ?? tx.amount) * 100);
      const paymentIsValid =
        paymentIntent.status === "succeeded" &&
        paymentIntent.currency.toLowerCase() === tx.currency.toLowerCase() &&
        paymentIntent.amount_received === expectedCents;
      if (!paymentIsValid) {
        await db.update(transactionsTable)
          .set({ settlementError: "Legacy settlement needs manual review: PaymentIntent is not a matching successful payment" })
          .where(eq(transactionsTable.id, txId));
        return;
      }
      await db.update(transactionsTable)
        .set({
          stripeVerifiedAmountCents: paymentIntent.amount_received || paymentIntent.amount,
          stripeVerifiedStatus: paymentIntent.status,
          stripeVerifiedCurrency: paymentIntent.currency.toUpperCase(),
          stripeVerifiedAt: new Date(),
        })
        .where(eq(transactionsTable.id, txId));

      const [walletCredit] = await db
        .select({ id: walletTransactionsTable.id })
        .from(walletTransactionsTable)
        .where(and(
          eq(walletTransactionsTable.userId, tx.sellerUserId),
          eq(walletTransactionsTable.type, "sale_earnings"),
          eq(walletTransactionsTable.paymentRef, `order-${txId}`),
        ));
      isLegacyPrepaid = !!walletCredit || !!paymentIntent.transfer_data?.destination;
    } catch (err: any) {
      await db.update(transactionsTable)
        .set({
          settlementError: `Legacy payment verification failed: ${String(err?.message ?? err).slice(0, 420)}`,
        })
        .where(eq(transactionsTable.id, txId));
      throw err;
    }
  }
  const now = new Date();
  // Claim the settlement while holding the transaction row lock. Refund
  // reservations use the same lock, so neither side can pass its eligibility
  // check after the other has claimed the row.
  const [claimed] = await db.transaction(async claimTx => {
    const [lockedTx] = await claimTx.select().from(transactionsTable)
      .where(eq(transactionsTable.id, txId))
      .for("update");
    if (!lockedTx || lockedTx.escrowReleased ||
        !PAYOUT_BLOCKED_ORDER_STATUSES.every(status => lockedTx.orderStatus !== status) ||
        !PAYOUT_BLOCKED_PAYMENT_STATUSES.every(status => lockedTx.paymentStatus !== status) ||
        lockedTx.paymentStatus !== "completed") return [];
    if (lockedTx.settlementMethod !== tx.settlementMethod ||
        lockedTx.paymentMethod !== tx.paymentMethod || tx.requiresStripePayout !== lockedTx.requiresStripePayout ||
        lockedTx.stripeTransferId || lockedTx.sellerUserId !== sellerUserId || sellerSettlementUsd(lockedTx) !== sellerEarnings ||
        await hasSettlementHold(claimTx, lockedTx)) return [];
    const settlementStateAllowed = lockedTx.settlementStatus === "legacy_review"
      ? eq(transactionsTable.settlementStatus, "legacy_review")
      : inArray(transactionsTable.settlementStatus, ["pending", "failed"]);
    // Offline mobile money is one manual obligation. It must never also
    // create a spendable wallet credit or a second payout after Connect.
    if (route === "fm_wallet" && ["moncash", "natcash"].includes(lockedTx.paymentMethod)) {
      if (!["pending", "failed"].includes(lockedTx.settlementStatus)) return [];
      const [account] = await claimTx.select().from(sellerPayoutAccountsTable)
        .where(eq(sellerPayoutAccountsTable.userId, sellerUserId)).for("share");
      if (!account?.moncashVerified || !account.moncashNumber) {
        await claimTx.update(transactionsTable).set({
          settlementStatus: "failed", settlementError: "Verified mobile money number required",
          autoReleaseAt: sql`coalesce(${transactionsTable.autoReleaseAt}, now())`,
        }).where(eq(transactionsTable.id, txId));
        return [];
      }
      const [prior] = await claimTx.select({ id: walletTransactionsTable.id }).from(walletTransactionsTable)
        .where(eq(walletTransactionsTable.paymentRef, `order-${txId}`));
      if (prior) return [];
      const [queued] = await claimTx.insert(marketplaceSellerPayoutsTable).values({
        transactionId: txId, sellerId: sellerUserId, grossAmount: lockedTx.amount,
        commissionRate: lockedTx.commissionRate ?? 0, commissionAmount: lockedTx.commissionAmount ?? 0,
        netAmount: sellerEarnings, paymentMethod: lockedTx.paymentMethod,
        payoutMoncashNumber: account.moncashNumber, status: "pending",
      }).onConflictDoNothing().returning({ id: marketplaceSellerPayoutsTable.id });
      if (queued) {
        await claimTx.update(transactionsTable).set({
          settlementMethod: "manual_mobile", settlementStatus: "manual_pending",
          settlementAttemptedAt: now, autoReleaseAt: null, settlementError: null,
        }).where(eq(transactionsTable.id, txId));
      }
      return [];
    }
    return claimTx.update(transactionsTable)
      .set({
        settlementStatus: "processing",
        settlementMethod: isLegacyPrepaid ? "legacy_checkout" : route,
        settlementAttemptedAt: now,
        settlementError: null,
      })
      .where(and(
        eq(transactionsTable.id, txId),
        settlementStateAllowed,
        payoutEligibilityPredicate(),
      ))
      .returning({ id: transactionsTable.id });
  });

  if (!claimed) return;

  let stripeTransferId: string | null = null;
  if (!isLegacyPrepaid && route === "stripe_connect") {
    try {
      const stripe = await getStripeClient();
      const params = sellerTransferParams(txId, sellerRecord!.stripeAccountId!, sellerEarnings);
      const existing = await stripe.transfers.list({ transfer_group: params.transfer_group, limit: 2 });
      stripeTransferId = matchingSellerTransfer(existing.data, params);
      if (!stripeTransferId) {
        // Legacy verification may have repaired the saved PaymentIntent above.
        const [source] = await db.select({ paymentIntentId: transactionsTable.stripePaymentIntentId })
          .from(transactionsTable).where(eq(transactionsTable.id, txId));
        const sourced = await withVerifiedSellerTransferSource(
          stripe, params, source?.paymentIntentId, Math.round((tx.buyerTotal ?? tx.amount) * 100),
        );
        stripeTransferId = (await stripe.transfers.create(
          sourced, { idempotencyKey: escrowTransferIdempotencyKey(txId) },
        )).id;
      }
    } catch (err: any) {
      await db.update(transactionsTable)
        .set({ settlementStatus: "failed", settlementError: String(err?.message ?? err).slice(0, 500) })
        .where(and(eq(transactionsTable.id, txId), eq(transactionsTable.escrowReleased, false),
          eq(transactionsTable.settlementStatus, "processing")));
      throw err;
    }
  }

  const committed = await db.transaction(async (dbtx) => {
    const marked = await dbtx
      .update(transactionsTable)
      .set({
        escrowReleased: true,
        escrowReleasedAt: new Date(),
        orderStatus: "completed",
        deliveredAt: deliveryWindow.deliveredAt,
        settlementStatus: "paid",
        settlementMethod: isLegacyPrepaid ? "legacy_checkout" : route,
        settlementError: null,
        stripeTransferId,
      })
      .where(and(
        eq(transactionsTable.id, txId),
        eq(transactionsTable.escrowReleased, false),
        eq(transactionsTable.settlementStatus, "processing"),
        payoutEligibilityPredicate(),
      ))
      .returning({ id: transactionsTable.id });

    if (marked.length === 0) return false;
    await recordSellerSettlement(dbtx, tx, isLegacyPrepaid ? "legacy_checkout" : route, stripeTransferId);
    await dbtx.update(deliveriesTable).set({ sellerPaymentReleased: true, sellerPaymentReleasedAt: new Date() })
      .where(and(eq(deliveriesTable.transactionId, txId), eq(deliveriesTable.status, "delivered")));
    return true;
  });

  if (!committed) {
    logger.warn({ txId, triggeredBy }, "releaseEscrow: already settled by a concurrent call");
    return;
  }
  // Start referral commission validation window after successful delivery/settlement.
  void import("../lib/referralCommissions")
    .then(({ scheduleReferralCommissionAvailability }) =>
      scheduleReferralCommissionAvailability(txId, new Date()),
    )
    .catch((err) =>
      logger.error({ err, txId }, "scheduleReferralCommissionAvailability failed (non-fatal)"),
    );

  // Refund/dispute webhooks that observed processing are durably deferred;
  // apply their explicit post-payout recovery state only after this claim has
  // committed paid/escrowReleased.
  await import("../lib/settlementRecovery")
    .then(({ applyDeferredRecoveryForSettlement }) => applyDeferredRecoveryForSettlement(txId))
    .catch(error => logger.error({ error, txId }, "Deferred settlement recovery will retry asynchronously"));

  // Notify seller
  await db.insert(notificationsTable).values({
    userId: tx.sellerUserId,
    actorId: tx.userId,
    type: "order_delivered",
    listingId: tx.listingId ?? undefined,
    referenceId: tx.id,
  }).catch(() => {});

  void sendPushToUser(tx.sellerUserId, {
    title: "Lajan ou lage!",
    body: route === "stripe_connect" && !isLegacyPrepaid
      ? `$${sellerEarnings.toFixed(2)} lage sou kont Stripe ou pou kòmand #${txId}.`
      : `$${sellerEarnings.toFixed(2)} disponib pou kòmand #${txId}.`,
    url: `/orders/${txId}`,
    tag: `escrow-${txId}`,
  });

  // Fire-and-forget escrow release email to seller
  void (async () => {
    const [sellerUser] = await db
      .select({ email: usersTable.email, name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.id, sellerUserId));
    if (sellerUser?.email) {
      const tpl = escrowReleasedSellerEmail({
        sellerName: sellerUser.name ?? "Vandè",
        orderId: txId,
        listingTitle: `Kòmand #${txId}`,
        amount: sellerEarnings,
      });
      await sendEmail({ to: sellerUser.email, ...tpl });
    }
  })();

  logger.info({ txId, sellerUserId, sellerEarnings, triggeredBy, route, stripeTransferId, isLegacyPrepaid }, "Escrow released and seller settlement completed");
}

// ─── Background auto-release job ──────────────────────────────────────────────

async function runAutoRelease(): Promise<void> {
  try {
    // ── 1. Delivered orders: require verified proof and a matured protection window ──
    const overdueOrders = await db
      .select({ id: transactionsTable.id })
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.type, "purchase"),
          eq(transactionsTable.paymentStatus, "completed"),
          eq(transactionsTable.escrowReleased, false),
          sql`(${transactionsTable.autoReleaseAt} IS NULL OR ${transactionsTable.autoReleaseAt} <= NOW())`,
          sql`${transactionsTable.orderStatus} IN ('delivered', 'completed')`,
          // ── CRITICAL FIX: never auto-complete an order whose Flexa driver-pool
          // delivery has not actually been delivered. FM-pool deliveries
          // (delivery_method 'motorcycle' / 'car') must release escrow ONLY when a
          // driver completes the delivery (code verification) — never on a timer.
          // Without this gate, an order that NO driver ever accepted (delivery
          // still 'waiting') would auto-release funds to the seller with no
          // delivery ever happening. This is the root cause of orders
          // auto-completing without a driver.
          sql`NOT EXISTS (
            SELECT 1 FROM ${deliveriesTable} d
            WHERE d.transaction_id = ${transactionsTable.id}
              AND d.delivery_method IN ('motorcycle', 'car')
              AND d.status <> 'delivered'
          )`,
        ),
      );

    for (const order of overdueOrders) {
      await releaseEscrow(order.id, "auto").catch((err) =>
        logger.error({ err, orderId: order.id }, "Auto-release failed for order"),
      );
    }

    if (overdueOrders.length > 0) {
      logger.info({ count: overdueOrders.length }, "Auto-released overdue escrows");
    }

    // ── 2. Buyer-absent deadline expired → refund buyer, credit driver, restore listing ──
    const expiredAbsent = await db
      .select({
        id: deliveriesTable.id,
        transactionId: deliveriesTable.transactionId,
        driverUserId: deliveriesTable.driverUserId,
        buyerId: deliveriesTable.buyerId,
        sellerId: deliveriesTable.sellerId,
        listingId: deliveriesTable.listingId,
        feeUsd: deliveriesTable.feeUsd,
        driverEarnings: deliveriesTable.driverEarnings,
      })
      .from(deliveriesTable)
      .where(
        and(
          eq(deliveriesTable.status, "buyer_absent"),
          sql`${deliveriesTable.buyerRescheduleDeadline} IS NOT NULL`,
          sql`${deliveriesTable.buyerRescheduleDeadline} <= NOW()`,
        ),
      );

    for (const d of expiredAbsent) {
      try {
        const now = new Date();

        // a) Mark delivery as returned
        await db.update(deliveriesTable)
          .set({ status: "returned", updatedAt: now } as any)
          .where(eq(deliveriesTable.id, d.id));

        // b) Restore listing to available
        if (d.listingId) {
          await db.update(listingsTable)
            .set({ status: "available" } as any)
            .where(eq(listingsTable.id, d.listingId));
        }

        // c) Refund buyer (reverse the escrow — put product price back to buyer wallet)
        if (d.transactionId) {
          const [tx] = await db.select({
            amount: transactionsTable.amount,
            userId: transactionsTable.userId,
            escrowReleased: transactionsTable.escrowReleased,
          }).from(transactionsTable).where(eq(transactionsTable.id, d.transactionId)).limit(1);

          if (tx && !tx.escrowReleased) {
            // Buyer pays return delivery fee (same as feeUsd) from escrow — deducted from product price
            const feeUsd = d.feeUsd ?? 0;
            const refundAmt = Math.max(0, Math.round((tx.amount - feeUsd) * 100) / 100);
            const buyerId = tx.userId;
            // Mark escrow as released (so normal auto-release doesn't double-fire)
            await db.update(transactionsTable)
              .set({
                escrowReleased: true,
                escrowReleasedAt: now,
                orderStatus: "return_refunded",
              } as any)
              .where(eq(transactionsTable.id, d.transactionId));

            // Refund buyer wallet
            const [buyerWallet] = await db.select({ id: promoWalletTable.id })
              .from(promoWalletTable).where(eq(promoWalletTable.userId, buyerId)).limit(1);
            if (buyerWallet) {
              await db.update(promoWalletTable)
                .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundAmt}`, updatedAt: now })
                .where(eq(promoWalletTable.userId, buyerId));
            } else {
              await db.insert(promoWalletTable).values({ userId: buyerId, balanceUsd: refundAmt });
            }
            await db.insert(walletTransactionsTable).values({
              userId: buyerId,
              type: "refund",
              amountUsd: refundAmt,
              paymentRef: `buyer-absent-refund-${d.id}`,
              note: `Ranbousman — achtè pa t disponib — livrezon #FL-${d.id}`,
            }).catch(() => {});

            // Notify buyer
            await db.insert(notificationsTable).values({
              userId: buyerId,
              actorId: buyerId,
              type: "delivery_returned",
              referenceId: d.id,
              message: `📦 Ou pa t reskède. Kòmand retounen bay machann otomatikman. ${refundAmt > 0 ? `💰 Ranbousman $${refundAmt.toFixed(2)} ajoute nan wallet ou (frè retou $${feeUsd.toFixed(2)} dedwi).` : "Pa gen ranbousman — frè livrezon kouvri tout kòb la."}`,
            } as any).catch(() => {});
          }
        }

        // d) Credit driver 2× delivery fee (original trip + auto-return trip)
        if (d.driverUserId) {
          const driverFeePerTrip = d.driverEarnings ?? (d.feeUsd != null ? Math.round(d.feeUsd * 0.80 * 100) / 100 : 0);
          const driverFee = Math.round(driverFeePerTrip * 2 * 100) / 100;
          if (driverFee > 0) {
            const [dw] = await db.select({ id: promoWalletTable.id })
              .from(promoWalletTable).where(eq(promoWalletTable.userId, d.driverUserId)).limit(1);
            if (dw) {
              await db.update(promoWalletTable)
                .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${driverFee}`, updatedAt: now })
                .where(eq(promoWalletTable.userId, d.driverUserId));
            } else {
              await db.insert(promoWalletTable).values({ userId: d.driverUserId, balanceUsd: driverFee });
            }
            await db.insert(walletTransactionsTable).values({
              userId: d.driverUserId,
              type: "delivery_earnings",
              amountUsd: driverFee,
              paymentRef: `buyer-absent-driver-${d.id}`,
              note: `Frè 2× ale+retou (achtè absan, auto) — #FL-${d.id}`,
            }).catch(() => {});

            // Notify driver
            await db.insert(notificationsTable).values({
              userId: d.driverUserId,
              actorId: d.driverUserId,
              type: "delivery_returned",
              referenceId: d.id,
              message: `✅ Delè reskèd ekspire (auto-retou). $${driverFee.toFixed(2)} krédite nan kont ou (2× frè: ale + retou).`,
            } as any).catch(() => {});
          }
        }

        // e) Notify seller
        if (d.sellerId) {
          await db.insert(notificationsTable).values({
            userId: d.sellerId,
            actorId: d.sellerId,
            type: "delivery_returned",
            referenceId: d.id,
            message: `📦 Achtè a pa t reskède. Kòmand retounen ba ou. Pwodwi ou disponib ankò.`,
          } as any).catch(() => {});
        }

        logger.info({ deliveryId: d.id, transactionId: d.transactionId }, "Buyer-absent delivery auto-resolved");
      } catch (err) {
        logger.error({ err, deliveryId: d.id }, "Buyer-absent auto-resolution failed");
      }
    }

    if (expiredAbsent.length > 0) {
      logger.info({ count: expiredAbsent.length }, "Auto-resolved buyer-absent deliveries");
    }
  } catch (err) {
    logger.error({ err }, "Auto-release job error");
  }
}

// Run on startup (after a short delay) and every 30 minutes
setTimeout(runAutoRelease, 60_000);
setInterval(runAutoRelease, 30 * 60 * 1000);

// ─── Commission quote ──────────────────────────────────────────────────────────

router.get("/commission/quote", requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.query.listingId ?? ""), 10);
  if (!listingId) { res.status(400).json({ error: "listingId required" }); return; }
  const method = req.query.method ? String(req.query.method) : undefined;
  const deliveryFeeRaw = req.query.deliveryFeeUsd ? parseFloat(String(req.query.deliveryFeeUsd)) : null;
  let deliveryFeeUsd = deliveryFeeRaw !== null && deliveryFeeRaw > 0 ? deliveryFeeRaw : null;
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.country === "Dominican Republic") {
    deliveryFeeUsd = Math.round((listing.shippingCost ?? 0) * 100) / 100;
  }
  const offerId = req.query.offerId ? parseInt(String(req.query.offerId), 10) : null;
  let quotePriceNative = listing.price;
  if (offerId) {
    const [offer] = await db.select()
      .from(offersTable)
      .where(and(
        eq(offersTable.id, offerId),
        eq(offersTable.listingId, listingId),
        eq(offersTable.buyerId, req.userId!),
        eq(offersTable.status, "accepted"),
      ));
    if (!offer) { res.status(400).json({ error: "Offer not found or not accepted for this listing" }); return; }
    quotePriceNative = offer.counterAmount ?? offer.amount;
  }
  // Convert non-USD price to USD before computing commission breakdown
  const quoteCurrency = (listing as any).currency ?? "USD";
  let quotePrice = quotePriceNative;
  if (quoteCurrency === "HTG") {
    const { displayRate } = await getDisplayRate();
    quotePrice = parseFloat((quotePrice / displayRate).toFixed(2));
  } else if (quoteCurrency === "DOP") {
    const dopRate = await getDopRate();
    quotePrice = parseFloat((quotePrice / dopRate).toFixed(2));
  }
  const q = method === "card" || method === "stripe"
    ? await quoteStripeMarketplacePurchase(
        { sellerId: listing.sellerId, price: quotePrice },
        deliveryFeeUsd,
      )
    : await quoteForListing({ ...listing, price: quotePrice }, method, deliveryFeeUsd);
  // Referral surcharge: $0.50 added to purchases > $14.99 for buyers who were referred
  let referralFee = 0;
  if (quotePrice > 14.99) {
    const [buyerRef] = await db.select({ referredByUserId: usersTable.referredByUserId })
      .from(usersTable).where(eq(usersTable.id, req.userId!));
    if (buyerRef?.referredByUserId) referralFee = 0.50;
  }
  res.json({ ...q, referralFee });
});

// ─── Sales summary ────────────────────────────────────────────────────────────

router.get("/sales/dashboard", requireAuth, async (req, res): Promise<void> => {
  const { handleSellerSalesDashboard } = await import("./sellerSalesDashboard");
  await handleSellerSalesDashboard(req, res);
});

router.get("/sales/summary", requireAuth, async (req, res): Promise<void> => {
  // Retain the legacy no-query summary for existing callers. The new center
  // explicitly requests the monthly, paginated reporting contract.
  if (Object.keys(req.query).length > 0) {
    await handleSellerSalesReport(req, res);
    return;
  }
  const [agg] = await db.select({
    orderCount: sql<number>`count(*)::int`,
    totalSales:  sql<number>`coalesce(sum(${transactionsTable.amount}),0)::float`,
    totalCommission: sql<number>`coalesce(sum(${transactionsTable.commissionAmount}),0)::float`,
    netEarnings:  sql<number>`coalesce(sum(${transactionsTable.sellerEarnings}),0)::float`,
  })
    .from(transactionsTable)
    .innerJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .where(and(
      eq(listingsTable.sellerId, req.userId!),
      eq(transactionsTable.type, "purchase"),
      eq(transactionsTable.paymentStatus, "completed"),
      // Exclude cancelled and refunded orders — only count real completed sales
      notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
    ));

  res.json({
    orderCount: agg?.orderCount ?? 0,
    totalSales: agg?.totalSales ?? 0,
    totalCommission: agg?.totalCommission ?? 0,
    netEarnings: agg?.netEarnings ?? 0,
  });
});

router.get("/transactions/me", requireAuth, async (req, res): Promise<void> => {
  const txs = await db
    .select({
      id: transactionsTable.id,
      type: transactionsTable.type,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      paymentRef: transactionsTable.paymentRef,
      description: transactionsTable.description,
      createdAt: transactionsTable.createdAt,
      listingTitle: listingsTable.title,
    })
    .from(transactionsTable)
    .leftJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .where(and(
      eq(transactionsTable.userId, req.userId!),
      notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
    ))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(100);
  res.json(txs);
});

// ─── Orders: carrier list ──────────────────────────────────────────────────────

router.get("/orders/carriers", (_req, res): void => {
  res.json({ carriers: CARRIERS });
});

// ─── Orders: list (buyer) ──────────────────────────────────────────────────────

router.get("/orders/purchases", requireAuth, async (req, res): Promise<void> => {
  const rows = await db
    .select({
      id: transactionsTable.id,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      orderStatus: transactionsTable.orderStatus,
      trackingNumber: transactionsTable.trackingNumber,
      carrier: transactionsTable.carrier,
      trackingStatus: transactionsTable.trackingStatus,
      shipmentId: shipmentsTable.trackingId,
      estimatedDelivery: shipmentsTable.estimatedDelivery,
      escrowReleased: transactionsTable.escrowReleased,
      shippedAt: transactionsTable.shippedAt,
      deliveredAt: transactionsTable.deliveredAt,
      createdAt: transactionsTable.createdAt,
      listingCountry: transactionsTable.listingCountry,
      listingId: listingsTable.id,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
      sellerId: listingsTable.sellerId,
      sellerName: usersTable.name,
      deliveryStatus: deliveriesTable.status,
      cardRefundStatus: sql<string | null>`(SELECT status FROM card_cancellation_requests WHERE order_id = ${transactionsTable.id})`,
    })
    .from(transactionsTable)
    .innerJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(deliveriesTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .leftJoin(shipmentsTable, eq(shipmentsTable.orderId, transactionsTable.id))
    .where(and(
      eq(transactionsTable.userId, req.userId!),
      eq(transactionsTable.type, "purchase"),
      or(
        and(eq(transactionsTable.paymentStatus, "completed"), notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"])),
        sql`EXISTS(SELECT 1 FROM card_cancellation_requests WHERE order_id = ${transactionsTable.id})`,
      ),
    ))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(200);
  res.json(rows);
});

// ─── Orders: list (seller) ────────────────────────────────────────────────────

router.get("/orders/sales", requireAuth, async (req, res): Promise<void> => {
  const buyerAlias = aliasedTable(usersTable, "buyer");
  const driverUserAlias = aliasedTable(usersTable, "driver_user");
  const rows = await db
    .select({
      id: transactionsTable.id,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      orderStatus: transactionsTable.orderStatus,
      trackingNumber: transactionsTable.trackingNumber,
      carrier: transactionsTable.carrier,
      trackingStatus: transactionsTable.trackingStatus,
      shipmentId: shipmentsTable.trackingId,
      estimatedDelivery: shipmentsTable.estimatedDelivery,
      escrowReleased: transactionsTable.escrowReleased,
      shippedAt: transactionsTable.shippedAt,
      deliveredAt: transactionsTable.deliveredAt,
      createdAt: transactionsTable.createdAt,
      commissionRate: transactionsTable.commissionRate,
      commissionAmount: transactionsTable.commissionAmount,
      sellerEarnings: transactionsTable.sellerEarnings,
      shippingName: transactionsTable.shippingName,
      shippingCity: transactionsTable.shippingCity,
      shippingRegion: transactionsTable.shippingRegion,
      shippingZip: transactionsTable.shippingZip,
      listingCountry: transactionsTable.listingCountry,
      listingId: listingsTable.id,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
      sellerId: listingsTable.sellerId,
      buyerName: buyerAlias.name,
      // Driver contact — from the linked FM delivery row (if one exists)
      deliveryId: deliveriesTable.id,
      driverName: driverUserAlias.name,
      driverPhone: driverUserAlias.phone,
      deliveryStatus: deliveriesTable.status,
    })
    .from(transactionsTable)
    .innerJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .leftJoin(buyerAlias, eq(transactionsTable.userId, buyerAlias.id))
    .leftJoin(deliveriesTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .leftJoin(driverUserAlias, eq(driverUserAlias.id, deliveriesTable.driverUserId))
    .leftJoin(shipmentsTable, eq(shipmentsTable.orderId, transactionsTable.id))
    .where(and(
      eq(listingsTable.sellerId, req.userId!),
      eq(transactionsTable.type, "purchase"),
      eq(transactionsTable.paymentStatus, "completed"),
      // Exclude cancelled and refunded orders from the sales list
      notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
    ))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(200);
  res.json(rows);
});

// ─── Order detail ──────────────────────────────────────────────────────────────

async function loadOrderForUser(orderId: number, userId: number, includeCardCancellation = false) {
  const [tx] = await db.select().from(transactionsTable).where(eq(transactionsTable.id, orderId));
  let cardHistory = false;
  if (includeCardCancellation && tx?.paymentMethod === "stripe" && tx.orderStatus === "cancelled" &&
      ["completed", "partially_refunded", "refunded"].includes(tx.paymentStatus)) {
    const requests = await db.execute(sql`SELECT id FROM card_cancellation_requests WHERE order_id = ${orderId} AND buyer_id = ${tx.userId}`);
    cardHistory = requests.rows.length > 0;
  }
  if (
    !tx ||
    tx.type !== "purchase" ||
    (!cardHistory && (tx.paymentStatus !== "completed" ||
      ["cancelled", "return_refunded"].includes(tx.orderStatus ?? ""))) ||
    !tx.listingId
  ) return null;
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, tx.listingId));
  if (!listing) return null;
  const isSeller = listing.sellerId === userId;
  const isBuyer = tx.userId === userId;
  if (!isSeller && !isBuyer) return null;
  return { tx, listing, isSeller, isBuyer };
}

// Helper: fetch FM delivery + driver info for a transaction
async function loadFmDelivery(orderId: number) {
  const [delivery] = await db
    .select({
      id: deliveriesTable.id,
      status: deliveriesTable.status,
      trackingNumber: deliveriesTable.trackingNumber,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupCity: deliveriesTable.pickupCity,
      deliveryCity: deliveriesTable.deliveryCity,
      driverUserId: deliveriesTable.driverUserId,
      acceptedAt: deliveriesTable.acceptedAt,
      verificationCode: deliveriesTable.verificationCode,
      pickupPhotoUrl: deliveriesTable.pickupPhotoUrl,
      dropoffPhotoUrl: deliveriesTable.dropoffPhotoUrl,
    })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.transactionId as any, orderId))
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(1);

  if (!delivery) return null;

  let driverInfo: {
    name: string | null; phone: string | null; avatar: string | null;
    rating: number | null; deliveryCount: number | null;
    vehicleType: string | null; vehicleBrand: string | null; vehicleModel: string | null;
    vehicleYear: string | null; vehicleColor: string | null; licensePlateNumber: string | null;
    photoFront: string | null;
  } | null = null;

  if (delivery.driverUserId) {
    const [drv] = await db
      .select({
        name: usersTable.name,
        phone: usersTable.phone,
        avatar: usersTable.avatar,
        rating: driversTable.rating,
        deliveryCount: driversTable.deliveryCount,
        vehicleType: driversTable.vehicleType,
        vehicleBrand: driversTable.vehicleBrand,
        vehicleModel: driversTable.vehicleModel,
        vehicleYear: driversTable.vehicleYear,
        vehicleColor: driversTable.vehicleColor,
        licensePlateNumber: driversTable.licensePlateNumber,
        photoFront: driversTable.photoFront,
      })
      .from(usersTable)
      .leftJoin(driversTable, eq(driversTable.userId, usersTable.id))
      .where(eq(usersTable.id, delivery.driverUserId))
      .limit(1);
    driverInfo = drv ?? null;
  }

  return { ...delivery, driverInfo };
}

router.get("/orders/:id", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const isAdminReq = hasFinanceAdminAccess(req.user);

  // Admins can view any order; regular users only their own
  let tx: any, listing: any, isSeller: boolean, isBuyer: boolean;
  if (isAdminReq) {
    const [txRow] = await db.select().from(transactionsTable).where(eq(transactionsTable.id, orderId));
    if (!txRow || txRow.type !== "purchase" || txRow.paymentStatus !== "completed" || !txRow.listingId) {
      res.status(404).json({ error: "Order not found" }); return;
    }
    const [listingRow] = await db.select().from(listingsTable).where(eq(listingsTable.id, txRow.listingId));
    if (!listingRow) { res.status(404).json({ error: "Order not found" }); return; }
    tx = txRow; listing = listingRow;
    isSeller = listing.sellerId === req.userId;
    isBuyer = tx.userId === req.userId;
  } else {
    const ctx = await loadOrderForUser(orderId, req.userId!, true);
    if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
    tx = ctx.tx; listing = ctx.listing; isSeller = ctx.isSeller; isBuyer = ctx.isBuyer;
  }

  const [merchant] = await db
    .select({ id: usersTable.id, name: usersTable.name, phone: usersTable.phone, avatar: usersTable.avatar })
    .from(usersTable).where(eq(usersTable.id, listing.sellerId));
  const [buyer] = await db
    .select({ id: usersTable.id, name: usersTable.name })
    .from(usersTable).where(eq(usersTable.id, tx.userId));

  const listingCountry = tx.listingCountry ?? listing.country ?? null;
  // Manual delivery flow: Haiti and Dominican Republic both use driver-based delivery (no carrier tracking)
  const dominicanMode = dominicanOrderMode(listingCountry, tx.deliveryMethod);
  if(isSeller)await openSellerAlert(req.userId!,orderId).catch(()=>{});
  const isHaiti = listingCountry === "Haiti";

  // Destination + service-type confirmation policy (never GPS / IP / account country).
  // Domestic Haiti → PIN only; carrier POD photos never enabled for Haiti domestic.
  const { deliveryConfirmationPublicFields } = await import("../lib/deliveryConfirmationPolicy");
  const confirmation = deliveryConfirmationPublicFields({
    shipToCountry: listingCountry,
    listingCountry,
    deliveryMethod: tx.deliveryMethod,
    deliveryType: tx.deliveryType,
    carrier: tx.carrier,
  });

  // FM delivery: fetch linked delivery + driver info if it's an FM driver order
  const fmDelivery = await loadFmDelivery(orderId);
  const [handoffRow]=(await db.execute(sql`select claim, final_at from market_handoffs where order_id=${orderId}`)).rows as { claim: string | null; final_at: Date | null }[];
  const hasHandoff=!!handoffRow;

  let payout;
  if (isSeller && tx.sellerUserId === req.userId && !isBuyer) {
    const holds = await db.execute(sql`SELECT 1 WHERE ${financialHoldCondition(tx)}`);
    payout = orderPayoutView(tx, handoffRow?.claim ?? null, holds.rows.length > 0);
  }

  res.json({
    hasHandoff,
    orderId: tx.id,
    orderRef: `BZH-${String(tx.id).padStart(6, "0")}`,
    createdAt: tx.createdAt,
    amount: tx.amount,
    currency: tx.currency,
    paymentMethod: tx.paymentMethod,
    paymentStatus: tx.paymentStatus,
    orderStatus: tx.orderStatus,
    shippedAt: tx.shippedAt,
    deliveredAt: tx.deliveredAt,
    buyerConfirmedAt: isBuyer ? tx.buyerConfirmedAt : undefined,
    commissionRate: tx.commissionRate,
    commissionAmount: tx.commissionAmount,
    sellerEarnings: tx.sellerEarnings,
    // Tracking (non-Haiti)
    trackingNumber: tx.trackingNumber,
    carrier: tx.carrier,
    trackingStatus: tx.trackingStatus,
    trackingLastUpdated: tx.trackingLastUpdated,
    // Haiti delivery info
    deliveryDescription: tx.deliveryDescription,
    driverName: tx.driverName,
    driverPhone: tx.driverPhone,
    deliveryNote: tx.deliveryNote,
    // FM delivery with driver info (verificationCode only for buyer)
    fmDelivery: fmDelivery ? {
      ...fmDelivery,
      verificationCode: isBuyer ? fmDelivery.verificationCode : undefined,
    } : null,
    // Escrow
    escrowReleased: tx.escrowReleased,
    escrowReleasedAt: tx.escrowReleasedAt,
    autoReleaseAt: ["delivered", "completed"].includes(tx.orderStatus) ? tx.autoReleaseAt : null,
    // Seller only: status of the money, never a bank-deposit promise
    payout,
    // Delivery type & buyer-proposed fee
    fulfillmentChoice: tx.fulfillmentChoice,
    deliveryType: tx.deliveryType ?? "delivery",
    buyerProposedDeliveryFee: tx.buyerProposedDeliveryFee ?? null,
    // Meta
    listingCountry,
    deliveryMethod: tx.deliveryMethod,
    isHaiti,
    // Explicit confirmation policy (destination + service). Prefer these over isHaiti for POD.
    destinationCountry: confirmation.destinationCountry,
    confirmationMode: confirmation.confirmationMode,
    carrierPodEligible: confirmation.carrierPodEligible,
    haitiPinConfirmation: confirmation.haitiPinConfirmation,
    // Never return carrier POD media for Haiti domestic — keep array empty for clients.
    carrierPodPhotos: confirmation.carrierPodEligible ? [] : [],
    isSeller,
    isBuyer,
    isAdminView: isAdminReq,
    returnWindowOpen: isBuyer && returnWindowOpen(tx, handoffRow?.final_at != null),
    listingCity: listing.city ?? null,
    sellerDistanceKm: isSeller ? orderDistanceKm({
      listingCity: listing.city,
      listingLat: listing.latitude,
      listingLng: listing.longitude,
      buyerCity: tx.shippingCity,
    }) : undefined,
    listing: { id: listing.id, title: listing.title, images: listing.images, country: listing.country },
    merchant: {
      id: merchant?.id ?? listing.sellerId,
      name: merchant?.name ?? "Merchant",
      phone: merchant?.phone ?? null,
      avatar: merchant?.avatar ?? null,
    },
    buyer: { id: buyer?.id ?? tx.userId, name: buyer?.name ?? null },
    shipTo: {
      name: tx.shippingName, phone: tx.shippingPhone, email: tx.shippingEmail,
      city: tx.shippingCity,
      ...orderAddressFields(tx),
      country: listing.country,
    },
  });
});

router.patch("/orders/:id/shipping-address", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) {
    res.status(400).json({ error: "Invalid order id" });
    return;
  }

  const shippingName = String(req.body?.name ?? "").trim();
  const shippingPhone = String(req.body?.phone ?? "").trim();
  const shippingEmail = String(req.body?.email ?? "").trim();
  const shippingStreet = String(req.body?.street ?? "").trim();
  const shippingCity = String(req.body?.city ?? "").trim();
  const shippingRegion = String(req.body?.region ?? "").trim();
  const shippingZip = String(req.body?.zip ?? "").trim();
  if (shippingName.length < 2) { res.status(400).json({ error: "Shipping name is required" }); return; }
  if (shippingPhone.replace(/\D/g, "").length < 6) { res.status(400).json({ error: "A valid shipping phone is required" }); return; }
  if (shippingStreet.length < 3) { res.status(400).json({ error: "Shipping street address is required" }); return; }
  if (shippingCity.length < 2) { res.status(400).json({ error: "Shipping city is required" }); return; }
  if (shippingRegion.length < 2) { res.status(400).json({ error: "Shipping region/state is required" }); return; }
  if (shippingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shippingEmail)) {
    res.status(400).json({ error: "Invalid shipping email" });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(transactionsTable)
        .where(eq(transactionsTable.id, orderId)).for("update").limit(1);
      if (!order || order.type !== "purchase" || order.userId !== req.userId) return "not_found" as const;
      if (isPickupOrder(order)) return "locked" as const;
      if (order.deliveryMethod==="self_delivery" && (await tx.execute(sql`SELECT 1 FROM market_handoffs WHERE order_id=${orderId} AND stage<>'ready'`)).rows.length) return "locked" as const;
      if (
        order.shippedAt ||
        order.trackingNumber ||
        ["shipped", "in_transit", "out_for_delivery", "delivered", "completed", "cancelled", "return_refunded"].includes(order.orderStatus ?? "")
      ) return "locked" as const;

      const [delivery] = await tx.select().from(deliveriesTable)
        .where(eq(deliveriesTable.transactionId, orderId)).for("update").limit(1);
      if (
        delivery &&
        ["picked_up", "in_transit", "out_for_delivery", "delivered", "returned", "cancelled"].includes(delivery.status)
      ) return "locked" as const;

      await tx.update(transactionsTable).set({
        shippingName,
        shippingPhone,
        shippingEmail: shippingEmail || null,
        shippingStreet,
        shippingCity,
        shippingRegion,
        shippingZip: shippingZip || null,
      }).where(eq(transactionsTable.id, orderId));

      if (delivery) {
        await tx.update(deliveriesTable).set({
          deliveryCity: shippingCity,
          deliveryAddress: [shippingStreet, shippingCity, shippingRegion].filter(Boolean).join(", "),
          updatedAt: new Date(),
        }).where(eq(deliveriesTable.id, delivery.id));
      }
      return "updated" as const;
    });

    if (result === "not_found") { res.status(404).json({ error: "Order not found" }); return; }
    if (result === "locked") { res.status(409).json({ error: "Shipping address can no longer be changed after shipment starts" }); return; }
    res.json({ success: true });
  } catch (error) {
    req.log.error({ err: error, orderId }, "UPDATE SHIPPING ADDRESS ERROR");
    res.status(500).json({ error: "Failed to update shipping address" });
  }
});

// ─── Order label ───────────────────────────────────────────────────────────────

router.get("/orders/:id/label", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isSeller) { res.status(403).json({ error: "Forbidden" }); return; }
  const { tx, listing } = ctx;

  const [merchant] = await db
    .select({ id: usersTable.id, name: usersTable.name, phone: usersTable.phone })
    .from(usersTable).where(eq(usersTable.id, listing.sellerId));
  const [buyer] = await db
    .select({ id: usersTable.id, name: usersTable.name })
    .from(usersTable).where(eq(usersTable.id, tx.userId));

  const country = tx.listingCountry ?? listing.country ?? null;
  res.json({
    orderId: tx.id,
    orderRef: `BZH-${String(tx.id).padStart(6, "0")}`,
    createdAt: tx.createdAt,
    amount: tx.amount,
    currency: tx.currency,
    paymentMethod: tx.paymentMethod,
    listing: { id: listing.id, title: listing.title },
    merchant: {
      id: merchant?.id ?? listing.sellerId,
      name: merchant?.name ?? "Merchant",
      phone: merchant?.phone ?? null,
    },
    buyer: { id: buyer?.id ?? tx.userId, name: buyer?.name ?? null },
    shipFrom: {
      name: merchant?.name ?? null, phone: merchant?.phone ?? null,
      street: null, city: listing.city ?? null, region: null, zip: null, country,
    },
    delivery: orderLabelDelivery(tx, country),
    shipTo: {
      name: tx.shippingName, phone: tx.shippingPhone, email: tx.shippingEmail,
      city: tx.shippingCity,
      ...orderAddressFields(tx),
      country,
    },
  });
});

// ─── POST /orders/:id/ship ─────────────────────────────────────────────────────
//
// Seller marks order as shipped.
//
// Non-Haiti (carrier flow):
//   Body: { trackingNumber, carrier }  — both required
//   Sets auto_release_at = now + 7 days
//
// Haiti (manual confirmation flow):
//   Body: { deliveryDescription, driverPhone, driverName?, deliveryNote? }
//   driverPhone is required; sets auto_release_at = now + 3 days

router.post("/orders/:id/choose-fulfillment", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }
  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isSeller) { res.status(403).json({ error: "Only the seller can choose fulfillment" }); return; }
  const { tx } = ctx;
  if (tx.orderStatus !== "ready_to_ship" || tx.paymentStatus !== "completed") {
    res.status(409).json({ error: "Order is not ready for a fulfillment choice" }); return;
  }
  if (tx.deliveryType === "pickup" || tx.deliveryMethod === "pickup") {
    res.status(409).json({ error: "Pickup orders do not need a delivery choice" }); return;
  }
  const mode = String(req.body?.mode ?? "");
  if (mode !== "self" && mode !== "company") {
    res.status(400).json({ error: "Choose self or company" }); return;
  }
  const [handoff] = (await db.execute(sql`select stage from market_handoffs where order_id=${orderId}`)).rows as { stage: string }[];
  if (handoff && handoff.stage !== "ready") {
    res.status(409).json({ error: "Delivery already started" }); return;
  }
  if (mode === "self") {
    if (!tx.shippingStreet || !tx.shippingCity) {
      res.status(400).json({ error: "Buyer address is incomplete" }); return;
    }
    await db.update(transactionsTable).set({ deliveryMethod: "self_delivery", fulfillmentChoice: "self" }).where(eq(transactionsTable.id, orderId));
    res.json({ ok: true, deliveryMethod: "self_delivery" });
    return;
  }
  if (handoff) {
    await db.execute(sql`delete from market_handoffs where order_id=${orderId} and stage='ready'`);
  }
  const companyMethod = tx.listingCountry === "Haiti" ? (tx.deliveryMethod && tx.deliveryMethod !== "self_delivery" ? tx.deliveryMethod : "motorcycle") : (tx.deliveryMethod && tx.deliveryMethod !== "self_delivery" ? tx.deliveryMethod : "Other");
  await db.update(transactionsTable).set({ deliveryMethod: companyMethod, fulfillmentChoice: "company" }).where(eq(transactionsTable.id, orderId));
  res.json({ ok: true, deliveryMethod: companyMethod });
});

router.post("/orders/:id/ship", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isSeller) { res.status(403).json({ error: "Only the seller can update this order" }); return; }

  const { tx, listing } = ctx;
  if (tx.deliveryMethod==="self_delivery") {res.status(409).json({error:"Use the seller delivery panel.",code:"HANDOFF_REQUIRED"});return;}
  if (tx.orderStatus !== "ready_to_ship") {
    res.status(409).json({ error: "Order is not in ready_to_ship state" });
    return;
  }

  const listingCountry = tx.listingCountry ?? listing.country ?? null;
  // Manual delivery flow: Haiti and Dominican Republic both use driver-based delivery (no carrier tracking)
  const dominicanMode = dominicanOrderMode(listingCountry, tx.deliveryMethod);
  const isHaiti = listingCountry === "Haiti";

  const body = req.body as Record<string, string | undefined>;
  const now = new Date();
  if ((req.body.useFmDriver || req.body.useBus) && (listingCountry !== "Haiti" || (tx.shippingCountry && !["Haiti","HT"].includes(tx.shippingCountry)))) {
    res.status(400).json({error:"Flexa drivers operate only in Haiti."}); return;
  }
  if (dominicanMode === "company") {
    const trackingNumber = body.trackingNumber?.trim();
    if (!trackingNumber || trackingNumber.length > 200 || body.carrier !== tx.deliveryMethod) {
      res.status(400).json({ error: "Provide a tracking number and the company chosen at checkout." }); return;
    }
    const changed = await db.update(transactionsTable).set({
      trackingNumber, carrier: tx.deliveryMethod, orderStatus: "shipped",
      shippedAt: now, autoReleaseAt: null,
    }).where(and(eq(transactionsTable.id, orderId), eq(transactionsTable.orderStatus, "ready_to_ship"))).returning({ id: transactionsTable.id });
    if (!changed.length) { res.status(409).json({ error: "Order is already shipped." }); return; }
    await db.insert(notificationsTable).values({
      userId: tx.userId, actorId: listing.sellerId, type: "order_shipped", listingId: listing.id,
      referenceId: orderId,
    }).catch(() => {});
    void sendOrderPush(tx.userId, {
      title: "Kòmand ou voye!", body: `${tx.deliveryMethod}: ${trackingNumber}`,
      url: `/orders/${orderId}`, tag: `order-${orderId}`,
    });
    res.json({ ok: true, orderStatus: "shipped" }); return;
  }
  if (dominicanMode === "seller" && (req.body.useFmDriver || req.body.useBus)) {
    res.status(400).json({ error: "This order is delivered by the seller, not an FM driver or bus." }); return;
  }
  if (dominicanMode === "seller") {
    if (!body.deliveryDescription?.trim() || !body.driverPhone?.trim()) {
      res.status(400).json({ error: "Provide a delivery description and the seller's phone." }); return;
    }
    const code = String(randomInt(100000, 1000000));
    await db.transaction(async lockedDb => {
      const [lockedOrder] = await lockedDb.select().from(transactionsTable)
        .where(eq(transactionsTable.id, orderId)).for("update");
      if (!lockedOrder || lockedOrder.orderStatus !== "ready_to_ship") {
        throw Object.assign(new Error("Order is already shipped."), { status: 409 });
      }
      await lockedDb.insert(deliveriesTable).values({
        transactionId: orderId, listingId: listing.id, sellerId: listing.sellerId, buyerId: tx.userId,
        status: "on_the_way", verificationCode: code, deliveryMethod: "self_delivery",
        pickupCity: listing.city ?? null, deliveryCity: tx.shippingCity ?? null,
        deliveryAddress: [tx.shippingStreet, tx.shippingCity, tx.shippingRegion].filter(Boolean).join(", "),
        country: "Dominican Republic", currency: "USD",
        sellerNote: [body.deliveryDescription!.trim(), body.driverPhone!.trim()].filter(Boolean).join(" · "),
        feeUsd: tx.deliveryFeeUsd ?? null,
      });
      await lockedDb.update(transactionsTable).set({
        orderStatus: "shipped", shippedAt: now, autoReleaseAt: null,
        deliveryDescription: body.deliveryDescription!.trim(), driverPhone: body.driverPhone!.trim(),
        driverName: body.driverName?.trim() ?? null,
      }).where(eq(transactionsTable.id, orderId));
    });
    await db.insert(notificationsTable).values({
      userId: tx.userId, actorId: listing.sellerId, type: "order_shipped", listingId: listing.id,
      referenceId: orderId,
    }).catch(() => {});
    void sendOrderPush(tx.userId, {
      title: "Kòmand ou sou wout!", body: "Vandè a ap livre kòmand ou. Bay li kòd la sèlman lè ou resevwa pwodwi a.",
      url: `/orders/${orderId}`, tag: `order-${orderId}`,
    });
    res.json({ ok: true, orderStatus: "shipped" }); return;
  }

  let updateData: Record<string, unknown> = {
    orderStatus: "shipped",
    shippedAt: now,
    listingCountry: listingCountry ?? null,
  };

  if (isHaiti) {
    // Haiti: delivery info required
    const { deliveryDescription, driverPhone, driverName, deliveryNote, useFmDriver, fmVehicleType, useBus, busDestCity, busTrackingLink } = body as any;
    if (!deliveryDescription?.trim()) {
      res.status(400).json({ error: "Delivery description is required" }); return;
    }
    // One transaction prevents a shipped order without its delivery record.
    async function recordShipment(values:typeof deliveriesTable.$inferInsert) {
      return db.transaction(async q=>{
        const [claim]=await q.update(transactionsTable).set({orderStatus:"shipped",shippedAt:now})
          .where(and(eq(transactionsTable.id,orderId),eq(transactionsTable.orderStatus,"ready_to_ship"),
            eq(transactionsTable.paymentStatus,"completed"),notInArray(transactionsTable.settlementStatus,["refund_requested","refund_processing","refunded"])))
          .returning({id:transactionsTable.id});
        if(!claim)return null;
        const [delivery]=await q.insert(deliveriesTable).values(values).returning({id:deliveriesTable.id});
        if(!delivery)throw Error("Missing delivery");
        return delivery;
      });
    }
    if (useBus) {
      // ── Bus / External transport: code-based confirmation, same security as personal driver ──
      if (!driverPhone?.trim()) {
        res.status(400).json({ error: "Transporter phone number is required" }); return;
      }
      const busCode = String(crypto.randomInt(100000, 1000000));
      const deliveryAddr = [tx.shippingStreet, tx.shippingCity, tx.shippingRegion].filter(Boolean).join(", ") || "Adres pa disponib";
      const busFeeUsd = typeof tx.deliveryFeeUsd === "number" && tx.deliveryFeeUsd > 0 ? tx.deliveryFeeUsd : null;
      const busCountry = listingCountry ?? "Haiti";

      const busDelivery = await recordShipment({
        transactionId: orderId,
        listingId: listing.id,
        sellerId: listing.sellerId,
        buyerId: tx.userId,
        status: "on_the_way",
        verificationCode: busCode,
        deliveryMethod: "bus",
        pickupCity: listing.city ?? null,
        deliveryCity: tx.shippingCity ?? null,
        deliveryAddress: deliveryAddr,
        country: busCountry,
        currency: "USD",
        sellerNote: deliveryDescription.trim(),
        feeUsd: busFeeUsd,
        driverPhone: driverPhone.trim(),
      } as any);
      if(!busDelivery){res.status(409).json({error:"Order no longer available"});return;}

      const cityLine = busDestCity?.trim() ? ` → ${busDestCity.trim()}` : "";
      const notifNote = busTrackingLink?.trim()
        ? ` Lyen suivi: ${busTrackingLink.trim()}`
        : "";
      await db.insert(notificationsTable).values({
        userId: tx.userId,
        actorId: req.userId!,
        type: "driver_assigned",
        isRead: false,
        referenceId: busDelivery?.id ?? tx.id,
        message: `📦 Kòmand ou nan wout pa bis/transpò${cityLine}. Transpòtè: ${driverName?.trim() || "—"} (${driverPhone.trim()}).${notifNote} Kòd sekrè ou: ${busCode}. Bay machann nan kòd la PA MESAJ sèlman lè ou resevwa atik la — sa ap libere lajan li imedyatman.`,
      } as any).catch(() => {});

      if (busDelivery?.id && isDomesticHaitiPinDelivery({
        shipToCountry: tx.shippingCountry || busCountry,
        listingCountry: busCountry,
        deliveryMethod: "bus",
        deliveryType: "delivery",
      })) {
        await notifyBuyerHaitiDeliveryPin({
          buyerId: tx.userId,
          code: busCode,
          deliveryId: busDelivery.id,
          orderRef: `#FM-${String(orderId).padStart(6, "0")}`,
          deliveryCity: tx.shippingCity ?? null,
          listingTitle: listing.title ?? null,
          trackingUrl: `https://flexamarket.com/orders/${orderId}`,
          policy: {
            shipToCountry: tx.shippingCountry || busCountry,
            listingCountry: busCountry,
            deliveryMethod: "bus",
            deliveryType: "delivery",
          },
        }).catch(() => {});
      }

      const noteToStore = [deliveryNote?.trim(), busTrackingLink?.trim()].filter(Boolean).join(" | ") || null;
      updateData = {
        ...updateData,
        deliveryDescription: deliveryDescription.trim(),
        driverPhone: driverPhone.trim(),
        driverName: driverName?.trim() ?? null,
        deliveryNote: noteToStore,
        autoReleaseAt: null,
      };
    } else if (useFmDriver) {
      // ── FM Driver Pool: broadcast to available FM drivers ──────────────────
      const vehicleMethod = fmVehicleType === "car" ? "car" : "motorcycle";
      const sellerUser = await db.select({ location: usersTable.location }).from(usersTable).where(eq(usersTable.id, listing.sellerId)).then(r => r[0]).catch(() => null);
      // listing.city = the city where the item is listed (registered address).
      // sellerUser.location may reflect the seller's phone GPS (e.g. abroad) — use it only as fallback.
      const pickupCity = listing.city ?? sellerUser?.location ?? null;
      const deliveryCity = tx.shippingCity ?? null;
      const deliveryAddr = [tx.shippingStreet, tx.shippingCity, tx.shippingRegion].filter(Boolean).join(", ") || null;

      const fmFeeUsd = typeof tx.deliveryFeeUsd === "number" && tx.deliveryFeeUsd > 0 ? tx.deliveryFeeUsd : null;
      const fmDriverEarnings = fmFeeUsd != null ? Math.round(fmFeeUsd * 0.85 * 100) / 100 : null;
      const fmDelivery = await recordShipment({
        transactionId: orderId,
        listingId: listing.id,
        sellerId: listing.sellerId,
        buyerId: tx.userId,
        deliveryMethod: vehicleMethod,
        pickupCity: pickupCity,
        pickupAddress: null,
        deliveryCity: deliveryCity,
        deliveryAddress: deliveryAddr ?? deliveryCity ?? "Adres pa disponib",
        country: listingCountry ?? "Haiti",
        status: "waiting",
        sellerNote: deliveryDescription.trim(),
        currency: "USD",
        feeUsd: fmFeeUsd,
        driverEarnings: fmDriverEarnings,
      } as any);
      if(!fmDelivery){res.status(409).json({error:"Order no longer available"});return;}

      updateData = {
        ...updateData,
        deliveryDescription: deliveryDescription.trim(),
        driverPhone: null,
        driverName: "fm_driver",
        deliveryNote: deliveryNote?.trim() ?? null,
        autoReleaseAt: null,
      };
    } else {
      // ── Personal driver: seller provides driver contact ────────────────────
      if (!driverPhone?.trim()) {
        res.status(400).json({ error: "Driver phone number is required" }); return;
      }

      // Generate a verification code and create a delivery record so the buyer can see their code
      const personalCode = String(crypto.randomInt(100000, 1000000));
      const deliveryAddr = [tx.shippingStreet, tx.shippingCity, tx.shippingRegion].filter(Boolean).join(", ") || "Adres pa disponib";
      const personalFeeUsd = typeof tx.deliveryFeeUsd === "number" && tx.deliveryFeeUsd > 0 ? tx.deliveryFeeUsd : null;
      const personalDriverEarnings = personalFeeUsd != null ? Math.round(personalFeeUsd * 0.85 * 100) / 100 : null;
      const personalCountry = listingCountry ?? "Haiti";
      const personalDelivery = await recordShipment({
        deliveryMethod:"personal_driver",
        transactionId: orderId,
        listingId: listing.id,
        sellerId: listing.sellerId,
        buyerId: tx.userId,
        status: "on_the_way",
        verificationCode: personalCode,
        pickupCity: listing.city ?? null,
        deliveryCity: tx.shippingCity ?? null,
        deliveryAddress: deliveryAddr,
        country: personalCountry,
        currency: "USD",
        sellerNote: deliveryDescription.trim(),
        feeUsd: personalFeeUsd,
        driverEarnings: personalDriverEarnings,
      });
      if(!personalDelivery){res.status(409).json({error:"Order no longer available"});return;}

      // Notify buyer with the secret code
      await db.insert(notificationsTable).values({
        userId: tx.userId,
        actorId: req.userId!,
        type: "driver_assigned",
        isRead: false,
        referenceId: personalDelivery?.id ?? tx.id,
        message: `Chofè ou a ap vini. Kòd sekrè ou: ${personalCode}. Ba li chofè a SÈLMAN lè li rive ba ou kòmand lan. Pa pataje li ak pèsonn.`,
      } as any).catch(() => {});

      if (personalDelivery?.id && isDomesticHaitiPinDelivery({
        shipToCountry: tx.shippingCountry || personalCountry,
        listingCountry: personalCountry,
        deliveryMethod: null,
        deliveryType: "delivery",
      })) {
        await notifyBuyerHaitiDeliveryPin({
          buyerId: tx.userId,
          code: personalCode,
          deliveryId: personalDelivery.id,
          orderRef: `#FM-${String(orderId).padStart(6, "0")}`,
          deliveryCity: tx.shippingCity ?? null,
          listingTitle: listing.title ?? null,
          trackingUrl: `https://flexamarket.com/orders/${orderId}`,
          policy: {
            shipToCountry: tx.shippingCountry || personalCountry,
            listingCountry: personalCountry,
            deliveryMethod: null,
            deliveryType: "delivery",
          },
        }).catch(() => {});
      }

      updateData = {
        ...updateData,
        deliveryDescription: deliveryDescription.trim(),
        driverPhone: driverPhone.trim(),
        driverName: driverName?.trim() ?? null,
        deliveryNote: deliveryNote?.trim() ?? null,
        autoReleaseAt: null,
      };
    }
  } else {
    // Non-Haiti: tracking number + carrier required
    const { trackingNumber, carrier } = body;
    if (!trackingNumber?.trim()) {
      res.status(400).json({ error: "Tracking number is required" }); return;
    }
    if (!carrier?.trim()) {
      res.status(400).json({ error: "Carrier is required" }); return;
    }
    // Carrier shipments must be registered with the server-side provider
    // adapter before this order is marked shipped. Local Haiti/DR delivery
    // intentionally remains on the FM driver path above.
    try {
      const { registerShipmentForOrder } = await import("../lib/shipmentTracking");
      await registerShipmentForOrder(orderId, req.userId!, carrier, trackingNumber);
      updateData = {
        // Registration atomically persisted the carrier fields and shipped
        // state. Do not replay the stale pre-provider orderStatus here.
        listingCountry: listingCountry ?? null,
      };
    } catch (error: any) {
      const status = Number(error?.statusCode) || (error?.code === "AFTERSHIP_NOT_CONFIGURED" ? 503 : 502);
      res.status(status).json({
        error: String(error?.message ?? "Unable to register shipment"),
        code: error?.code ?? "SHIPMENT_REGISTRATION_FAILED",
      });
      return;
    }
    updateData = {
      ...updateData,
      autoReleaseAt: null,
    };
  }

  await db
    .update(transactionsTable)
    .set(updateData as any)
    .where(eq(transactionsTable.id, orderId));

  // Notify buyer
  await db.insert(notificationsTable).values({
    userId: tx.userId,
    actorId: listing.sellerId,
    type: "order_shipped",
    listingId: listing.id,
    referenceId: orderId,
  }).catch(() => {});

  void sendOrderPush(tx.userId, {
    title: "Kòmand ou voye!",
    body: isHaiti
      ? `"${listing.title}" ap vini jwenn ou. Chèk detay livrezon an.`
      : `"${listing.title}" voye avèk ${body.carrier}. Nimewo: ${body.trackingNumber}`,
    url: `/orders/${orderId}`,
    tag: `order-${orderId}`,
  });

  res.json({ ok: true, orderStatus: "shipped" });
});

// ─── POST /orders/:id/seller-confirm-bus-code ──────────────────────────────────
//
// Seller enters the 6-digit code the buyer sent via message → immediate escrow release.
// Mirrors the FM-driver verify-code flow but actor is the seller, not a driver.

router.post("/orders/:id/seller-confirm-bus-code", requireAuth, sellerDeliveryCodeLimit, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isSeller) { res.status(403).json({ error: "Only the seller can confirm bus delivery" }); return; }

  const { code } = req.body;
  if (!String(code ?? "").trim()) { res.status(400).json({ error: "Code is required" }); return; }

  const { tx, listing } = ctx;

  const [delivery] = await db
    .select()
    .from(deliveriesTable)
    .where(eq(deliveriesTable.transactionId as any, orderId))
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(1);

  if (!delivery) { res.status(404).json({ error: "Delivery record not found" }); return; }
  if (delivery.deliveryMethod !== "bus" &&
      !(delivery.deliveryMethod === "self_delivery" && dominicanOrderMode(ctx.tx.listingCountry ?? ctx.listing.country, ctx.tx.deliveryMethod) === "seller")) {
    res.status(400).json({ error: "Not a seller-code delivery" }); return;
  }

  if (delivery.status === "delivered" || delivery.codeVerifiedAt !== null || tx.escrowReleased) {
    res.status(409).json({ error: "Delivery already confirmed", alreadyProcessed: true }); return;
  }

  if (String(delivery.verificationCode) !== String(code).trim()) {
    res.status(400).json({ error: "Kòd la pa kòrèk — verifye kòd achtè a te voye ba ou a" }); return;
  }

  const now = new Date();

  await db
    .update(deliveriesTable)
    .set({
      codeVerifiedAt: now,
      status: "delivered",
      deliveredAt: now,
      paymentHeldUntil: null,
      sellerPaymentReleased: false,
      sellerPaymentReleasedAt: null,
      updatedAt: now,
    })
    .where(eq(deliveriesTable.id, delivery.id));

  await releaseEscrow(orderId, "buyer").catch((err: unknown) => {
    req.log.error({ err, deliveryId: delivery.id, orderId }, "Bus escrow release failed");
  });

  await db.insert(notificationsTable).values({
    userId: tx.userId,
    type: "delivery_confirmed",
    isRead: false,
    message: `✅ Machann nan konfime li te resevwa kòmand ou a pou "${listing.title}". Livrezon konplè!`,
  } as any).catch(() => {});

  res.json({ ok: true });
});

// ─── POST /orders/:id/confirm-delivery ─────────────────────────────────────────
//
// Buyer confirms receipt → releases escrow immediately.

router.post("/orders/:id/confirm-delivery", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isBuyer) { res.status(403).json({ error: "Only the buyer can confirm delivery" }); return; }

  const { tx, listing } = ctx;

  if (tx.escrowReleased) {
    res.status(409).json({ error: "Funds already released" });
    return;
  }

  if(tx.deliveryMethod==="self_delivery" || (await db.execute(sql`select 1 from market_handoffs where order_id=${orderId}`)).rows.length){res.status(409).json({error:"Open the delivery review."});return;}
  // FM-pool deliveries (Flexa driver: motorcycle/car) release escrow ONLY through
  // the driver's on-delivery secret-code verification — never via a buyer self-
  // confirm. Block this path for any such order whose delivery is not yet
  // 'delivered'. Personal-driver / bus / carrier flows keep their own paths.
  const [fmDelivery] = await db
    .select({ status: deliveriesTable.status, method: deliveriesTable.deliveryMethod })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.transactionId, orderId))
    .limit(1);

  if (
    fmDelivery &&
    (fmDelivery.method === "motorcycle" || fmDelivery.method === "car") &&
    fmDelivery.status !== "delivered"
  ) {
    res.status(409).json({
      error: "Kòmand sa ap livre pa yon chofè Flexa. Lajan an ap lage otomatikman lè chofè a livre l epi antre kòd sekrè ou. Ou pa bezwen konfime manyèlman.",
      fmDriverDelivery: true,
      deliveryStatus: fmDelivery.status,
    });
    return;
  }

  const listingCountry = tx.listingCountry ?? listing.country ?? null;
  const dominicanMode = dominicanOrderMode(listingCountry, tx.deliveryMethod);
  if (dominicanMode === "seller" && fmDelivery?.status !== "delivered") {
    res.status(409).json({ error: "Give the seller your delivery code only after receiving the order." }); return;
  }
  const isManualDelivery = listingCountry === "Haiti" || (listingCountry === "Dominican Republic" && dominicanMode !== "company");

  // For manual-delivery countries (Haiti/DR): buyer can confirm from any active status.
  // For carrier-tracking countries: order must be shipped first.
  const allowedStatuses = isManualDelivery
    ? ["pending", "ready_to_ship", "shipped", "delivered"]
    : ["shipped", "delivered"];

  if (!allowedStatuses.includes(tx.orderStatus)) {
    res.status(409).json({ error: "Order cannot be confirmed at this stage" });
    return;
  }

  // Mark buyer confirmed + complete
  await db
    .update(transactionsTable)
    .set({
      buyerConfirmedAt: new Date(),
      deliveredAt: tx.deliveredAt ?? new Date(),
      shippedAt: tx.shippedAt ?? new Date(),
      orderStatus: "delivered",
    })
    .where(eq(transactionsTable.id, orderId));

  // Release escrow immediately
  await releaseEscrow(orderId, "buyer");

  res.json({ ok: true, orderStatus: "delivered" });
});

// ─── POST /orders/:id/pickup-update ────────────────────────────────────────────
//
// Buyer updates pickup status for store-pickup orders.
//   en_route  → buyer left home, on the way to the seller
//   arrived   → buyer arrived at seller's location
//   collected → buyer picked up the item; escrow released to seller immediately

router.post("/orders/:id/pickup-update", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const VALID = ["en_route", "arrived", "collected"] as const;
  type PickupStatus = typeof VALID[number];
  const status = String(req.body?.status ?? "") as PickupStatus;
  if (!VALID.includes(status)) {
    res.status(400).json({ error: `status must be one of: ${VALID.join(", ")}` });
    return;
  }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isBuyer) { res.status(403).json({ error: "Only the buyer can update pickup status" }); return; }

  const { tx } = ctx;

  if (tx.escrowReleased) {
    res.status(409).json({ error: "Order already completed" });
    return;
  }

  if ((tx.deliveryType !== "pickup" && tx.deliveryMethod !== "pickup") ||
      tx.deliveryMethod === "self_delivery" || tx.paymentStatus !== "completed") {
    res.status(409).json({ error: "A paid pickup order is required" }); return;
  }

  // Validate allowed state transitions
  const allowedFrom: Record<PickupStatus, string[]> = {
    en_route:  ["ready_to_ship", "pending"],
    arrived:   ["en_route"],
    collected: ["arrived"],
  };

  if (!allowedFrom[status].includes(tx.orderStatus)) {
    res.status(409).json({ error: `Cannot transition to '${status}' from '${tx.orderStatus}'` });
    return;
  }

  if (status === "collected") {
    // Keep retries possible if the provider is temporarily unavailable.
    const now = new Date();
    const [collected] = await db.update(transactionsTable).set({
      orderStatus: "delivered", deliveredAt: now, buyerConfirmedAt: now,
      shippedAt: tx.shippedAt ?? now, autoReleaseAt: null,
    }).where(and(eq(transactionsTable.id, orderId), eq(transactionsTable.orderStatus, "arrived"),
      payoutEligibilityPredicate())).returning({ id: transactionsTable.id });
    if (!collected) { res.status(409).json({ error: "Order is no longer available" }); return; }
    await releaseEscrow(orderId, "buyer");
    const [current] = await db.select({ orderStatus: transactionsTable.orderStatus })
      .from(transactionsTable).where(eq(transactionsTable.id, orderId));
    res.json({ ok: true, orderStatus: current?.orderStatus ?? "delivered" });
  } else {
    const [updated] = await db.update(transactionsTable).set({ orderStatus: status })
      .where(and(eq(transactionsTable.id, orderId), eq(transactionsTable.orderStatus, tx.orderStatus),
        payoutEligibilityPredicate())).returning({ id: transactionsTable.id });
    if (!updated) { res.status(409).json({ error: "Order is no longer available" }); return; }

    // Notify seller of buyer's pickup progress
    await db.insert(notificationsTable).values({
      userId: tx.sellerUserId!,
      actorId: tx.userId,
      type: "order_delivered",
      listingId: tx.listingId ?? undefined,
      referenceId: tx.id,
    }).catch(() => {});

    res.json({ ok: true, orderStatus: status });
  }
});

// ─── POST /orders/:id/simulate-tracking  ──────────────────────────────────────
//
// DEV / TEST endpoint: manually advance tracking status.
// Accepted statuses: in_transit | out_for_delivery | delivered
// When status = "delivered", escrow is auto-released.

router.post("/orders/:id/simulate-tracking", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const VALID = ["in_transit", "out_for_delivery", "delivered"] as const;
  type ValidStatus = typeof VALID[number];
  const status = String(req.body?.status ?? "") as ValidStatus;
  if (!VALID.includes(status)) {
    res.status(400).json({ error: `status must be one of: ${VALID.join(", ")}` });
    return;
  }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }

  const { tx } = ctx;
  if (tx.orderStatus !== "shipped" && tx.orderStatus !== "delivered") {
    res.status(409).json({ error: "Order must be in shipped state to simulate tracking" });
    return;
  }

  const now = new Date();
  await db.update(transactionsTable).set({
    trackingStatus: status,
    trackingLastUpdated: now,
    ...(status === "delivered" ? { deliveredAt: now, orderStatus: "delivered" } : {}),
  }).where(eq(transactionsTable.id, orderId));

  if (status === "delivered" && !tx.escrowReleased) {
    await releaseEscrow(orderId, "carrier");
  }

  res.json({ ok: true, trackingStatus: status, orderStatus: status === "delivered" ? "delivered" : tx.orderStatus });
});

// ─── Legacy: seller marks delivered (admin/override only) ─────────────────────

router.post("/orders/:id/deliver", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const orderId = parseInt(rawId, 10);
  if (!orderId || Number.isNaN(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const ctx = await loadOrderForUser(orderId, req.userId!);
  if (!ctx) { res.status(404).json({ error: "Order not found" }); return; }
  if (!ctx.isSeller) { res.status(403).json({ error: "Only the seller can update this order" }); return; }

  const { tx } = ctx;
  if(tx.deliveryMethod==="self_delivery"){res.status(409).json({error:"Delivery proof required."});return;}
  if (!["shipped", "ready_to_ship"].includes(tx.orderStatus)) {
    res.status(409).json({ error: "Order cannot be marked delivered from its current state" });
    return;
  }

  await db.update(transactionsTable).set({
    orderStatus: "delivered",
    deliveredAt: new Date(),
  }).where(eq(transactionsTable.id, orderId));

  await db.insert(notificationsTable).values({
    userId: tx.userId,
    actorId: ctx.listing.sellerId,
    type: "order_delivered",
    listingId: ctx.listing.id,
    referenceId: orderId,
  }).catch(() => {});

  void sendOrderPush(tx.userId, {
    title: "Kòmand ou rive!",
    body: `"${ctx.listing.title}" make kòm rive.`,
    url: `/orders/${orderId}`,
    tag: `order-${orderId}`,
  });

  res.json({ ok: true, orderStatus: "delivered" });
});

// ─── Commission admin endpoints ────────────────────────────────────────────────

router.get("/admin/commission/settings", requireSuperAdmin, async (req, res): Promise<void> => {
  const rate = await getDefaultCommissionRate();
  res.json({ rate, minRate: MIN_RATE, maxRate: MAX_RATE });
});

router.put("/admin/commission/settings", requireSuperAdmin, async (req, res): Promise<void> => {
  const rate = parseFloat(String(req.body?.rate ?? ""));
  if (!Number.isFinite(rate)) { res.status(400).json({ error: "Invalid rate" }); return; }
  if (rate < MIN_RATE || rate > MAX_RATE) {
    res.status(400).json({ error: `Rate must be between ${(MIN_RATE * 100).toFixed(0)}% and ${(MAX_RATE * 100).toFixed(0)}%` });
    return;
  }
  await setDefaultCommissionRate(rate);
  res.json({ rate });
});

router.get("/admin/commission/method-rates", requireSuperAdmin, async (req, res): Promise<void> => {
  const [moncashRate, stripeRate] = await Promise.all([getMoncashRate(), getStripeRate()]);
  res.json({ moncash: moncashRate, stripe: stripeRate, minRate: MIN_RATE, maxRate: MAX_RATE, defaults: { moncash: DEFAULT_RATE_MONCASH, stripe: DEFAULT_RATE_STRIPE } });
});

router.put("/admin/commission/method-rates", requireSuperAdmin, async (req, res): Promise<void> => {

  const moncashRaw = req.body?.moncash;
  const stripeRaw = req.body?.stripe;
  const updates: Array<{ name: string; value: number; setter: (r: number) => Promise<void> }> = [];

  for (const [name, raw, setter] of [
    ["moncash", moncashRaw, setMoncashRate] as const,
    ["stripe", stripeRaw, setStripeRate] as const,
  ]) {
    if (raw === undefined || raw === null) continue;
    const n = parseFloat(String(raw));
    if (!Number.isFinite(n)) { res.status(400).json({ error: `Invalid ${name} rate` }); return; }
    if (n < MIN_RATE || n > MAX_RATE) {
      res.status(400).json({ error: `${name} rate must be between ${(MIN_RATE * 100).toFixed(0)}% and ${(MAX_RATE * 100).toFixed(0)}%` });
      return;
    }
    updates.push({ name, value: n, setter });
  }

  if (updates.length === 0) { res.status(400).json({ error: "Provide at least one of moncash, stripe" }); return; }
  for (const u of updates) await u.setter(u.value);
  const [moncashRate, stripeRate] = await Promise.all([getMoncashRate(), getStripeRate()]);
  res.json({ moncash: moncashRate, stripe: stripeRate });
});

router.get("/admin/commission/summary", requireSuperAdmin, async (req, res): Promise<void> => {

  const [totals] = await db.select({
    orderCount: sql<number>`count(*)::int`,
    gmv: sql<number>`coalesce(sum(${transactionsTable.amount}),0)::float`,
    platformEarnings: sql<number>`coalesce(sum(${transactionsTable.commissionAmount}),0)::float`,
    sellerEarnings: sql<number>`coalesce(sum(${transactionsTable.sellerEarnings}),0)::float`,
  })
    .from(transactionsTable)
    .where(and(eq(transactionsTable.type, "purchase"), eq(transactionsTable.paymentStatus, "completed")));

  const perSeller = await db.select({
    sellerId: listingsTable.sellerId,
    sellerName: usersTable.name,
    orderCount: sql<number>`count(*)::int`,
    gmv: sql<number>`coalesce(sum(${transactionsTable.amount}),0)::float`,
    platformEarnings: sql<number>`coalesce(sum(${transactionsTable.commissionAmount}),0)::float`,
    sellerEarnings: sql<number>`coalesce(sum(${transactionsTable.sellerEarnings}),0)::float`,
  })
    .from(transactionsTable)
    .innerJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .where(and(eq(transactionsTable.type, "purchase"), eq(transactionsTable.paymentStatus, "completed")))
    .groupBy(listingsTable.sellerId, usersTable.name)
    .orderBy(sql`coalesce(sum(${transactionsTable.amount}),0) desc`)
    .limit(50);

  res.json({ totals, perSeller });
});

// ─── Public: exchange rate ──────────────────────────────────────────────────

router.get("/exchange-rate", async (_req, res): Promise<void> => {
  const all = await getAllRates();
  res.json({
    rate:        all.htg.rate,
    spread:      all.htg.spread,
    displayRate: all.htg.displayRate,
    cashoutRate: all.htg.cashoutRate,
    dopRate:     all.dop.rate,
    htg:         all.htg,
    dop:         all.dop,
  });
});

// ─── Admin: exchange rate ───────────────────────────────────────────────────

router.put("/admin/exchange-rate", requireAdmin, async (req, res): Promise<void> => {
  const rateRaw   = req.body?.rate;
  const spreadRaw = req.body?.spread;
  const dopRaw    = req.body?.dopRate;
  const cashoutRaw = req.body?.cashoutRate;
  // Validate the full payload before persisting anything, so a bad field
  // can't leave a partially-updated rate configuration.
  let r: number | null = null, s: number | null = null, d: number | null = null, c: number | null = null;
  if (rateRaw !== undefined && rateRaw !== null) {
    r = parseFloat(String(rateRaw));
    if (!Number.isFinite(r) || r <= 0) { res.status(400).json({ error: "Invalid HTG rate" }); return; }
  }
  if (spreadRaw !== undefined && spreadRaw !== null) {
    s = parseFloat(String(spreadRaw));
    if (!Number.isFinite(s) || s < 0) { res.status(400).json({ error: "Invalid spread" }); return; }
  }
  if (dopRaw !== undefined && dopRaw !== null) {
    d = parseFloat(String(dopRaw));
    if (!Number.isFinite(d) || d <= 0) { res.status(400).json({ error: "Invalid DOP rate" }); return; }
  }
  if (cashoutRaw !== undefined && cashoutRaw !== null) {
    c = parseFloat(String(cashoutRaw));
    if (!Number.isFinite(c) || c <= 0) { res.status(400).json({ error: "Invalid cashout HTG rate" }); return; }
  }
  const before = await getAllRates();
  if (r !== null) await setExchangeRate(r);
  if (s !== null) await setSpread(s);
  if (d !== null) await setDopRate(d);
  if (c !== null) await setCashoutHtgRate(c);
  const all = await getAllRates();
  const changes: string[] = [];
  if (all.htg.displayRate !== before.htg.displayRate) changes.push(`Recharge HTG : ${before.htg.displayRate} → ${all.htg.displayRate}`);
  if (all.htg.cashoutRate !== before.htg.cashoutRate) changes.push(`Retrait HTG : ${before.htg.cashoutRate} → ${all.htg.cashoutRate}`);
  if (all.dop.rate !== before.dop.rate) changes.push(`DOP: ${before.dop.rate} → ${all.dop.rate}`);

  if (changes.length > 0) {
    const actorId = req.userId!;
    const actorName = req.user?.name ?? "Admin";
    const message = `${actorName} a modifié les taux — ${changes.join(" · ")}`;
    try {
      const admins = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(and(
          eq(usersTable.isBanned, false),
          or(
            eq(usersTable.isAdmin, true),
            eq(usersTable.isSuperAdmin, true),
            inArray(usersTable.role, ["admin", "superadmin"]),
          ),
        ));

      const recipientIds = Array.from(new Set([actorId, ...admins.map(admin => admin.id)]));

      if (recipientIds.length > 0) {
        await db.insert(notificationsTable).values(recipientIds.map(userId => ({
          userId,
          actorId,
          type: "exchange_rate_changed",
          message,
          isRead: false,
        })));

        await Promise.all(recipientIds.map(async userId => {
          await Promise.all([
            sendExpoPushToUser(userId, {
              title: "Taux modifiés",
              body: message,
              data: { type: "exchange_rate_changed", url: "/admin" },
              sound: "default",
              priority: "high",
            }),
            sendPushToUser(userId, {
              title: "Taux modifiés",
              body: message,
              url: "/admin",
              tag: "exchange-rate-changed",
            }),
          ]);
        }));
      }
    } catch (error) {
      logger.warn({ error, actorId, changes }, "Failed to notify admins about exchange-rate change");
    }
  }
  res.json({
    rate:        all.htg.rate,
    spread:      all.htg.spread,
    displayRate: all.htg.displayRate,
    cashoutRate: all.htg.cashoutRate,
    dopRate:     all.dop.rate,
    htg:         all.htg,
    dop:         all.dop,
  });
});

router.get("/admin/exchange-rate", requireAdmin, async (_req, res): Promise<void> => {
  const all = await getAllRates();
  res.json({
    rate:        all.htg.rate,
    spread:      all.htg.spread,
    displayRate: all.htg.displayRate,
    cashoutRate: all.htg.cashoutRate,
    dopRate:     all.dop.rate,
    htg:         all.htg,
    dop:         all.dop,
  });
});

// ─── Admin: buyer fee rate ──────────────────────────────────────────────────

router.get("/admin/commission/buyer-fee", requireSuperAdmin, async (_req, res): Promise<void> => {
  const rate = await getBuyerFeeRate();
  res.json({ buyerFeeRate: rate, buyerFeePercent: rate * 100, default: DEFAULT_BUYER_FEE_STRIPE });
});

router.put("/admin/commission/buyer-fee", requireSuperAdmin, async (req, res): Promise<void> => {
  const raw = req.body?.rate;
  if (raw === undefined || raw === null) { res.status(400).json({ error: "rate required" }); return; }
  const rate = parseFloat(String(raw));
  if (!Number.isFinite(rate) || rate < 0 || rate > 0.15) {
    res.status(400).json({ error: "Buyer fee rate must be between 0% and 15%" });
    return;
  }
  await setBuyerFeeRate(rate);
  res.json({ buyerFeeRate: rate, buyerFeePercent: rate * 100 });
});

// ─── Admin: platform revenue analytics ────────────────────────────────────────

router.get("/admin/platform-revenue", requireSuperAdmin, async (req, res): Promise<void> => {
  const period = String(req.query.period ?? "all");
  let since: Date | null = null;
  const now = new Date();
  if (period === "today") {
    since = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (["7d", "30d", "year"].includes(period)) {
    const days = period === "year" ? 365 : period === "30d" ? 30 : 7;
    since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days + 1));
  } else if (period === "week") {
    since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (period === "month") {
    since = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const walletSince = since
    ? sql`${walletTransactionsTable.createdAt} >= ${since}`
    : sql`1=1`;
  const txSince = since
    ? sql`${transactionsTable.createdAt} >= ${since}`
    : sql`1=1`;

  const delivSince = since ? sql`AND created_at >= ${since}` : sql`AND 1=1`;

  const [
    rechargeFeesRow,
    merchantRow,
    boostRow,
    subscriptionRow,
    transferFeeRow,
    walletFeeRow,
    p2pTransferFeeRow,
    deliveryPlatformRow,
    musicPlatformRow,
  ] = await Promise.all([
    // Recharge fee revenue (type='recharge_fee')
    db.select({
      total: sql<number>`coalesce(sum(abs(${walletTransactionsTable.amountUsd})),0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(walletTransactionsTable)
      .where(and(eq(walletTransactionsTable.type, "recharge_fee"), eq(walletTransactionsTable.status, "completed"), walletSince))
      .then(r => r[0]),

    // Merchant commission revenue
    db.select({
      total: sql<number>`coalesce(sum(${transactionsTable.commissionAmount}),0)::float`,
      gmv:   sql<number>`coalesce(sum(${transactionsTable.amount}),0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(transactionsTable)
      .where(and(eq(transactionsTable.type, "purchase"), eq(transactionsTable.paymentStatus, "completed"), txSince))
      .then(r => r[0]),

    // Boost revenue — 100% of every boost payment goes to platform
    db.select({
      total: sql<number>`coalesce(sum(abs(${walletTransactionsTable.amountUsd})),0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(walletTransactionsTable)
      .where(and(
        sql`${walletTransactionsTable.type} IN ('boost_debit','promo_boost_debit')`,
        eq(walletTransactionsTable.status, "completed"),
        walletSince,
      ))
      .then(r => r[0]),

    // Vendor subscription revenue (wallet-pay, manual renewal, auto-renewal, Stripe webhook)
    db.select({
      total: sql<number>`coalesce(sum(abs(${walletTransactionsTable.amountUsd})),0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(walletTransactionsTable)
      .where(and(
        sql`${walletTransactionsTable.type} IN ('vendor_subscription','promo_subscription_debit')`,
        eq(walletTransactionsTable.status, "completed"),
        walletSince,
      ))
      .then(r => r[0]),

    // P2P transfer daily access fees ($3/day per sender)
    db.execute(
      since
        ? sql`SELECT coalesce(sum(fee_usd),0)::float AS total, count(*)::int AS count FROM transfer_daily_fees WHERE paid = true AND paid_at >= ${since}`
        : sql`SELECT coalesce(sum(fee_usd),0)::float AS total, count(*)::int AS count FROM transfer_daily_fees WHERE paid = true`,
    ).then(r => ({ total: Number((r.rows[0] as any)?.total ?? 0), count: Number((r.rows[0] as any)?.count ?? 0) })),

    // Other wallet fees (wallet_fee type)
    db.select({
      total: sql<number>`coalesce(sum(abs(${walletTransactionsTable.amountUsd})),0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(walletTransactionsTable)
      .where(and(eq(walletTransactionsTable.type, "wallet_fee"), eq(walletTransactionsTable.status, "completed"), walletSince))
      .then(r => r[0]),

    // P2P transfer fees: 5% of each completed transfer
    db.select({
      total: sql<number>`coalesce(sum(${walletTransfersTable.feeUsd}),0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(walletTransfersTable)
      .where(and(
        eq(walletTransfersTable.status, "completed"),
        since ? sql`${walletTransfersTable.createdAt} >= ${since}` : sql`1=1`,
      ))
      .then(r => r[0]),

    // Delivery platform commission: 20% of each completed delivery fee
    db.execute(
      since
        ? sql`SELECT coalesce(sum(fee_usd * 0.20),0)::float AS total, count(*)::int AS count FROM deliveries WHERE status = 'completed' AND fee_usd IS NOT NULL AND created_at >= ${since}`
        : sql`SELECT coalesce(sum(fee_usd * 0.20),0)::float AS total, count(*)::int AS count FROM deliveries WHERE status = 'completed' AND fee_usd IS NOT NULL`,
    ).then(r => ({ total: Number((r.rows[0] as any)?.total ?? 0), count: Number((r.rows[0] as any)?.count ?? 0) })),

    // Music platform fee: 20% cut on every song sold
    db.execute(
      since
        ? sql`SELECT coalesce(sum(platform_fee_usd),0)::float AS total, count(*)::int AS count FROM music_purchases WHERE created_at >= ${since}`
        : sql`SELECT coalesce(sum(platform_fee_usd),0)::float AS total, count(*)::int AS count FROM music_purchases`,
    ).then(r => ({ total: Number((r.rows[0] as any)?.total ?? 0), count: Number((r.rows[0] as any)?.count ?? 0) })),
  ]);

  // Daily breakdown for last 30 days (purchases + boost revenue combined)
  const [dailyOrders, dailyBoosts] = await Promise.all([
    db.select({
      date:               sql<string>`date_trunc('day', ${transactionsTable.createdAt})::date::text`,
      merchantCommission: sql<number>`coalesce(sum(${transactionsTable.commissionAmount}),0)::float`,
      gmv:                sql<number>`coalesce(sum(${transactionsTable.amount}),0)::float`,
      orderCount:         sql<number>`count(*)::int`,
    }).from(transactionsTable)
      .where(and(
        eq(transactionsTable.type, "purchase"),
        eq(transactionsTable.paymentStatus, "completed"),
        sql`${transactionsTable.createdAt} >= NOW() - INTERVAL '30 days'`,
      ))
      .groupBy(sql`date_trunc('day', ${transactionsTable.createdAt})`)
      .orderBy(sql`date_trunc('day', ${transactionsTable.createdAt}) desc`)
      .limit(30),

    db.select({
      date:        sql<string>`date_trunc('day', ${walletTransactionsTable.createdAt})::date::text`,
      boostRevenue: sql<number>`coalesce(sum(abs(${walletTransactionsTable.amountUsd})),0)::float`,
      boostCount:   sql<number>`count(*)::int`,
    }).from(walletTransactionsTable)
      .where(and(
        sql`${walletTransactionsTable.type} IN ('boost_debit','promo_boost_debit')`,
        eq(walletTransactionsTable.status, "completed"),
        sql`${walletTransactionsTable.createdAt} >= NOW() - INTERVAL '30 days'`,
      ))
      .groupBy(sql`date_trunc('day', ${walletTransactionsTable.createdAt})`)
      .orderBy(sql`date_trunc('day', ${walletTransactionsTable.createdAt}) desc`)
      .limit(30),
  ]);

  // Merge daily order + boost rows by date
  const boostByDate = new Map(dailyBoosts.map(r => [r.date, r]));
  const allDates = new Set([...dailyOrders.map(r => r.date), ...dailyBoosts.map(r => r.date)]);
  const daily = Array.from(allDates).sort((a, b) => b.localeCompare(a)).slice(0, 30).map(date => {
    const o = dailyOrders.find(r => r.date === date);
    const b = boostByDate.get(date);
    return {
      date,
      merchantCommission: o?.merchantCommission ?? 0,
      boostRevenue:       b?.boostRevenue ?? 0,
      boostCount:         b?.boostCount ?? 0,
      gmv:                o?.gmv ?? 0,
      orderCount:         o?.orderCount ?? 0,
    };
  });

  const rechargeFees        = rechargeFeesRow?.total    ?? 0;
  const merchantCommission  = merchantRow?.total        ?? 0;
  const boostRevenue        = boostRow?.total           ?? 0;
  const subscriptionRevenue = subscriptionRow?.total    ?? 0;
  const transferFees        = transferFeeRow?.total     ?? 0;
  const walletFees          = walletFeeRow?.total       ?? 0;
  const p2pTransferFees     = p2pTransferFeeRow?.total  ?? 0;
  const deliveryFees        = deliveryPlatformRow?.total ?? 0;
  const musicRevenue        = musicPlatformRow?.total   ?? 0;

  const totalRevenue = rechargeFees + merchantCommission + boostRevenue + subscriptionRevenue + transferFees + walletFees + p2pTransferFees + deliveryFees + musicRevenue;

  res.json({
    period,
    summary: {
      totalRevenue:          parseFloat(totalRevenue.toFixed(2)),
      rechargeFees:          parseFloat(rechargeFees.toFixed(2)),
      totalRechargeRevenue:  parseFloat(rechargeFees.toFixed(2)),
      merchantCommission:    parseFloat(merchantCommission.toFixed(2)),
      boostRevenue:          parseFloat(boostRevenue.toFixed(2)),
      subscriptionRevenue:   parseFloat(subscriptionRevenue.toFixed(2)),
      transferFees:          parseFloat(transferFees.toFixed(2)),
      walletFees:            parseFloat(walletFees.toFixed(2)),
      p2pTransferFees:       parseFloat(p2pTransferFees.toFixed(2)),
      deliveryFees:          parseFloat(deliveryFees.toFixed(2)),
      musicRevenue:          parseFloat(musicRevenue.toFixed(2)),
      rechargeCount:         rechargeFeesRow?.count    ?? 0,
      orderCount:            merchantRow?.count        ?? 0,
      boostCount:            boostRow?.count           ?? 0,
      subscriptionCount:     subscriptionRow?.count    ?? 0,
      transferFeeCount:      transferFeeRow?.count     ?? 0,
      musicCount:            musicPlatformRow?.count   ?? 0,
    },
    daily,
  });
});

// ─── Admin: monthly revenue statements ────────────────────────────────────────

router.get("/admin/platform-revenue/monthly", requireSuperAdmin, async (req, res): Promise<void> => {
  const year = parseInt(String(req.query.year ?? new Date().getFullYear()), 10);
  if (!Number.isFinite(year) || year < 2020 || year > 2100) {
    res.status(400).json({ error: "Invalid year" }); return;
  }

  // One query per revenue stream, grouped by month — efficient batch approach
  const [boostRows, commRows, rechargeRows, subscRows, p2pRows, delivRows, monthlyTxRows] = await Promise.all([
    // Boost
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, coalesce(sum(abs(amount_usd)),0)::float AS total
      FROM wallet_transactions
      WHERE type IN ('boost_debit','promo_boost_debit') AND status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; total: number }[]),

    // Merchant commission
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, coalesce(sum(commission_amount),0)::float AS total
      FROM transactions
      WHERE type = 'purchase' AND payment_status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; total: number }[]),

    // Recharge fees
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, coalesce(sum(abs(amount_usd)),0)::float AS total
      FROM wallet_transactions
      WHERE type = 'recharge_fee' AND status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; total: number }[]),

    // Subscriptions (wallet-pay, manual renewal, auto-renewal, promo portion)
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, coalesce(sum(abs(amount_usd)),0)::float AS total
      FROM wallet_transactions
      WHERE type IN ('vendor_subscription','promo_subscription_debit') AND status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; total: number }[]),

    // P2P transfer fees (5%)
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, coalesce(sum(fee_usd),0)::float AS total
      FROM wallet_transfers
      WHERE status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; total: number }[]),

    // Delivery platform commission (20%)
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, coalesce(sum(fee_usd * 0.20),0)::float AS total
      FROM deliveries
      WHERE status = 'completed' AND fee_usd IS NOT NULL
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; total: number }[]),

    // All monthly totals grouped (for summary row)
    db.execute(sql`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS mo, count(*)::int AS tx_count
      FROM transactions
      WHERE type = 'purchase' AND payment_status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = ${year}
      GROUP BY mo ORDER BY mo
    `).then(r => r.rows as { mo: string; tx_count: number }[]),
  ]);

  // Build month index map helpers
  const toMap = (rows: { mo: string; total: number }[]) =>
    Object.fromEntries(rows.map(r => [r.mo, r.total]));
  const boostMap   = toMap(boostRows);
  const commMap    = toMap(commRows);
  const rechMap    = toMap(rechargeRows);
  const subsMap    = toMap(subscRows);
  const p2pMap     = toMap(p2pRows);
  const delivMap   = toMap(delivRows);
  const txCountMap = Object.fromEntries(monthlyTxRows.map(r => [r.mo, r.tx_count]));

  // Generate all 12 months for the year
  const months = Array.from({ length: 12 }, (_, i) => {
    const mo = `${year}-${String(i + 1).padStart(2, "0")}`;
    const boost        = boostMap[mo]  ?? 0;
    const commission   = commMap[mo]   ?? 0;
    const recharge     = rechMap[mo]   ?? 0;
    const subscription = subsMap[mo]   ?? 0;
    const p2p          = p2pMap[mo]    ?? 0;
    const delivery     = delivMap[mo]  ?? 0;
    const total = boost + commission + recharge + subscription + p2p + delivery;
    return {
      month:              mo,
      totalRevenue:       parseFloat(total.toFixed(2)),
      boostRevenue:       parseFloat(boost.toFixed(2)),
      merchantCommission: parseFloat(commission.toFixed(2)),
      rechargeFees:       parseFloat(recharge.toFixed(2)),
      subscriptionRevenue:parseFloat(subscription.toFixed(2)),
      p2pTransferFees:    parseFloat(p2p.toFixed(2)),
      deliveryFees:       parseFloat(delivery.toFixed(2)),
      orderCount:         txCountMap[mo] ?? 0,
    };
  });

  const grandTotal = months.reduce((s, m) => s + m.totalRevenue, 0);
  res.json({ year, grandTotal: parseFloat(grandTotal.toFixed(2)), months });
});

router.get("/admin/transactions", requireFinanceAdmin, async (req, res): Promise<void> => {

  const txs = await db
    .select({
      id: transactionsTable.id,
      type: transactionsTable.type,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      paymentRef: transactionsTable.paymentRef,
      description: transactionsTable.description,
      createdAt: transactionsTable.createdAt,
      listingTitle: listingsTable.title,
      userName: usersTable.name,
      userEmail: usersTable.email,
    })
    .from(transactionsTable)
    .leftJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .leftJoin(usersTable, eq(transactionsTable.userId, usersTable.id))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(500);
  res.json(txs);
});

// ─── Buyer order cancellation ──────────────────────────────────────────────────
// POST /api/transactions/:id/cancel
// Rules:
//   • Buyer only (tx.userId must match)
//   • FM/local delivery: cancellable only while delivery status is "waiting"
//   • Orders without a delivery: cancellable when orderStatus is pending/ready_to_ship
//   • Wallet-paid orders: auto-refund to buyer's real balance
//   • Other payment methods: mark cancelled; admin processes refund manually
router.post("/transactions/:id/cancel", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const txId = parseInt(String(req.params.id), 10);
  if (isNaN(txId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const [tx] = await db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.id, txId))
    .limit(1);

  if (!tx) { res.status(404).json({ error: "Order not found" }); return; }
  if (tx.userId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (cardPayment(tx.paymentMethod)) {
    try { res.json(await requestCardCancellation(txId, userId)); }
    catch (err: any) {
      req.log.error({ err, txId }, "Card cancellation request failed");
      res.status(err.status ?? 500).json({ error: err.status ? err.message : "Demann anilasyon an pa anrejistre. Eseye ankò." });
    }
    return;
  }
  if (tx.orderStatus === "cancelled") { res.status(409).json({ error: "Deja kansele" }); return; }

  const now = new Date();

  const cancellation = await db.transaction(async (dbtx) => {
    // Creation, cancellation, and rejection all serialize on the order row.
    // Re-read after acquiring the lock so no stale pre-lock state is trusted.
    const [lockedTx] = await dbtx
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.id, txId))
      .for("update");
    if (!lockedTx || lockedTx.userId !== userId || lockedTx.orderStatus === "cancelled" ||
        lockedTx.escrowReleased || ["processing", "paid"].includes(lockedTx.settlementStatus)) {
      return { kind: "order_changed" as const };
    }

    const [lockedDelivery] = await dbtx
      .select()
      .from(deliveriesTable)
      .where(eq(deliveriesTable.transactionId, txId))
      .for("update");

    if (lockedDelivery) {
      if (lockedDelivery.status !== "waiting") {
        return { kind: "delivery_taken" as const, status: lockedDelivery.status };
      }
      await dbtx
        .update(deliveriesTable)
        .set({ status: "cancelled", updatedAt: now } as any)
        .where(and(
          eq(deliveriesTable.id, lockedDelivery.id),
          eq(deliveriesTable.status, "waiting"),
        ));
    } else if (!["pending", "ready_to_ship"].includes(lockedTx.orderStatus ?? "")) {
      return { kind: "order_changed" as const };
    }

    const refundAmount = lockedTx.amount + (lockedTx.deliveryFeeUsd ?? 0);

    if (lockedTx.paymentMethod === "wallet" && refundAmount > 0) {
      const [buyerWallet] = await dbtx
        .select()
        .from(promoWalletTable)
        .where(eq(promoWalletTable.userId, userId))
        .for("update");

      if (buyerWallet) {
        await dbtx
          .update(promoWalletTable)
          .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundAmount}`, updatedAt: now })
          .where(eq(promoWalletTable.userId, userId));
      } else {
        await dbtx.insert(promoWalletTable).values({ userId, balanceUsd: refundAmount });
      }

      await dbtx.insert(walletTransactionsTable).values({
        userId,
        type: "refund",
        amountUsd: refundAmount,
        paymentRef: `cancel-${txId}`,
        status: "completed",
        note: `Rembosman konplè — kòmand #${txId} kansele anvan ranmase. $${refundAmount.toFixed(2)} (pri atik + frè livrezon) retounen nan pòtfèy ou imedyatman.`,
      });
    }

    // ── Mark transaction cancelled ─────────────────────────────────────────
    await dbtx
      .update(transactionsTable)
      .set({ orderStatus: "cancelled" } as any)
      .where(eq(transactionsTable.id, txId));

    if (lockedTx.listingId) {
      const [listing] = await dbtx
        .select({ stockQuantity: listingsTable.stockQuantity, status: listingsTable.status })
        .from(listingsTable)
        .where(eq(listingsTable.id, lockedTx.listingId))
        .for("update");

      if (listing) {
        if (listing.stockQuantity !== null && listing.stockQuantity !== undefined) {
          await dbtx
            .update(listingsTable)
            .set({
              stockQuantity: sql`${listingsTable.stockQuantity} + 1`,
              status: "available",
            } as any)
            .where(eq(listingsTable.id, lockedTx.listingId));
        } else if (listing.status === "sold") {
          await dbtx
            .update(listingsTable)
            .set({ status: "available" } as any)
            .where(eq(listingsTable.id, lockedTx.listingId));
        }
      }
    }

    return {
      kind: "cancelled" as const,
      refundAmount,
      walletRefunded: lockedTx.paymentMethod === "wallet",
      sellerUserId: lockedTx.sellerUserId,
      listingId: lockedTx.listingId,
      paymentMethod: lockedTx.paymentMethod,
    };
  });

  if (cancellation.kind === "delivery_taken") {
    res.status(409).json({
      error: "Machann nan oswa chofè a deja aksepte kòmand ou. Ou pa kapab anile li ankò.",
      driverAssigned: true,
      currentStatus: cancellation.status,
    });
    return;
  }
  if (cancellation.kind === "order_changed") {
    res.status(409).json({ error: "Kòmand sa pa kapab anile nan etap sa" });
    return;
  }

  // Notify seller
  if (cancellation.sellerUserId) {
    await db.insert(notificationsTable).values({
      userId: cancellation.sellerUserId,
      type: "order_cancelled",
      actorId: userId,
      listingId: cancellation.listingId ?? undefined,
      referenceId: txId,
    } as any).catch(() => {});
  }

  req.log.info({
    txId,
    userId,
    refundAmount: cancellation.refundAmount,
    paymentMethod: cancellation.paymentMethod,
  }, "Order cancelled by buyer — full refund (pre-pickup)");

  res.json({
    ok: true,
    refundAmount: cancellation.refundAmount,
    driverCompensation: 0,
    walletRefunded: cancellation.walletRefunded,
  });
});

// ─── Seller order rejection → instant buyer refund ─────────────────────────────
// POST /api/orders/:id/seller-reject
//   • Only the seller of the order can call this
//   • Only when orderStatus is "ready_to_ship" (driver not yet assigned)
//   • Wallet-paid orders: instant full refund to buyer's real balance
//   • Listing is restored to "available"
router.post("/orders/:id/seller-reject", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const txId = parseInt(String(req.params.id), 10);
  if (isNaN(txId)) { res.status(400).json({ error: "Invalid order id" }); return; }

  const [tx] = await db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.id, txId))
    .limit(1);

  if (!tx) { res.status(404).json({ error: "Kòmand pa jwenn" }); return; }
  if (tx.sellerUserId !== userId) { res.status(403).json({ error: "Sèlman machann an ka refize kòmand sa" }); return; }
  if (tx.orderStatus === "cancelled") { res.status(409).json({ error: "Kòmand deja kansele" }); return; }
  if (tx.orderStatus !== "ready_to_ship") {
    res.status(409).json({ error: "Ou ka sèlman refize yon kòmand ki poko voye" }); return;
  }

  const now = new Date();
  const rejection = await db.transaction(async (dbtx) => {
    const [lockedTx] = await dbtx
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.id, txId))
      .for("update");
    if (
      !lockedTx ||
      lockedTx.sellerUserId !== userId ||
      lockedTx.orderStatus !== "ready_to_ship" ||
      lockedTx.escrowReleased ||
      ["processing", "paid"].includes(lockedTx.settlementStatus)
    ) {
      return { kind: "order_changed" as const };
    }

    const [lockedDelivery] = await dbtx
      .select()
      .from(deliveriesTable)
      .where(eq(deliveriesTable.transactionId, txId))
      .for("update");
    if (lockedDelivery) {
      if (lockedDelivery.status !== "waiting") {
        return { kind: "delivery_taken" as const, status: lockedDelivery.status };
      }
      await dbtx
        .update(deliveriesTable)
        .set({ status: "cancelled", updatedAt: now } as any)
        .where(and(
          eq(deliveriesTable.id, lockedDelivery.id),
          eq(deliveriesTable.status, "waiting"),
        ));
    }

    const buyerId = lockedTx.userId;
    const refundAmount = (lockedTx.amount ?? 0) + (lockedTx.deliveryFeeUsd ?? 0);

    if (lockedTx.paymentMethod === "wallet" && refundAmount > 0) {
      const [buyerWallet] = await dbtx
        .select()
        .from(promoWalletTable)
        .where(eq(promoWalletTable.userId, buyerId))
        .for("update");

      if (buyerWallet) {
        await dbtx
          .update(promoWalletTable)
          .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundAmount}`, updatedAt: now })
          .where(eq(promoWalletTable.userId, buyerId));
      } else {
        await dbtx.insert(promoWalletTable).values({ userId: buyerId, balanceUsd: refundAmount });
      }

      await dbtx.insert(walletTransactionsTable).values({
        userId: buyerId,
        type: "refund",
        amountUsd: refundAmount,
        paymentRef: `seller-reject-${txId}`,
        status: "completed",
        note: `Ranbousman — machann te refize kòmand #${txId}. $${refundAmount.toFixed(2)} tounen nan pòtfèy ou imedyatman.`,
      });
    }

    await dbtx
      .update(transactionsTable)
      .set({ orderStatus: "cancelled" } as any)
      .where(eq(transactionsTable.id, txId));

    if (lockedTx.listingId) {
      const [listing] = await dbtx
        .select({ stockQuantity: listingsTable.stockQuantity, status: listingsTable.status })
        .from(listingsTable)
        .where(eq(listingsTable.id, lockedTx.listingId))
        .for("update");
      if (listing) {
        if (listing.stockQuantity !== null && listing.stockQuantity !== undefined) {
          await dbtx
            .update(listingsTable)
            .set({ stockQuantity: sql`${listingsTable.stockQuantity} + 1`, status: "available" } as any)
            .where(eq(listingsTable.id, lockedTx.listingId));
        } else if (listing.status === "sold") {
          await dbtx
            .update(listingsTable)
            .set({ status: "available" } as any)
            .where(eq(listingsTable.id, lockedTx.listingId));
        }
      }
    }

    return {
      kind: "rejected" as const,
      buyerId,
      refundAmount,
      walletRefunded: lockedTx.paymentMethod === "wallet",
      paymentMethod: lockedTx.paymentMethod,
      listingId: lockedTx.listingId,
    };
  });

  if (rejection.kind === "delivery_taken") {
    res.status(409).json({
      error: "Machann nan oswa chofè a deja pran kòmand lan — ou pa kapab refize ankò",
      currentStatus: rejection.status,
    });
    return;
  }
  if (rejection.kind === "order_changed") {
    res.status(409).json({ error: "Ou ka sèlman refize yon kòmand ki poko voye" });
    return;
  }

  // ── Notify buyer ────────────────────────────────────────────────────────────
  if (rejection.buyerId) {
    await db.insert(notificationsTable).values({
      userId: rejection.buyerId,
      type: "order_cancelled",
      actorId: userId,
      listingId: rejection.listingId ?? undefined,
      referenceId: txId,
      message: rejection.paymentMethod === "wallet"
        ? `Machann nan te refize kòmand #${txId} ou a. $${rejection.refundAmount.toFixed(2)} tounen nan pòtfèy ou imedyatman.`
        : `Machann nan te refize kòmand #${txId} ou a. Ou pral resevwa ranbousman ou — kontakte sipò si ou pa resevwa l nan 48h.`,
    } as any).catch(() => {});
  }

  req.log.info({
    txId,
    sellerId: userId,
    buyerId: rejection.buyerId,
    refundAmount: rejection.refundAmount,
    paymentMethod: rejection.paymentMethod,
  }, "Order rejected by seller — buyer refunded");

  res.json({
    ok: true,
    refundAmount: rejection.refundAmount,
    walletRefunded: rejection.walletRefunded,
  });
});

// ─── Multi-seller cart checkout ────────────────────────────────────────────────
// Website-only wallet / Card FM cart payment. Native store apps must use Stripe
// hosted checkout (POST /stripe/checkout) for physical goods.
router.post("/cart/checkout", requireAuth, requireCardNotBlocked, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const {
    items: rawItems,
    shippingName, shippingPhone, shippingEmail,
    shippingStreet, shippingCity, shippingRegion,
    paymentMethod = "wallet",
    deliveryMethod = "motorcycle",
  } = req.body;

  if (isStoreNativeApp(req.get("user-agent"))) {
    res.status(403).json({
      error: "Wallet cart checkout is unavailable in the mobile app. Use Stripe card checkout for physical products.",
      code: "NATIVE_WALLET_CHECKOUT_DISABLED",
    });
    return;
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    res.status(400).json({ error: "Panye a vid" }); return;
  }
  if (!shippingName?.trim() || !shippingPhone?.trim() || !shippingCity?.trim()) {
    res.status(400).json({ error: "Non, telefòn, ak vil livrezon obligatwa" }); return;
  }
  if (paymentMethod !== "wallet") {
    res.status(400).json({ error: "Sèlman peman wallet disponib pou panye kounye a" }); return;
  }

  const listingIds: number[] = rawItems.map((i: any) => Number(i.listingId)).filter(n => n > 0);
  if (listingIds.length === 0) { res.status(400).json({ error: "ID pwodwi pa valab" }); return; }

  // Load all listings at once
  const listings = await db.select().from(listingsTable).where(inArray(listingsTable.id, listingIds));
  if (await hasContactOnlyListing(listings)) {
    res.status(409).json(contactOnlyError);
    return;
  }
  if (listings.some(listing => listing.country === "Dominican Republic")) {
    res.status(400).json({
      code: "DOMINICAN_ITEM_CHECKOUT_REQUIRED",
      error: "Pou anons Repiblik Dominikèn yo, achte chak atik nan paj pwodwi li pou chwazi livrezon vandè a.",
    });
    return;
  }
  if (listings.some(l=>l.country!=="Haiti" || l.deliveryMethod==="self_delivery") ||
      !["car","motorcycle"].includes(deliveryMethod) || (req.body.shippingCountry && !["Haiti","HT"].includes(req.body.shippingCountry))) {
    res.status(409).json({error:"Choose the delivery method on each product page.",code:"ITEM_CHECKOUT_REQUIRED"}); return;
  }
  const payoutRequirements = new Map<number, boolean>();
  try {
    for (const listing of listings) {
      payoutRequirements.set(listing.id, await requireNewSalePayout(listing));
    }
  } catch {
    res.status(409).json({ code: "STRIPE_SETUP_REQUIRED", error: NEW_SALE_PAYOUT_ERROR });
    return;
  }
  for (const lid of listingIds) {
    const l = listings.find(x => x.id === lid);
    if (!l) { res.status(404).json({ error: `Pwodwi #${lid} pa jwenn` }); return; }
    if (l.status !== "available") { res.status(409).json({ error: `Pwodwi "${l.title}" deja vann` }); return; }
    if ((l as any).moderationStatus && (l as any).moderationStatus !== "approved") {
      res.status(409).json({
        error: `Pwodwi "${l.title}" poko apwouve pou achte`,
        code: "LISTING_NOT_APPROVED",
      });
      return;
    }
    if (l.sellerId === userId) { res.status(400).json({ error: `Ou pa ka achte pwòp pwodwi ou: "${l.title}"` }); return; }
  }

  // Calculate grand total — convert non-USD listing currencies to USD first
  const [{ displayRate: cartDisplayRate }, cartDopRate] = await Promise.all([getDisplayRate(), getDopRate()]);
  let grandTotal = 0;
  for (const item of rawItems) {
    const l = listings.find(x => x.id === Number(item.listingId))!;
    const lCurrency = (l as any).currency ?? "USD";
    let lPriceUsd = l.price;
    if (lCurrency === "HTG") lPriceUsd = parseFloat((lPriceUsd / cartDisplayRate).toFixed(2));
    else if (lCurrency === "DOP") lPriceUsd = parseFloat((lPriceUsd / cartDopRate).toFixed(2));
    grandTotal += lPriceUsd * (Number(item.quantity) || 1);
  }
  grandTotal = Math.round(grandTotal * 100) / 100;

  // Pre-calculate per-item delivery fees using the pricing engine
  // seller city → buyer city distance-based fee for each item
  const { calculateDeliveryPrice } = await import("../lib/deliveryPricing");
  const shippingCityForDelivery = String(req.body?.shippingCity ?? "").trim();
  interface ItemDeliveryFee { listingId: number; feeUsd: number; pickupCity: string }
  const itemDeliveryFees: ItemDeliveryFee[] = [];
  let totalDeliveryFees = 0;
  for (const item of rawItems) {
    const l = listings.find(x => x.id === Number(item.listingId))!;
    const [sellerUser] = await db.select({ location: usersTable.location })
      .from(usersTable).where(eq(usersTable.id, l.sellerId)).limit(1);
    // listing.city is the registered pickup address; location may be the phone's current city abroad
    const sellerCity = (l as any).city ?? sellerUser?.location ?? "Port-au-Prince";
    const lCountry = l.country ?? "Haiti";
    const lCurr = (l as any).currency ?? "USD";
    let lPriceForDelivery = l.price;
    if (lCurr === "HTG") lPriceForDelivery = parseFloat((lPriceForDelivery / cartDisplayRate).toFixed(2));
    else if (lCurr === "DOP") lPriceForDelivery = parseFloat((lPriceForDelivery / cartDopRate).toFixed(2));
    const result = calculateDeliveryPrice(
      sellerCity, shippingCityForDelivery || sellerCity,
      lCountry, req.body?.deliveryMethod ?? "motorcycle",
      cartDisplayRate, undefined, false, lPriceForDelivery,
    );
    itemDeliveryFees.push({ listingId: l.id, feeUsd: result.feeUsd, pickupCity: sellerCity });
    totalDeliveryFees += result.feeUsd;
  }
  totalDeliveryFees = Math.round(totalDeliveryFees * 100) / 100;
  const grandTotalWithDelivery = Math.round((grandTotal + totalDeliveryFees) * 100) / 100;

  // Referral surcharge: $0.50 if buyer was referred AND cart total > $14.99
  let cartReferralFee = 0;
  if (grandTotal > 14.99) {
    const [buyerRef] = await db.select({ referredByUserId: usersTable.referredByUserId })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (buyerRef?.referredByUserId) cartReferralFee = 0.50;
  }
  const grandTotalFinal = Math.round((grandTotalWithDelivery + cartReferralFee) * 100) / 100;

  // Atomic hybrid debit (promo-first + real balance with CAS guards).
  // Prevents concurrent cart checkouts from overdrafting the wallet.
  const { deductWalletHybrid } = await import("./wallet");
  const now = new Date();
  const cartDebitNote = `Panye — ${rawItems.length} atik — pwodwi $${grandTotal.toFixed(2)} + livrezon $${totalDeliveryFees.toFixed(2)}${cartReferralFee > 0 ? ` + frè referans $${cartReferralFee.toFixed(2)}` : ""}`;
  const debit = await deductWalletHybrid(
    userId,
    grandTotalFinal,
    cartDebitNote,
    "purchase_debit",
    userId,
  );
  if (!debit.ok) {
    const available = Math.round(((debit.promoBalance ?? 0) + (debit.realBalance ?? 0)) * 100) / 100;
    res.status(402).json({
      error: `Balans ensifizan. Ou bezwen $${grandTotalFinal.toFixed(2)} (atik $${grandTotal.toFixed(2)} + livrezon $${totalDeliveryFees.toFixed(2)}${cartReferralFee > 0 ? ` + frè referans $${cartReferralFee.toFixed(2)}` : ""}), ou gen $${available.toFixed(2)}`,
    });
    return;
  }

  const orders: { txId: number; sellerId: number; amount: number; deliveryFee: number; title: string }[] = [];
  let refundTotal = 0;

  for (const item of rawItems) {
    const listing = listings.find(x => x.id === Number(item.listingId))!;
    const qty = Number(item.quantity) || 1;
    const itemCurrency = (listing as any).currency ?? "USD";
    let itemPriceUsd = listing.price;
    if (itemCurrency === "HTG") itemPriceUsd = parseFloat((itemPriceUsd / cartDisplayRate).toFixed(2));
    else if (itemCurrency === "DOP") itemPriceUsd = parseFloat((itemPriceUsd / cartDopRate).toFixed(2));
    const itemTotal = Math.round(itemPriceUsd * qty * 100) / 100;
    const listingCountry = listing.country ?? "Haiti";

    // Mark listing sold (skip if already gone)
    const [updated] = await db.update(listingsTable)
      .set({ status: "sold" } as any)
      .where(and(eq(listingsTable.id, listing.id), eq(listingsTable.status, "available")))
      .returning({ id: listingsTable.id });

    if (!updated) {
      // Already sold — refund this item
      refundTotal += itemTotal;
      continue;
    }

    const commission = await quoteForListing(
      { sellerId: listing.sellerId, categoryId: listing.categoryId, price: itemTotal },
      "wallet", null,
    );
    const paymentRef = `CART-${Date.now()}-${listing.id}`;

    const [txRow] = await db.insert(transactionsTable).values({
      userId,
      listingId: listing.id,
      requiresStripePayout: payoutRequirements.get(listing.id)!,
      sellerUserId: listing.sellerId,
      type: "purchase",
      amount: itemTotal,
      currency: listing.currency ?? (listingCountry === "Haiti" ? "HTG" : "USD"),
      paymentMethod: "wallet",
      paymentStatus: "completed",
      paymentRef,
      description: `Purchase of "${listing.title}" (panye)`,
      shippingName: shippingName.trim(),
      shippingPhone: shippingPhone.trim(),
      shippingEmail: shippingEmail?.trim() ?? null,
      shippingStreet: shippingStreet?.trim() ?? null,
      shippingCity: shippingCity.trim(),
      shippingRegion: shippingRegion?.trim() ?? null,
      commissionRate: commission.rate,
      commissionAmount: commission.commissionAmount,
      sellerEarnings: commission.sellerEarnings,
      buyerFeeRate: 0,
      buyerFeeAmount: 0,
      buyerTotal: itemTotal,
      listingCurrency: listing.currency ?? "USD",
      listingPriceOriginal: listing.price,
      deliveryMethod,
      deliveryType: "delivery",
      autoReleaseAt: null,
      listingCountry,
    } as any).returning({ id: transactionsTable.id });

    // Create delivery record for each item (one driver per item/seller city)
    const deliveryFeeEntry = itemDeliveryFees.find(d => d.listingId === listing.id);
    const itemDeliveryFeeUsd = deliveryFeeEntry?.feeUsd ?? 0;
    const [sellerUser] = await db.select({ location: usersTable.location, name: usersTable.name })
      .from(usersTable).where(eq(usersTable.id, listing.sellerId)).limit(1);
    const pickupCity = deliveryFeeEntry?.pickupCity ?? sellerUser?.location ?? (listing as any).city ?? null;
    await db.insert(deliveriesTable).values({
      transactionId: txRow.id,
      listingId: listing.id,
      sellerId: listing.sellerId,
      buyerId: userId,
      driverUserId: null,
      deliveryMethod: deliveryMethod === "car" ? "car" : "motorcycle",
      pickupCity,
      deliveryCity: shippingCity.trim(),
      deliveryAddress: [shippingStreet, shippingCity, shippingRegion].filter(Boolean).join(", ") || shippingCity.trim(),
      country: listingCountry,
      status: "waiting",
      sellerNote: `Panye — ${listing.title}`,
      currency: "USD",
      feeUsd: itemDeliveryFeeUsd,
      feeLocal: Math.round(itemDeliveryFeeUsd * cartDisplayRate),
    } as any).catch(() => {});

    // Notify seller — DB record + urgent mobile push
    await db.insert(notificationsTable).values({
      userId: listing.sellerId,
      type: "new_order",
      actorId: userId,
      listingId: listing.id,
      referenceId: txRow.id,
      message: `You received a new cart order for "${listing.title}" — $${itemTotal.toFixed(2)} + delivery $${itemDeliveryFeeUsd.toFixed(2)}. Payment held in escrow.`,
    } as any).catch(() => {});
    void sendNewOrderAlertsForSeller(listing.sellerId, {
      title: "🛍️ New Order Received!",
      body: `Cart order for "${listing.title}" — $${itemTotal.toFixed(2)}. Get the package ready!`,
      data: { url: `/orders/${txRow.id}` },
      sound: "default",
      channelId: "orders",
      priority: "high",
      ttl: 300,
    });

    orders.push({ txId: txRow.id, sellerId: listing.sellerId, amount: itemTotal, deliveryFee: itemDeliveryFeeUsd, title: listing.title });
  }

  // Refund items that were already sold (credit real balance — CAS-safe add)
  if (refundTotal > 0) {
    await db.update(promoWalletTable)
      .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundTotal}`, updatedAt: now })
      .where(eq(promoWalletTable.userId, userId));
    await db.insert(walletTransactionsTable).values({
      userId, type: "refund", amountUsd: refundTotal, status: "completed",
      paymentRef: `CART-REFUND-${Date.now()}`,
      note: `Ranbousman — atik ki deja vann nan panye a`,
    }).catch(() => {});
  }

  req.log.info({ userId, orders: orders.length, grandTotal, totalDeliveryFees, refundTotal }, "Cart checkout completed");
  res.json({ ok: true, orders, total: grandTotal - refundTotal, deliveryTotal: totalDeliveryFees, grandTotal: grandTotalWithDelivery - refundTotal, refundedCount: refundTotal > 0 ? 1 : 0 });
});

export default router;
