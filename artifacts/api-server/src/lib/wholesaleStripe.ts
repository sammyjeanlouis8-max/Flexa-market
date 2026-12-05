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
  WHOLESALE_PAYMENT_MESSAGE_TYPE,
  serializeWholesalePaymentCard,
  wholesalePaymentCardPreview,
  wholesalePaymentClientMessageId,
  type WholesalePaymentCardPayload,
} from "./wholesaleQuoteChat";
import { makeWholesalePublicRef } from "./wholesalePricing";
import { emitConvUpdate, emitNewMessage } from "./socketServer";

/**
 * Create a Stripe PaymentIntent for a wholesale payment request.
 * Does NOT attach transfer_data / Connect destination — seller settlement
 * requires verified Stripe Connect eligibility, which is reported separately.
 */
export async function createWholesalePaymentIntent(input: {
  paymentRequestId: number;
  amountMinor: number;
  currency: string;
  buyerId: number;
  sellerId: number;
  quotationId: number;
  idempotencyKey?: string | null;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null; connectReady: boolean }> {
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

  try {
    const stripe = await getStripeClient();
    const pi = await stripe.paymentIntents.create(
      {
        amount: input.amountMinor,
        currency: input.currency.toLowerCase(),
        metadata: {
          flexaModule: "wholesale",
          wholesalePaymentRequestId: String(input.paymentRequestId),
          wholesaleQuotationId: String(input.quotationId),
          buyerId: String(input.buyerId),
          sellerId: String(input.sellerId),
          connectReady: connectReady ? "1" : "0",
        },
        automatic_payment_methods: { enabled: true },
      },
      input.idempotencyKey
        ? { idempotencyKey: `wholesale-pay-${input.idempotencyKey}` }
        : undefined,
    );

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
    };
  } catch (err) {
    logger.warn({ err, paymentRequestId: input.paymentRequestId }, "Wholesale PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null, connectReady };
  }
}

async function reserveInventoryForQuotation(quotationId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const items = await db
    .select()
    .from(wholesaleQuotationItemsTable)
    .where(eq(wholesaleQuotationItemsTable.quotationId, quotationId));

  for (const item of items) {
    if (!item.productId) continue;
    const [product] = await db
      .select()
      .from(wholesaleProductsTable)
      .where(eq(wholesaleProductsTable.id, item.productId))
      .limit(1);
    if (!product) {
      return { ok: false, error: `Product missing for quotation item ${item.id}` };
    }
    if (product.stockQuantity < item.quantity) {
      return {
        ok: false,
        error: `Insufficient inventory for "${product.title}" (need ${item.quantity}, have ${product.stockQuantity})`,
      };
    }
  }

  for (const item of items) {
    if (!item.productId) continue;
    const [updated] = await db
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

    // Keep per-depot inventory in sync when the product is bound to a warehouse.
    if (updated.warehouseId) {
      await db
        .update(wholesaleInventoryTable)
        .set({
          stockQuantity: sql`GREATEST(0, ${wholesaleInventoryTable.stockQuantity} - ${item.quantity})`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(wholesaleInventoryTable.warehouseId, updated.warehouseId),
            eq(wholesaleInventoryTable.productId, item.productId),
          ),
        );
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
  return Math.round((Number(minor) || 0)) / 100;
}

/**
 * Mark wholesale payment paid after Stripe webhook verification (or FM Card debit).
 * Never call from an unverified frontend success callback alone.
 */
export async function markWholesalePaymentPaid(input: {
  paymentRequestId?: number;
  stripePaymentIntentId?: string;
  amountMinor: number;
  currency: string;
  method: "stripe" | "fm_card";
  actorId?: number | null;
}): Promise<{ ok: true; orderId: number } | { ok: false; error: string }> {
  const [pr] = input.paymentRequestId
    ? await db
        .select()
        .from(wholesalePaymentRequestsTable)
        .where(eq(wholesalePaymentRequestsTable.id, input.paymentRequestId))
        .limit(1)
    : input.stripePaymentIntentId
      ? await db
          .select()
          .from(wholesalePaymentRequestsTable)
          .where(eq(wholesalePaymentRequestsTable.stripePaymentIntentId, input.stripePaymentIntentId))
          .limit(1)
      : [];

  if (!pr) return { ok: false, error: "Payment request not found" };
  if (pr.status === "paid") {
    return { ok: true, orderId: pr.orderId || 0 };
  }
  if (pr.status !== "pending") {
    return { ok: false, error: `Payment request status is ${pr.status}` };
  }
  if (pr.amountMinor !== input.amountMinor) {
    logger.error(
      { expected: pr.amountMinor, got: input.amountMinor, id: pr.id },
      "Wholesale payment amount mismatch",
    );
    await db
      .update(wholesalePaymentRequestsTable)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(wholesalePaymentRequestsTable.id, pr.id));
    return { ok: false, error: "Payment amount mismatch" };
  }

  const inventory = await reserveInventoryForQuotation(pr.quotationId);
  if (!inventory.ok) {
    await db
      .update(wholesalePaymentRequestsTable)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(wholesalePaymentRequestsTable.id, pr.id));
    return inventory;
  }

  let orderId = pr.orderId;
  if (!orderId) {
    const [order] = await db
      .insert(wholesaleOrdersTable)
      .values({
        publicRef: "tmp",
        quotationId: pr.quotationId,
        paymentRequestId: pr.id,
        buyerId: pr.buyerId,
        sellerId: pr.sellerId,
        conversationId: pr.conversationId,
        status: "payment_confirmed",
        totalMinor: pr.amountMinor,
        currency: pr.currency,
        receiptJson: JSON.stringify({
          paymentMethod: input.method,
          paidAt: new Date().toISOString(),
          amountMinor: pr.amountMinor,
          currency: pr.currency,
        }),
      })
      .returning();
    orderId = order.id;
    const publicRef = makeWholesalePublicRef("WO", order.id);
    await db
      .update(wholesaleOrdersTable)
      .set({ publicRef })
      .where(eq(wholesaleOrdersTable.id, order.id));

    await db.insert(wholesaleOrderEventsTable).values({
      orderId: order.id,
      actorId: input.actorId ?? null,
      fromStatus: "awaiting_payment",
      toStatus: "payment_confirmed",
      note: `Paid via ${input.method}`,
    });
  } else {
    await db
      .update(wholesaleOrdersTable)
      .set({
        status: "payment_confirmed",
        paymentRequestId: pr.id,
        updatedAt: new Date(),
      })
      .where(eq(wholesaleOrdersTable.id, orderId));
  }

  await db
    .update(wholesalePaymentRequestsTable)
    .set({
      status: "paid",
      paymentMethodUsed: input.method,
      orderId,
      paidAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(wholesalePaymentRequestsTable.id, pr.id));

  await db
    .update(wholesaleQuotationsTable)
    .set({
      status: "paid",
      paidAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(wholesaleQuotationsTable.id, pr.quotationId));

  await syncPaymentCardInChat(pr.id);

  if (pr.conversationId) {
    const note = `Payment confirmed for ${pr.publicRef}. Order #${orderId} is confirmed.`;
    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId: pr.conversationId,
        senderId: pr.sellerId,
        content: note,
        messageType: "text",
        clientMessageId: `wholesale-paid-${pr.id}`,
      })
      .onConflictDoNothing()
      .returning();
    if (msg) {
      await db
        .update(conversationsTable)
        .set({ lastMessage: note, lastMessageAt: msg.createdAt })
        .where(eq(conversationsTable.id, pr.conversationId));
      emitNewMessage(pr.conversationId, msg);
      emitConvUpdate(pr.conversationId, { lastMessage: note });
    }
  }

  return { ok: true, orderId: orderId! };
}

export async function payWholesaleWithFmCard(input: {
  paymentRequestId: number;
  buyerId: number;
}): Promise<{ ok: true; orderId: number } | { ok: false; status: number; error: string; code?: string }> {
  const [pr] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(eq(wholesalePaymentRequestsTable.id, input.paymentRequestId))
    .limit(1);
  if (!pr) return { ok: false, status: 404, error: "Payment request not found" };
  if (pr.buyerId !== input.buyerId) {
    return { ok: false, status: 403, error: "Not allowed", code: "FORBIDDEN" };
  }
  if (pr.status === "paid") return { ok: true, orderId: pr.orderId || 0 };
  if (pr.status !== "pending") {
    return { ok: false, status: 409, error: `Payment request is ${pr.status}` };
  }

  const amountUsd = moneyFromMinor(pr.amountMinor);
  try {
    await db.transaction(async (tx) => {
      const [wallet] = await tx
        .select()
        .from(promoWalletTable)
        .where(eq(promoWalletTable.userId, input.buyerId))
        .limit(1);
      if (!wallet || Number(wallet.balanceUsd) < amountUsd) {
        throw Object.assign(new Error("INSUFFICIENT_FUNDS"), { code: "INSUFFICIENT_FUNDS" });
      }
      await tx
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
        );
      await tx.insert(walletTransactionsTable).values({
        userId: input.buyerId,
        type: "wholesale_fm_card_debit",
        amountUsd: -amountUsd,
        status: "completed",
        paymentRef: pr.publicRef,
        note: `Wholesale payment ${pr.publicRef}`,
      });
    });
  } catch (err: any) {
    if (err?.code === "INSUFFICIENT_FUNDS" || String(err?.message).includes("INSUFFICIENT_FUNDS")) {
      return {
        ok: false,
        status: 400,
        error: "Insufficient FM Card balance",
        code: "INSUFFICIENT_FUNDS",
      };
    }
    throw err;
  }

  const paid = await markWholesalePaymentPaid({
    paymentRequestId: pr.id,
    amountMinor: pr.amountMinor,
    currency: pr.currency,
    method: "fm_card",
    actorId: input.buyerId,
  });
  if (!paid.ok) return { ok: false, status: 409, error: paid.error };
  return { ok: true, orderId: paid.orderId };
}

export async function markWholesalePaymentPaidFromStripe(
  piId: string,
  amountReceived: number,
  currency: string,
): Promise<void> {
  await markWholesalePaymentPaid({
    stripePaymentIntentId: piId,
    amountMinor: amountReceived,
    currency,
    method: "stripe",
  });
}
