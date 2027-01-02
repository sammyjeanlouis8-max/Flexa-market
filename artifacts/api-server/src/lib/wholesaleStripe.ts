import { prepareModulePayout, storeModulePayout, modulePayoutsEnabled } from "./moduleSellerSettlement";
import { modulePayoutMetadata } from "./moduleSellerPayoutPolicy";
import { and, eq, sql } from "drizzle-orm";
import {
  db,
  conversationsTable,
  messagesTable,
  promoWalletTable,
  usersTable,
  walletTransactionsTable,
  wholesaleInventoryTable,
  wholesaleOrdersTable,
  wholesaleOrderEventsTable,
  wholesalePaymentRequestsTable,
  wholesaleProductsTable,
  wholesaleQuotationsTable,
  wholesaleQuotationItemsTable,
} from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import {
  serializeWholesalePaymentCard,
  wholesalePaymentCardPreview,
  wholesalePaymentClientMessageId,
  type WholesalePaymentCardPayload,
} from "./wholesaleQuoteChat";
import { makeWholesalePublicRef } from "./wholesalePricing";
import { emitConvUpdate, emitNewMessage } from "./socketServer";
import {
  afterWholesalePaymentFulfillment,
  resolveWholesaleFulfillmentFromQuotation,
} from "./wholesaleFulfillment";
import { DEFAULT_COMMISSION_RATE } from "./commission";

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Create a Stripe PaymentIntent for a wholesale payment request.
 * When the seller has an active Connect account, destination charges route
 * funds with transfer_data + application_fee_amount (platform cut).
 */
export async function createWholesalePaymentIntent(input: {
  paymentRequestId: number;
  amountMinor: number;
  platformCommissionMinor?: number | null;
  currency: string;
  buyerId: number;
  sellerId: number;
  quotationId: number;
  idempotencyKey?: string | null;
}): Promise<{
  clientSecret: string | null;
  paymentIntentId: string | null;
  connectReady: boolean;
  destinationCharges: boolean;
}> {
  const [seller] = await db
    .select({
      stripeAccountId: usersTable.stripeAccountId,
      stripeAccountStatus: usersTable.stripeAccountStatus,
    })
    .from(usersTable)
    .where(eq(usersTable.id, input.sellerId))
    .limit(1);

  const connectReady =
    !!seller?.stripeAccountId &&
    String(seller.stripeAccountStatus || "").toLowerCase() === "active";

  // Historical payment requests keep the previous rate; new requests freeze
  // the 10% merchandise-only fee before either payment method is selected.
  const applicationFeeAmount = input.platformCommissionMinor
    ?? Math.max(0, Math.round(input.amountMinor * DEFAULT_COMMISSION_RATE));
  if (!Number.isSafeInteger(applicationFeeAmount) || applicationFeeAmount < 0 || applicationFeeAmount > input.amountMinor) {
    return { clientSecret: null, paymentIntentId: null, connectReady, destinationCharges: false };
  }
  // Keep at least $0.50 for the seller when Connect is ready.
  const canDestination =
    !modulePayoutsEnabled() && connectReady &&
    !!seller?.stripeAccountId &&
    input.amountMinor - applicationFeeAmount >= 50;

  try {
    const stripe = await getStripeClient();
    const payout = await prepareModulePayout(db, "wholesale", input.paymentRequestId, input.amountMinor, input.currency);
    const piParams: Parameters<typeof stripe.paymentIntents.create>[0] = {
      amount: input.amountMinor,
      currency: input.currency.toLowerCase(),
      metadata: {
        flexaModule: "wholesale",
        wholesalePaymentRequestId: String(input.paymentRequestId),
        ...(payout ? modulePayoutMetadata(payout) : {}),
        wholesaleQuotationId: String(input.quotationId),
        buyerId: String(input.buyerId),
        sellerId: String(input.sellerId),
        connectReady: connectReady ? "1" : "0",
        destinationCharges: canDestination ? "1" : "0",
        applicationFeeAmount: String(canDestination ? applicationFeeAmount : 0),
      },
      automatic_payment_methods: { enabled: true },
    };

    if (canDestination && seller?.stripeAccountId) {
      piParams.application_fee_amount = applicationFeeAmount;
      piParams.transfer_data = { destination: seller.stripeAccountId };
    }

    const pi = await stripe.paymentIntents.create(
      piParams,
      input.idempotencyKey
        ? { idempotencyKey: `wholesale-pay-${input.idempotencyKey}` }
        : undefined,
    );

    await storeModulePayout(db, payout, "stripe", pi.id);
    await db
      .update(wholesalePaymentRequestsTable)
      .set({
        stripePaymentIntentId: pi.id,
        updatedAt: new Date(),
      })
      .where(eq(wholesalePaymentRequestsTable.id, input.paymentRequestId));

    return {
      clientSecret: pi.client_secret,
      paymentIntentId: pi.id,
      connectReady,
      destinationCharges: canDestination,
    };
  } catch (err) {
    logger.warn({ err, paymentRequestId: input.paymentRequestId }, "Wholesale PaymentIntent unavailable");
    return {
      clientSecret: null,
      paymentIntentId: null,
      connectReady,
      destinationCharges: false,
    };
  }
}

/** Seller settlement eligibility — reports Connect destination charge status. */
export async function getWholesaleSellerSettlementStatus(sellerId: number): Promise<{
  connectReady: boolean;
  stripeAccountId: string | null;
  stripeAccountStatus: string | null;
  /** No per-payout confirmation is available from the Connect account record. */
  payoutsClaimed: null;
  note: string;
}> {
  const [seller] = await db
    .select({
      stripeAccountId: usersTable.stripeAccountId,
      stripeAccountStatus: usersTable.stripeAccountStatus,
    })
    .from(usersTable)
    .where(eq(usersTable.id, sellerId))
    .limit(1);

  const status = String(seller?.stripeAccountStatus || "").toLowerCase();
  const connectReady = !!seller?.stripeAccountId && status === "active";
  return {
    connectReady,
    stripeAccountId: seller?.stripeAccountId ?? null,
    stripeAccountStatus: seller?.stripeAccountStatus ?? null,
    payoutsClaimed: null,
    note: connectReady
      ? "Seller Stripe Connect is active. New wholesale PaymentIntents use destination charges (transfer_data + application_fee_amount) when amount allows."
      : "Seller Stripe Connect is not active. Payment can be collected to the platform account until Connect onboarding completes.",
  };
}

async function reserveInventoryForQuotation(
  tx: DbTx,
  quotationId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const items = await tx
    .select()
    .from(wholesaleQuotationItemsTable)
    .where(eq(wholesaleQuotationItemsTable.quotationId, quotationId))
    .orderBy(wholesaleQuotationItemsTable.productId, wholesaleQuotationItemsTable.id);

  for (const item of items) {
    if (!item.productId) continue;
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      return { ok: false, error: "Invalid quotation quantity" };
    }

    const [product] = await tx
      .select()
      .from(wholesaleProductsTable)
      .where(eq(wholesaleProductsTable.id, item.productId))
      .for("update")
      .limit(1);

    if (!product) {
      return { ok: false, error: `Product missing for quotation item ${item.id}` };
    }
    if (product.stockQuantity < item.quantity) {
      console.warn("[wholesale] insufficient stock", {
        productId: product.id,
        need: item.quantity,
        have: product.stockQuantity,
      });
      return {
        ok: false,
        error: "INSUFFICIENT_WHOLESALE_STOCK",
      };
    }

    const [updated] = await tx
      .update(wholesaleProductsTable)
      .set({
        stockQuantity: sql`${wholesaleProductsTable.stockQuantity} - ${item.quantity}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(wholesaleProductsTable.id, item.productId),
          sql`${wholesaleProductsTable.stockQuantity} >= ${item.quantity}`,
        ),
      )
      .returning({ id: wholesaleProductsTable.id, warehouseId: wholesaleProductsTable.warehouseId });

    if (!updated) {
      return { ok: false, error: `Could not reserve inventory for product ${item.productId}` };
    }

    if (updated.warehouseId) {
      const [depot] = await tx
        .update(wholesaleInventoryTable)
        .set({
          stockQuantity: sql`${wholesaleInventoryTable.stockQuantity} - ${item.quantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(wholesaleInventoryTable.warehouseId, updated.warehouseId),
            eq(wholesaleInventoryTable.productId, item.productId),
            sql`${wholesaleInventoryTable.stockQuantity} >= ${item.quantity}`,
          ),
        )
        .returning({ id: wholesaleInventoryTable.id });

      if (!depot) {
        // Product stock was decremented in this same transaction — abort so both roll back.
        return {
          ok: false,
          error: `Insufficient depot inventory for product ${item.productId}`,
        };
      }
    }
  }
  return { ok: true };
}

async function syncPaymentCardInChat(paymentRequestId: number): Promise<void> {
  const [pr] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(eq(wholesalePaymentRequestsTable.id, paymentRequestId))
    .limit(1);
  if (!pr?.conversationId) return;

  const [quote] = await db
    .select()
    .from(wholesaleQuotationsTable)
    .where(eq(wholesaleQuotationsTable.id, pr.quotationId))
    .limit(1);
  const [order] = pr.orderId
    ? await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, pr.orderId)).limit(1)
    : [null];

  const payload: WholesalePaymentCardPayload = {
    v: 1,
    kind: "wholesale_payment_request_card",
    paymentRequestId: pr.id,
    publicRef: pr.publicRef,
    quotationRef: quote?.publicRef || `WQ-${pr.quotationId}`,
    orderRef: order?.publicRef || null,
    amount: moneyFromMinor(pr.amountMinor),
    currency: pr.currency,
    status: pr.status,
    allowedMethods: String(pr.allowedMethods || "stripe").split(",").filter(Boolean),
  };
  const content = serializeWholesalePaymentCard(payload);
  const preview = wholesalePaymentCardPreview(payload);
  const clientMessageId = wholesalePaymentClientMessageId(pr.id);

  const [existing] = await db
    .select({ id: messagesTable.id })
    .from(messagesTable)
    .where(
      and(
        eq(messagesTable.conversationId, pr.conversationId),
        eq(messagesTable.clientMessageId, clientMessageId),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(messagesTable)
      .set({ content })
      .where(eq(messagesTable.id, existing.id));
  }

  await db
    .update(conversationsTable)
    .set({ lastMessage: preview, lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, pr.conversationId));

  emitConvUpdate(pr.conversationId, { lastMessage: preview });
}

function moneyFromMinor(minor: number): number {
  return Math.round(Number(minor) || 0) / 100;
}

class ReservationFailed extends Error {}

async function withInventorySavepoint(tx: DbTx, quotationId: number) {
  try {
    return await tx.transaction(async (reservation) => {
      const result = await reserveInventoryForQuotation(reservation, quotationId);
      if (!result.ok) throw new ReservationFailed(result.error);
      return result;
    });
  } catch (error) {
    if (!(error instanceof ReservationFailed)) throw error;
    return { ok: false as const, error: error.message };
  }
}

async function completeWholesalePaymentInTx(
  tx: DbTx,
  input: {
    pr: typeof wholesalePaymentRequestsTable.$inferSelect;
    amountMinor: number;
    currency: string;
    method: "stripe" | "fm_card";
    actorId?: number | null;
  },
): Promise<{ ok: true; orderId: number } | { ok: false; error: string }> {
  const { pr } = input;
  if (pr.status === "paid") {
    return { ok: true, orderId: pr.orderId || 0 };
  }
  if (pr.status !== "pending") {
    return { ok: false, error: `Payment request status is ${pr.status}` };
  }
  if (pr.currency.toUpperCase() !== input.currency.toUpperCase()) {
    return { ok: false, error: "Payment currency mismatch" };
  }
  if (pr.amountMinor !== input.amountMinor) {
    logger.error(
      { expected: pr.amountMinor, got: input.amountMinor, id: pr.id },
      "Wholesale payment amount mismatch",
    );
    await tx
      .update(wholesalePaymentRequestsTable)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(wholesalePaymentRequestsTable.id, pr.id));
    return { ok: false, error: "Payment amount mismatch" };
  }

  // A business failure must roll back every stock write before recording the failed payment.
  const inventory = await withInventorySavepoint(tx, pr.quotationId);
  if (!inventory.ok) {
    await tx
      .update(wholesalePaymentRequestsTable)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(wholesalePaymentRequestsTable.id, pr.id));
    return inventory;
  }

  // Fulfillment resolve uses the outer db (read-only) — quotation/products already committed.
  const fulfillment = await resolveWholesaleFulfillmentFromQuotation(pr.quotationId);
  let nextStatus = "payment_confirmed";
  if (fulfillment.fulfillmentMode === "pickup") {
    nextStatus = "ready_for_shipment";
  } else if (fulfillment.fulfillmentMode === "livrezon" || fulfillment.fulfillmentMode === "carrier") {
    nextStatus = "processing";
  }

  let orderId = pr.orderId;
  if (!orderId) {
    const [order] = await tx
      .insert(wholesaleOrdersTable)
      .values({
        publicRef: "tmp",
        quotationId: pr.quotationId,
        paymentRequestId: pr.id,
        buyerId: pr.buyerId,
        sellerId: pr.sellerId,
        conversationId: pr.conversationId,
        status: nextStatus,
        totalMinor: pr.amountMinor,
        currency: pr.currency,
        fulfillmentMode: fulfillment.fulfillmentMode,
        listingCountry: fulfillment.listingCountry,
        shippingCity: fulfillment.shippingCity,
        shippingAddress: fulfillment.shippingAddress,
        paidAt: new Date(),
        receiptJson: JSON.stringify({
          paymentMethod: input.method,
          paidAt: new Date().toISOString(),
          amountMinor: pr.amountMinor,
          currency: pr.currency,
          fulfillmentMode: fulfillment.fulfillmentMode,
          listingCountry: fulfillment.listingCountry,
        }),
      })
      .returning();
    orderId = order.id;
    const publicRef = makeWholesalePublicRef("WO", order.id);
    await tx
      .update(wholesaleOrdersTable)
      .set({ publicRef })
      .where(eq(wholesaleOrdersTable.id, order.id));

    await tx.insert(wholesaleOrderEventsTable).values({
      orderId: order.id,
      actorId: input.actorId ?? null,
      fromStatus: "awaiting_payment",
      toStatus: nextStatus,
      note: `Paid via ${input.method} · ${fulfillment.fulfillmentMode}`,
    });
  } else {
    await tx
      .update(wholesaleOrdersTable)
      .set({
        status: nextStatus,
        paymentRequestId: pr.id,
        fulfillmentMode: fulfillment.fulfillmentMode,
        listingCountry: fulfillment.listingCountry,
        shippingCity: fulfillment.shippingCity ?? undefined,
        shippingAddress: fulfillment.shippingAddress ?? undefined,
        paidAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(wholesaleOrdersTable.id, orderId));
  }

  await tx
    .update(wholesalePaymentRequestsTable)
    .set({
      status: "paid",
      paymentMethodUsed: input.method,
      orderId,
      paidAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(wholesalePaymentRequestsTable.id, pr.id));

  await tx
    .update(wholesaleQuotationsTable)
    .set({
      status: "paid",
      paidAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(wholesaleQuotationsTable.id, pr.quotationId));

  return { ok: true, orderId: orderId! };
}

async function postPaymentChatSync(
  paymentRequestId: number,
  orderId: number,
  sellerId: number,
  conversationId: number | null,
  publicRef: string,
): Promise<void> {
  try {
    await syncPaymentCardInChat(paymentRequestId);
  } catch (err) {
    logger.warn({ err, paymentRequestId }, "Wholesale payment card chat sync failed");
  }

  if (!conversationId) return;
  try {
    const note = `Payment confirmed for ${publicRef}. Order #${orderId} is confirmed.`;
    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId,
        senderId: sellerId,
        content: note,
        messageType: "text",
        clientMessageId: `wholesale-paid-${paymentRequestId}`,
      })
      .onConflictDoNothing()
      .returning();
    if (msg) {
      await db
        .update(conversationsTable)
        .set({ lastMessage: note, lastMessageAt: msg.createdAt })
        .where(eq(conversationsTable.id, conversationId));
      emitNewMessage(conversationId, msg);
      emitConvUpdate(conversationId, { lastMessage: note });
    }
  } catch (err) {
    logger.warn({ err, paymentRequestId }, "Wholesale paid chat note failed");
  }
}

/**
 * Mark wholesale payment paid after Stripe webhook verification (or FM Card debit).
 * Never call from an unverified frontend success callback alone.
 * Inventory + order + payment status commit atomically in PostgreSQL.
 * Stripe money movement is external — reconciled via webhook amount + idempotent paid status.
 */
export async function markWholesalePaymentPaid(input: {
  paymentRequestId?: number;
  stripePaymentIntentId?: string;
  amountMinor: number;
  currency: string;
  method: "stripe" | "fm_card";
  actorId?: number | null;
}): Promise<{ ok: true; orderId: number } | { ok: false; error: string }> {
  const result = await db.transaction(async (tx) => {
    const [pr] = input.paymentRequestId
      ? await tx
          .select()
          .from(wholesalePaymentRequestsTable)
          .where(eq(wholesalePaymentRequestsTable.id, input.paymentRequestId))
          .for("update")
          .limit(1)
      : input.stripePaymentIntentId
        ? await tx
            .select()
            .from(wholesalePaymentRequestsTable)
            .where(eq(wholesalePaymentRequestsTable.stripePaymentIntentId, input.stripePaymentIntentId))
            .for("update")
            .limit(1)
        : [];

    if (!pr) return { ok: false as const, error: "Payment request not found" };

    if (input.stripePaymentIntentId && pr.stripePaymentIntentId !== input.stripePaymentIntentId) {
      return { ok: false as const, error: "Payment intent mismatch" };
    }
    if (pr.status === "paid" && pr.orderId) {
      return { ok: true as const, orderId: pr.orderId, replay: true as const };
    }
    const completed = await completeWholesalePaymentInTx(tx, {
      pr,
      amountMinor: input.amountMinor,
      currency: input.currency,
      method: input.method,
      actorId: input.actorId,
    });
    if (!completed.ok) return completed;
    return {
      ok: true as const,
      orderId: completed.orderId,
      paymentRequestId: pr.id,
      sellerId: pr.sellerId,
      conversationId: pr.conversationId,
      publicRef: pr.publicRef,
    };
  });

  if (!result.ok) return result;
  if ("replay" in result) return { ok: true, orderId: result.orderId };
  await postPaymentChatSync(
    result.paymentRequestId,
    result.orderId,
    result.sellerId,
    result.conversationId,
    result.publicRef,
  );
  await afterWholesalePaymentFulfillment(result.orderId);
  return { ok: true, orderId: result.orderId };
}

/**
 * FM Card (promo wallet) debit + order confirmation in ONE PostgreSQL transaction.
 * Never debits balance without recording the matching paid payment + order + inventory.
 * Website Haiti only — callers must enforce platform payment rules before invoking.
 */
export async function payWholesaleWithFmCard(input: {
  paymentRequestId: number;
  buyerId: number;
}): Promise<{ ok: true; orderId: number } | { ok: false; status: number; error: string; code?: string }> {
  try {
    const result = await db.transaction(async (tx) => {
      const [pr] = await tx
        .select()
        .from(wholesalePaymentRequestsTable)
        .where(eq(wholesalePaymentRequestsTable.id, input.paymentRequestId))
        .for("update")
        .limit(1);

      if (!pr) {
        throw Object.assign(new Error("NOT_FOUND"), { code: "NOT_FOUND", http: 404 });
      }
      if (pr.buyerId !== input.buyerId) {
        throw Object.assign(new Error("FORBIDDEN"), { code: "FORBIDDEN", http: 403 });
      }
      if (pr.status === "paid") {
        return {
          ok: true as const,
          orderId: pr.orderId || 0,
          paymentRequestId: pr.id,
          sellerId: pr.sellerId,
          conversationId: pr.conversationId,
          publicRef: pr.publicRef,
          alreadyPaid: true,
        };
      }
      if (pr.status !== "pending") {
        throw Object.assign(new Error(`Payment request is ${pr.status}`), {
          code: "CONFLICT",
          http: 409,
        });
      }
      if (String(pr.currency || "").toUpperCase() !== "USD") {
        throw Object.assign(new Error("FM Card can only pay USD quotes"), {
          code: "FM_CARD_USD_ONLY",
          http: 400,
        });
      }

      const payout = await prepareModulePayout(tx, "wholesale", pr.id, pr.amountMinor, pr.currency);
      if (payout && payout.route !== "fm_wallet") throw Object.assign(new Error("FM Card cannot fund a foreign payout"),{http:409,code:"FM_CARD_SELLER_COUNTRY"});
      const amountUsd = moneyFromMinor(pr.amountMinor);

      const [wallet] = await tx
        .select()
        .from(promoWalletTable)
        .where(eq(promoWalletTable.userId, input.buyerId))
        .for("update")
        .limit(1);

      if (!wallet || Number(wallet.balanceUsd) < amountUsd) {
        throw Object.assign(new Error("INSUFFICIENT_FUNDS"), {
          code: "INSUFFICIENT_FUNDS",
          http: 400,
        });
      }

      const [debited] = await tx
        .update(promoWalletTable)
        .set({
          balanceUsd: sql`${promoWalletTable.balanceUsd} - ${amountUsd}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(promoWalletTable.userId, input.buyerId),
            sql`${promoWalletTable.balanceUsd} >= ${amountUsd}`,
          ),
        )
        .returning({ id: promoWalletTable.id, balanceUsd: promoWalletTable.balanceUsd });

      if (!debited) {
        throw Object.assign(new Error("INSUFFICIENT_FUNDS"), {
          code: "INSUFFICIENT_FUNDS",
          http: 400,
        });
      }

      await tx.insert(walletTransactionsTable).values({
        userId: input.buyerId,
        type: "wholesale_fm_card_debit",
        amountUsd: -amountUsd,
        status: "completed",
        paymentRef: pr.publicRef,
        note: `Wholesale payment ${pr.publicRef}`,
      });

      await storeModulePayout(tx, payout, "fm_card", pr.publicRef);
      const completed = await completeWholesalePaymentInTx(tx, {
        pr,
        amountMinor: pr.amountMinor,
        currency: pr.currency,
        method: "fm_card",
        actorId: input.buyerId,
      });

      if (!completed.ok) {
        // Throwing rolls back wallet debit + ledger + any partial inventory.
        throw Object.assign(new Error(completed.error), {
          code: "PAYMENT_COMPLETE_FAILED",
          http: 409,
        });
      }

      return {
        ok: true as const,
        orderId: completed.orderId,
        paymentRequestId: pr.id,
        sellerId: pr.sellerId,
        conversationId: pr.conversationId,
        publicRef: pr.publicRef,
        alreadyPaid: false,
      };
    });

    if (!result.alreadyPaid) {
      await postPaymentChatSync(
        result.paymentRequestId,
        result.orderId,
        result.sellerId,
        result.conversationId,
        result.publicRef,
      );
      await afterWholesalePaymentFulfillment(result.orderId);
    }
    return { ok: true, orderId: result.orderId };
  } catch (err: unknown) {
    const e = err as { code?: string; http?: number; message?: string };
    if (e?.code === "FM_CARD_USD_ONLY") {
      return {
        ok: false,
        status: 400,
        error: "FM Card can only pay USD quotes",
        code: "FM_CARD_USD_ONLY",
      };
    }
    if (e?.code === "INSUFFICIENT_FUNDS" || String(e?.message).includes("INSUFFICIENT_FUNDS")) {
      return {
        ok: false,
        status: 400,
        error: "Insufficient FM Card balance",
        code: "INSUFFICIENT_FUNDS",
      };
    }
    if (e?.code === "NOT_FOUND") {
      return { ok: false, status: 404, error: "Payment request not found", code: "NOT_FOUND" };
    }
    if (e?.code === "FORBIDDEN") {
      return { ok: false, status: 403, error: "Not allowed", code: "FORBIDDEN" };
    }
    if (e?.http === 409) {
      return {
        ok: false,
        status: 409,
        error: e.message || "Payment could not be completed",
        code: e.code || "CONFLICT",
      };
    }
    throw err;
  }
}

async function findWholesalePaymentRequest(piId: string, paymentRequestId?: string | number | null) {
  const id = Number(paymentRequestId);
  const [byIntent] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(eq(wholesalePaymentRequestsTable.stripePaymentIntentId, piId))
    .limit(1);
  if (byIntent) return byIntent;
  if (!Number.isInteger(id) || id <= 0) return null;
  const [byId] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(eq(wholesalePaymentRequestsTable.id, id))
    .limit(1);
  return byId ?? null;
}

async function refundWholesaleStripeCharge(input: {
  paymentRequestId: number;
  paymentIntentId: string;
  reason: string;
  buyerId: number;
  sellerId: number;
  conversationId: number | null;
  publicRef: string;
}): Promise<void> {
  const existing = await db.execute(sql`
    SELECT refund_id FROM wholesale_payment_refunds
    WHERE payment_intent_id = ${input.paymentIntentId}
    LIMIT 1
  `);
  const existingRows = Array.isArray((existing as unknown as { rows?: Array<{ refund_id: string }> }).rows)
    ? (existing as unknown as { rows: Array<{ refund_id: string }> }).rows
    : [];
  if (existingRows[0]?.refund_id && existingRows[0].refund_id !== "pending") return;

  const claimed = await db.execute(sql`
    INSERT INTO wholesale_payment_refunds (payment_intent_id, payment_request_id, refund_id, reason)
    VALUES (${input.paymentIntentId}, ${input.paymentRequestId}, 'pending', ${input.reason})
    ON CONFLICT (payment_intent_id) DO NOTHING
    RETURNING payment_intent_id
  `);
  const claimedRows = Array.isArray((claimed as unknown as { rows?: unknown[] }).rows)
    ? (claimed as unknown as { rows: unknown[] }).rows
    : [];
  if (!claimedRows.length && existingRows[0]?.refund_id !== "pending") {
    const again = await db.execute(sql`
      SELECT refund_id FROM wholesale_payment_refunds WHERE payment_intent_id = ${input.paymentIntentId} LIMIT 1
    `);
    const againRows = Array.isArray((again as unknown as { rows?: Array<{ refund_id: string }> }).rows)
      ? (again as unknown as { rows: Array<{ refund_id: string }> }).rows
      : [];
    if (againRows[0]?.refund_id && againRows[0].refund_id !== "pending") return;
    if (!againRows.length) return;
  }

  try {
    const stripe = await getStripeClient();
    const refund = await stripe.refunds.create(
      { payment_intent: input.paymentIntentId },
      { idempotencyKey: `wholesale-refund-${input.paymentRequestId}-${input.paymentIntentId}` },
    );
    if (refund.status === "failed" || refund.status === "canceled") {
      throw new Error("Stripe rejected the wholesale refund");
    }
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        UPDATE wholesale_payment_refunds
        SET refund_id = ${refund.id}
        WHERE payment_intent_id = ${input.paymentIntentId}
      `);
      await tx
        .update(wholesalePaymentRequestsTable)
        .set({
          refundId: refund.id,
          refundedAt: new Date(),
          refundReason: input.reason,
          updatedAt: new Date(),
        })
        .where(eq(wholesalePaymentRequestsTable.id, input.paymentRequestId));
    });
    logger.error({
      paymentRequestId: input.paymentRequestId,
      paymentIntentId: input.paymentIntentId,
      refundId: refund.id,
      reason: input.reason,
    }, "Wholesale Stripe charge refunded; admin review required");
  } catch (err) {
    // Keep the pending refund claim. On webhook retry the charge must be
    // refunded (using the same idempotency key), not applied to an order.
    logger.error({
      err,
      paymentRequestId: input.paymentRequestId,
      paymentIntentId: input.paymentIntentId,
      reason: input.reason,
    }, "Wholesale Stripe refund failed; admin review required");
    throw err;
  }

  if (!input.conversationId) return;
  const note = `Payment ${input.publicRef} was refunded (${input.reason}). Buyer and seller: this charge was returned.`;
  try {
    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId: input.conversationId,
        senderId: input.sellerId,
        content: note,
        messageType: "text",
        clientMessageId: `wholesale-refund-${input.paymentRequestId}-${input.paymentIntentId}`,
      })
      .onConflictDoNothing()
      .returning();
    if (msg) {
      await db
        .update(conversationsTable)
        .set({ lastMessage: note, lastMessageAt: msg.createdAt })
        .where(eq(conversationsTable.id, input.conversationId));
      emitNewMessage(input.conversationId, msg);
      emitConvUpdate(input.conversationId, { lastMessage: note });
    }
  } catch (err) {
    logger.warn({ err, paymentRequestId: input.paymentRequestId }, "Wholesale refund chat note failed");
  }
}

export async function markWholesalePaymentPaidFromStripe(
  piId: string,
  amountReceived: number,
  currency: string,
  paymentRequestId?: string | number | null,
): Promise<void> {
  const current = await findWholesalePaymentRequest(piId, paymentRequestId);
  if (current) {
    const prior = await db.execute(sql`
      SELECT refund_id, reason FROM wholesale_payment_refunds
      WHERE payment_intent_id = ${piId}
      LIMIT 1
    `);
    const refund = (prior.rows as Array<{ refund_id: string; reason: string | null }>)[0];
    if (refund) {
      if (refund.refund_id === "pending") {
        await refundWholesaleStripeCharge({
          paymentRequestId: current.id,
          paymentIntentId: piId,
          reason: refund.reason || "payment_not_applied",
          buyerId: current.buyerId,
          sellerId: current.sellerId,
          conversationId: current.conversationId,
          publicRef: current.publicRef,
        });
      }
      return;
    }
  }
  if (current?.status === "paid") {
    const sameStripeCharge =
      current.paymentMethodUsed === "stripe" &&
      (!current.stripePaymentIntentId || current.stripePaymentIntentId === piId);
    if (sameStripeCharge) return;
    await refundWholesaleStripeCharge({
      paymentRequestId: current.id,
      paymentIntentId: piId,
      reason: "duplicate_charge",
      buyerId: current.buyerId,
      sellerId: current.sellerId,
      conversationId: current.conversationId,
      publicRef: current.publicRef,
    });
    return;
  }

  const result = await markWholesalePaymentPaid({
    paymentRequestId: current?.id,
    stripePaymentIntentId: current ? undefined : piId,
    amountMinor: amountReceived,
    currency,
    method: "stripe",
  });
  if (result.ok) return;

  const failed = current ?? await findWholesalePaymentRequest(piId, paymentRequestId);
  if (!failed) {
    logger.error({ paymentIntentId: piId, error: result.error }, "Wholesale Stripe payment could not be applied");
    return;
  }
  if (failed.status === "paid") return;
  await refundWholesaleStripeCharge({
    paymentRequestId: failed.id,
    paymentIntentId: piId,
    reason: result.error === "INSUFFICIENT_WHOLESALE_STOCK" ? "out_of_stock" : "payment_not_applied",
    buyerId: failed.buyerId,
    sellerId: failed.sellerId,
    conversationId: failed.conversationId,
    publicRef: failed.publicRef,
  });
}
