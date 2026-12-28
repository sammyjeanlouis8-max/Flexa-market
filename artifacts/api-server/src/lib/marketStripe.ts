import {sendNewOrderAlertsForSeller} from "./expo-push";
/**
 * Flexa Market core Stripe PaymentIntent helpers.
 * flexaModule:"market" — physical listing purchases for native PaymentSheet.
 * Settlement reuses listing checkout stock/order activation (ready_to_ship).
 */
import { and, eq, sql } from "drizzle-orm";
import { db, listingsTable, notificationsTable, transactionsTable, usersTable } from "@workspace/db";
import type Stripe from "stripe";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import { decrementStock, parseCheckoutQuantity } from "./listingCheckoutOrder";

export async function recordListingPaymentIntent(
  paymentIntentId: string,
  order: typeof transactionsTable.$inferInsert,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${paymentIntentId}, 0))`);
    const [existing] = await tx
      .select({ id: transactionsTable.id })
      .from(transactionsTable)
      .where(eq(transactionsTable.stripePaymentIntentId, paymentIntentId))
      .limit(1);
    if (existing) return existing.id;
    const [created] = await tx.insert(transactionsTable).values({
      ...order,
      stripePaymentIntentId: paymentIntentId,
    }).returning({ id: transactionsTable.id });
    return created!.id;
  });
}

/** Settle a pending market listing purchase from a succeeded PaymentIntent. */
export async function settleListingPaymentIntent(
  orderId: number,
  listingId: number | null,
  pi: Pick<Stripe.PaymentIntent, "id" | "amount" | "amount_received" | "currency" | "status" | "metadata">,
) {
  const quantity = parseCheckoutQuantity(pi.metadata?.quantity);
  const amountCents = pi.amount_received || pi.amount || 0;
  return db.transaction(async (tx) => {
    if (listingId) {
      const [listing] = await tx
        .select()
        .from(listingsTable)
        .where(eq(listingsTable.id, listingId))
        .for("update");
      if (
        listing &&
        listing.stockQuantity !== null &&
        listing.stockQuantity !== undefined &&
        listing.stockQuantity < quantity
      ) {
        throw new Error("INSUFFICIENT_STOCK_AT_SETTLE");
      }
    }

    const [paid] = await tx
      .update(transactionsTable)
      .set({
        paymentStatus: "completed",
        orderStatus: "ready_to_ship",
        stripePaymentIntentId: pi.id,
        paymentRef: pi.id,
        stripeVerifiedAmountCents: amountCents,
        stripeVerifiedStatus: pi.status === "succeeded" ? "paid" : pi.status,
        stripeVerifiedCurrency: (pi.currency ?? "usd").toUpperCase(),
        stripeVerifiedAt: new Date(),
      })
      .where(
        and(
          eq(transactionsTable.id, orderId),
          eq(transactionsTable.paymentStatus, "pending"),
        ),
      )
      .returning();

    if (paid && listingId) {
      const [listing] = await tx
        .select()
        .from(listingsTable)
        .where(eq(listingsTable.id, listingId))
        .for("update");
      if (listing) {
        await tx
          .update(listingsTable)
          .set(decrementStock(listing, quantity))
          .where(eq(listingsTable.id, listingId));
      }
    }
    return paid;
  });
}

/** Create or reuse a Stripe PaymentIntent for a market listing purchase. */
export async function createMarketPaymentIntent(input: {
  amountMinor: number;
  currency: string;
  buyerId: number;
  sellerId: number;
  listingId: number;
  quantity?: number;
  metadata?: Record<string, string>;
  idempotencyKey?: string | null;
  customerId?: string | null;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null }> {
  try {
    const stripe = await getStripeClient();
    const quantity = Math.max(1, Math.floor(input.quantity || 1));
    const pi = await stripe.paymentIntents.create(
      {
        amount: input.amountMinor,
        currency: input.currency.toLowerCase(),
        ...(input.customerId ? { customer: input.customerId } : {}),
        metadata: {
          flexaModule: "market",
          listingId: String(input.listingId),
          buyerUserId: String(input.buyerId),
          sellerUserId: String(input.sellerId),
          quantity: String(quantity),
          ...(input.metadata || {}),
        },
        automatic_payment_methods: { enabled: true },
      },
      input.idempotencyKey
        ? { idempotencyKey: `market-listing-${input.idempotencyKey}` }
        : undefined,
    );
    return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
  } catch (err) {
    logger.warn({ err, listingId: input.listingId }, "Market PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null };
  }
}

/**
 * Webhook settle for market PaymentIntents (flexaModule:"market").
 * Activates the pending order via settleListingPaymentIntent.
 */
export async function markMarketOrderPaidFromStripe(
  pi: Stripe.PaymentIntent,
): Promise<void> {
  if (pi.metadata?.flexaModule !== "market") return;

  const listingId = pi.metadata?.listingId ? Number(pi.metadata.listingId) : null;
  const [pending] = await db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.stripePaymentIntentId, pi.id))
    .orderBy(transactionsTable.id)
    .limit(1);

  if (!pending) {
    logger.warn({ piId: pi.id }, "Market PI succeeded but pending transaction missing");
    return;
  }

  if (pending.paymentStatus === "completed" || pending.orderStatus === "ready_to_ship") {
    return;
  }

  const providerAmountCents = pi.amount_received || pi.amount || 0;
  const expectedAmountCents = Math.round((pending.buyerTotal ?? pending.amount) * 100);
  const providerCurrency = (pi.currency ?? "").toUpperCase();
  const expectedCurrency = (pending.currency || "USD").toUpperCase();

  if (providerAmountCents !== expectedAmountCents || providerCurrency !== expectedCurrency) {
    await db
      .update(transactionsTable)
      .set({
        paymentStatus: "amount_mismatch",
        stripePaymentIntentId: pi.id,
        stripeVerifiedAmountCents: providerAmountCents,
        stripeVerifiedStatus: pi.status,
        stripeVerifiedCurrency: providerCurrency,
        stripeVerifiedAt: new Date(),
        settlementError: `Stripe mismatch: expected ${expectedAmountCents} ${expectedCurrency}, provider reported ${providerAmountCents} ${providerCurrency}`,
      })
      .where(eq(transactionsTable.id, pending.id));
    logger.error(
      { piId: pi.id, expectedAmountCents, providerAmountCents, expectedCurrency, providerCurrency },
      "Market PI order blocked: amount or currency mismatch",
    );
    return;
  }

  const updatedTx = await settleListingPaymentIntent(
    pending.id,
    listingId ?? pending.listingId,
    pi,
  );
  if (!updatedTx) return;

  const buyerUserId = pi.metadata?.buyerUserId
    ? Number(pi.metadata.buyerUserId)
    : pending.userId;
  const sellerUserId = pi.metadata?.sellerUserId
    ? Number(pi.metadata.sellerUserId)
    : pending.sellerUserId;

  if (buyerUserId) {
    await db
      .insert(notificationsTable)
      .values({
        userId: buyerUserId,
        actorId: sellerUserId ?? buyerUserId,
        type: "order_confirmed",
        listingId: listingId ?? undefined,
        referenceId: updatedTx.id,
      })
      .catch(() => {});
  }
  if (sellerUserId) {
    void sendNewOrderAlertsForSeller(sellerUserId,{title:"Flexa Market",body:"Ou resevwa yon nouvo kòmann.",data:{url:"/orders/"+updatedTx.id},channelId:"orders",priority:"high",sound:"default"});
    await db
      .insert(notificationsTable)
      .values({
        userId: sellerUserId,
        actorId: buyerUserId ?? sellerUserId,
        type: "new_order",
        listingId: listingId ?? undefined,
        referenceId: updatedTx.id,
      })
      .catch(() => {});
  }

  // Referral commission: 5% of platform net revenue; one per referred user.
  if (buyerUserId && updatedTx.id) {
    try {
      const purchaseAmount = Number(updatedTx.amount) || 0;
      const platformRevenue = Number(updatedTx.commissionAmount) || 0;
      if (platformRevenue > 0) {
        const { awardReferralCommission } = await import("./referralCommissions");
        const [buyer] = await db
          .select({ referredByUserId: usersTable.referredByUserId })
          .from(usersTable)
          .where(eq(usersTable.id, buyerUserId))
          .limit(1);
        if (buyer?.referredByUserId) {
          await awardReferralCommission({
            referrerUserId: buyer.referredByUserId,
            referredUserId: buyerUserId,
            transactionId: updatedTx.id,
            platformRevenueAmount: platformRevenue,
            purchaseAmount,
            currency: updatedTx.currency || "USD",
            sourceType: "purchase",
          });
        }
        if (updatedTx.sellerUserId) {
          const [seller] = await db
            .select({ referredByUserId: usersTable.referredByUserId })
            .from(usersTable)
            .where(eq(usersTable.id, updatedTx.sellerUserId))
            .limit(1);
          if (seller?.referredByUserId) {
            await awardReferralCommission({
              referrerUserId: seller.referredByUserId,
              referredUserId: updatedTx.sellerUserId,
              transactionId: updatedTx.id,
              platformRevenueAmount: platformRevenue,
              purchaseAmount,
              currency: updatedTx.currency || "USD",
              sourceType: "sale",
            });
          }
        }
      }
    } catch (err) {
      logger.error({ err, orderId: updatedTx.id }, "Market referral commission award failed (non-fatal)");
    }
  }

  logger.info(
    { piId: pi.id, listingId, orderId: updatedTx.id },
    "Market PaymentIntent settled — order ready_to_ship",
  );
}

export async function markMarketOrderPaymentFailed(piId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.stripePaymentIntentId, piId))
      .for("update");
    if (!locked || locked.paymentStatus === "completed") return;
    await tx
      .update(transactionsTable)
      .set({
        paymentStatus: "failed",
        stripeVerifiedStatus: "failed",
        stripeVerifiedAt: new Date(),
      })
      .where(eq(transactionsTable.id, locked.id));
  });
}
