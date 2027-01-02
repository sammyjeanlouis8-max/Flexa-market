import { prepareModulePayout, storeModulePayout } from "./moduleSellerSettlement";
import { modulePayoutMetadata } from "./moduleSellerPayoutPolicy";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  autopartsOrdersTable,
  autopartsAdminAuditLogsTable,
  autopartsListingsTable,
  autopartsStoresTable,
  deliveriesTable,
} from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { safeNotify } from "./safeNotify";
import { logger } from "./logger";
import { snapshotModuleLivrezonFees } from "./moduleLivrezonFees";

export function isAutopartsHaitiCountry(country: string | null | undefined): boolean {
  const c = String(country || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return c === "haiti" || c === "ht";
}

/** Resolve buyer-facing fulfillmentMode (pickup|delivery) → stored mode. */
export function resolveAutopartsFulfillmentMode(
  requested: string | null | undefined,
  listingCountry: string | null | undefined,
): "pickup" | "livrezon" | "carrier" {
  const mode = String(requested || "pickup").trim().toLowerCase();
  if (mode === "pickup") return "pickup";
  // delivery (or any non-pickup) → Haiti Livrezon only; else seller carrier
  if (isAutopartsHaitiCountry(listingCountry)) return "livrezon";
  return "carrier";
}

/** A live intent reserves its units until Stripe confirms cancellation or payment. */
export async function reservedAutopartsUnits(tx: Pick<typeof db, "select">, listingId: number) {
  const o = autopartsOrdersTable;
  const [row] = await tx.select({ units: sql<number>`coalesce(sum(${o.quantity}), 0)::int` })
    .from(o).where(and(eq(o.listingId, listingId), sql`${o.stripePaymentIntentId} is not null`,
      inArray(o.paymentStatus, ["unpaid", "failed", "processing"])));
  return Number(row.units);
}

// Reclaim abandoned checkouts on demand. Never release processing or successful intents on a timer.
async function expireAutopartsHolds(listingId: number, stripe: Awaited<ReturnType<typeof getStripeClient>>) {
  const o = autopartsOrdersTable;
  let cursor = 0;
  const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
  for (;;) {
    // Keyset pagination keeps still-processing rows from starving later reservations.
    const stale = await db.select({ id: o.id, intent: o.stripePaymentIntentId }).from(o)
      .where(and(eq(o.listingId, listingId), sql`${o.id} > ${cursor}`,
        sql`${o.stripePaymentIntentId} is not null and ${o.updatedAt} < ${cutoff}::timestamptz`,
        inArray(o.paymentStatus, ["unpaid", "failed", "processing"]))).orderBy(o.id).limit(8);
    if (!stale.length) break;
    cursor = Number(stale[stale.length - 1].id);
    await Promise.all(stale.map(async (candidate) => {
      const piId = candidate.intent!;
      try {
        const pi = await stripe.paymentIntents.retrieve(piId);
        if (pi.status === "succeeded") {
          await markAutopartsOrderPaidFromStripe(pi.id, pi.amount_received, pi.currency);
          return;
        }
        if (pi.status !== "canceled" && !["requires_payment_method", "requires_confirmation", "requires_action"].includes(pi.status)) return;
        await db.transaction(async (tx) => {
          const [current] = await tx.select().from(o).where(and(eq(o.id, candidate.id),
            eq(o.stripePaymentIntentId, piId), inArray(o.paymentStatus, ["unpaid", "failed", "processing"]),
            sql`${o.updatedAt} < now() - interval '30 minutes'`)).for("update");
          if (!current) return;
          if (pi.status !== "canceled") {
            const canceled = await stripe.paymentIntents.cancel(piId, { cancellation_reason: "abandoned" });
            if (canceled.status !== "canceled") return;
          }
          await tx.update(o).set({ paymentStatus: "canceled", updatedAt: new Date() }).where(eq(o.id, current.id));
        });
      } catch (err) {
        logger.warn({ err, orderId: candidate.id }, "Retaining unresolved Auto Parts reservation");
      }
    }));
    if (stale.length < 8) break;
  }
}

/** Caller holds the order lock. Refuse to replace a payment with an uncertain outcome. */
export async function cancelReplacedAutopartsIntent(piId: string): Promise<boolean> {
  const stripe = await getStripeClient();
  const pi = await stripe.paymentIntents.retrieve(piId);
  if (pi.status === "canceled") return true;
  if (!["requires_payment_method", "requires_confirmation", "requires_action"].includes(pi.status)) return false;
  const canceled = await stripe.paymentIntents.cancel(piId, { cancellation_reason: "requested_by_customer" });
  return canceled.status === "canceled";
}

export async function createAutopartsPaymentIntent(input: {
  orderId: number;
  amountMinor: number;
  currency: string;
  buyerId: number;
  sellerId: number;
  storeId: number;
  listingId: number;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null; error?: string }> {
  const o = autopartsOrdersTable;
  const blocked = (error: string) => ({ error, clientSecret: null, paymentIntentId: null });
  try {
    const stripe = await getStripeClient();
    await expireAutopartsHolds(input.listingId, stripe);
    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(o).where(eq(o.id, input.orderId)).for("update");
      if (!order || order.buyerId !== input.buyerId || order.listingId !== input.listingId) return blocked("ORDER_UNAVAILABLE");
      if (order.paymentStatus === "paid") return { clientSecret: null, paymentIntentId: order.stripePaymentIntentId };
      if (order.status !== "awaiting_payment" || order.paymentStatus === "refunded" || order.totalMinor <= 0) {
        return blocked("ORDER_NOT_PAYABLE");
      }
      const prior = order.stripePaymentIntentId
        ? await stripe.paymentIntents.retrieve(order.stripePaymentIntentId)
        : null;
      // Always reconcile a charge that already succeeded. For any new payment
      // or secret reuse, hold a shared store lock until the order update commits.
      if (prior?.status === "succeeded") return { settled: prior };
      const [store] = await tx.select().from(autopartsStoresTable)
        .where(eq(autopartsStoresTable.id, order.storeId)).for("share");
      if (!store || store.status !== "approved" || store.ownerId !== order.sellerId) {
        return blocked("STORE_UNAVAILABLE");
      }
      if (prior && prior.status !== "canceled") {
        if (!["requires_payment_method", "requires_confirmation", "requires_action"].includes(prior.status)) {
          return blocked("PAYMENT_PENDING");
        }
        if (prior.amount !== order.totalMinor || prior.currency !== order.currency.toLowerCase()) {
          return blocked("PAYMENT_MISMATCH");
        }
        await tx.update(o).set({ updatedAt: new Date() }).where(eq(o.id, order.id));
        return { clientSecret: prior.client_secret, paymentIntentId: prior.id };
      }
      // Serialize reservations on the same listing, including purchases from offers.
      const [item] = await tx.select().from(autopartsListingsTable)
        .where(eq(autopartsListingsTable.id, order.listingId)).for("update");
      if (!item || item.storeId !== order.storeId || item.status !== "published" || item.currency !== order.currency) {
        return blocked("LISTING_UNAVAILABLE");
      }
      if (order.stripePaymentIntentId) {
        await tx.update(o).set({ paymentStatus: "canceled" }).where(eq(o.id, order.id));
      }
      if (item.quantity - await reservedAutopartsUnits(tx, item.id) < order.quantity) {
        return blocked("INSUFFICIENT_STOCK");
      }
      const payout = await prepareModulePayout(tx, "autoparts", order.id, order.totalMinor, order.currency);
      const pi = await stripe.paymentIntents.create({
        amount: order.totalMinor,
        currency: order.currency.toLowerCase(),
        metadata: {
          flexaModule: "autoparts",
          autopartsOrderId: String(order.id),
          ...(payout ? modulePayoutMetadata(payout) : {}),
          autopartsStoreId: String(order.storeId),
          listingId: String(order.listingId),
          buyerId: String(order.buyerId),
          sellerId: String(order.sellerId),
        },
        automatic_payment_methods: { enabled: true },
      }, { idempotencyKey: `autoparts-order-${order.id}-after-${order.stripePaymentIntentId ?? "initial"}` });
      await storeModulePayout(tx, payout, "stripe", pi.id);
      await tx.update(o).set({ stripePaymentIntentId: pi.id, paymentStatus: "unpaid", updatedAt: new Date() })
        .where(eq(o.id, order.id));
      return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
    });
    if ("settled" in result && result.settled) {
      const pi = result.settled;
      await markAutopartsOrderPaidFromStripe(pi.id, pi.amount_received, pi.currency);
      return { clientSecret: null, paymentIntentId: pi.id };
    }
    if (!("clientSecret" in result)) return blocked("PAYMENT_UNAVAILABLE");
    return result;
  } catch (err) {
    logger.warn({ err, orderId: input.orderId }, "Autoparts PaymentIntent unavailable");
    return blocked("PAYMENT_UNAVAILABLE");
  }
}

/** Haiti-only Livrezon delivery row for a paid autoparts order. */
export async function ensureAutopartsLivrezonDelivery(orderId: number): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(autopartsOrdersTable)
      .where(eq(autopartsOrdersTable.id, orderId))
      .limit(1).for("update");
    if (!order || order.paymentStatus !== "paid") return null;
    if (order.fulfillmentMode !== "livrezon") return order.deliveryId ?? null;
    if (!isAutopartsHaitiCountry(order.listingCountry)) return order.deliveryId ?? null;
    if (order.deliveryId) return order.deliveryId;

    const [store] = await tx.select().from(autopartsStoresTable)
      .where(eq(autopartsStoresTable.id, order.storeId))
      .limit(1);

    const pickupAddress = [
      store?.streetAddress,
      store?.city,
      store?.region,
    ].filter(Boolean).join(", ") || store?.city || "Pickup";

    const deliveryAddress = [
      order.shippingAddress,
      order.shippingCity,
      order.shippingRegion,
      order.shippingPostal,
    ].filter(Boolean).join(", ") || order.shippingCity || "Delivery";

    const listingAmount = Math.max(0, Number(order.totalMinor || 0) / 100);
    const fees = snapshotModuleLivrezonFees({
      pickupCity: store?.city || null,
      deliveryCity: order.shippingCity || null,
      listingPriceUsd: order.currency === "USD" ? listingAmount : undefined,
      listingPriceHtg: order.currency === "HTG" ? listingAmount : undefined,
    });

    const [delivery] = await tx.insert(deliveriesTable).values({
      transactionId: null,
      autopartsOrderId: order.id,
      listingId: null,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      deliveryMethod: "motorcycle",
      pickupAddress,
      pickupCity: store?.city || null,
      deliveryAddress,
      deliveryCity: order.shippingCity || null,
      country: "Haiti",
      status: "preparing",
      currency: fees.currency || order.currency || "HTG",
      feeLocal: fees.feeLocal,
      feeUsd: fees.feeUsd,
      totalAmount: fees.totalAmount,
      driverEarnings: fees.driverEarnings,
      commissionAmount: fees.commissionAmount,
      distanceKm: fees.distanceKm,
      packageReady: false,
    }).returning({ id: deliveriesTable.id });

    if (!delivery) return null;

    await tx.update(autopartsOrdersTable).set({
      deliveryId: delivery.id,
      updatedAt: new Date(),
    }).where(eq(autopartsOrdersTable.id, order.id));

    return delivery.id;
  });
}

export async function markAutopartsOrderPaidFromStripe(
  piId: string,
  amountReceived: number,
  currency: string,
): Promise<void> {
  const settled = await db.transaction(async (tx) => {
    await tx.execute(sql`
      SELECT id FROM autoparts_orders
      WHERE stripe_payment_intent_id = ${piId}
      FOR UPDATE
    `);

    const [order] = await tx.select().from(autopartsOrdersTable)
      .where(eq(autopartsOrdersTable.stripePaymentIntentId, piId))
      .limit(1);
    if (!order) return;
    if (["paid", "refunded"].includes(order.paymentStatus)) return;

    if (order.totalMinor <= 0 || amountReceived !== order.totalMinor || currency?.toUpperCase() !== order.currency.toUpperCase()) {
      logger.error({
        orderId: order.id,
        expected: order.totalMinor,
        got: amountReceived,
        currency, expectedCurrency: order.currency,
      }, "Autoparts Stripe amount or currency mismatch");
      await tx.update(autopartsOrdersTable).set({
        paymentStatus: "failed",
        updatedAt: new Date(),
      }).where(and(
        eq(autopartsOrdersTable.id, order.id),
        inArray(autopartsOrdersTable.paymentStatus, ["unpaid", "processing", "failed", "canceled"]),
      ));
      return;
    }

    let nextStatus = "paid";
    if (order.fulfillmentMode === "pickup") {
      nextStatus = "ready_for_fulfillment";
    } else if (order.fulfillmentMode === "livrezon" || order.fulfillmentMode === "carrier") {
      nextStatus = "preparing";
    }

    const [updated] = await tx.update(autopartsOrdersTable).set({
      paymentStatus: "paid",
      status: nextStatus,
      paidAt: new Date(),
      updatedAt: new Date(),
    }).where(and(
      eq(autopartsOrdersTable.id, order.id),
      inArray(autopartsOrdersTable.paymentStatus, ["unpaid", "processing", "failed", "canceled"]),
    )).returning({ id: autopartsOrdersTable.id });

    if (!updated) return;
    const [stock] = await tx.update(autopartsListingsTable).set({
      quantity: sql`${autopartsListingsTable.quantity} - ${order.quantity}`,
      updatedAt: new Date(),
    }).where(and(eq(autopartsListingsTable.id, order.listingId),
      sql`${autopartsListingsTable.quantity} >= ${order.quantity}`)).returning({ id: autopartsListingsTable.id });
    if (!stock) throw new Error("Paid Auto Parts order requires inventory reconciliation");
    return order;
  });
  if (settled) {
    await Promise.all([
      safeNotify({ userId: settled.sellerId, actorId: settled.buyerId, type: "autoparts_sale",
        referenceId: settled.id, message: `Auto Parts · Kòmand #${settled.id} peye. Prepare pyès la.` }, logger),
      safeNotify({ userId: settled.buyerId, actorId: settled.sellerId, type: "autoparts_paid",
        referenceId: settled.id, message: `Auto Parts · Peman pou kòmand #${settled.id} konfime.` }, logger),
    ]);
  }
  // Livrezon Haiti: create deliveries row outside the lock so drivers can pick it up.
  const [fresh] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (
    fresh
    && fresh.paymentStatus === "paid"
    && fresh.fulfillmentMode === "livrezon"
    && isAutopartsHaitiCountry(fresh.listingCountry)
  ) {
    try {
      await ensureAutopartsLivrezonDelivery(fresh.id);
    } catch (err) {
      logger.error({ err, orderId: fresh.id }, "Autoparts Livrezon delivery create failed");
    }
  }
}

export async function markAutopartsOrderPaymentFailed(piId: string): Promise<void> {
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || order.paymentStatus === "paid" || order.paymentStatus === "refunded") return;
  await db.update(autopartsOrdersTable).set({
    paymentStatus: "failed",
    updatedAt: new Date(),
  }).where(and(eq(autopartsOrdersTable.id, order.id), eq(autopartsOrdersTable.stripePaymentIntentId, piId),
    inArray(autopartsOrdersTable.paymentStatus, ["unpaid", "processing"])));
}

/**
 * Authoritative server-side reconciliation against Stripe PaymentIntent status.
 * Never trust client URL params (`paid=1`) as payment proof.
 */
export async function reconcileAutopartsOrderPayment(
  orderId: number,
): Promise<{
  orderId: number;
  paymentStatus: string;
  orderStatus: string;
  stripeStatus: string | null;
  reconciled: boolean;
}> {
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, orderId))
    .limit(1);
  if (!order) {
    throw Object.assign(new Error("NOT_FOUND"), { http: 404 });
  }
  if (["paid", "refunded"].includes(order.paymentStatus)) {
    return {
      orderId: order.id,
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      stripeStatus: null,
      reconciled: false,
    };
  }
  if (!order.stripePaymentIntentId) {
    return {
      orderId: order.id,
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      stripeStatus: null,
      reconciled: false,
    };
  }

  const stripe = await getStripeClient();
  const pi = await stripe.paymentIntents.retrieve(order.stripePaymentIntentId);

  if (pi.status === "succeeded") {
    await markAutopartsOrderPaidFromStripe(
      pi.id,
      pi.amount_received,
      pi.currency,
    );
  } else if (["canceled", "cancelled"].includes(pi.status)) {

    await db.update(autopartsOrdersTable).set({
      paymentStatus: "canceled",
      updatedAt: new Date(),
    }).where(and(eq(autopartsOrdersTable.id, order.id), eq(autopartsOrdersTable.stripePaymentIntentId, pi.id),
      inArray(autopartsOrdersTable.paymentStatus, ["unpaid", "processing", "failed"])));
  } else if (pi.status === "processing") {
    await db.update(autopartsOrdersTable).set({
      paymentStatus: "processing",
      updatedAt: new Date(),
    }).where(and(eq(autopartsOrdersTable.id, order.id), eq(autopartsOrdersTable.stripePaymentIntentId, pi.id),
      inArray(autopartsOrdersTable.paymentStatus, ["unpaid", "processing", "failed"])));
  }

  const [fresh] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, orderId))
    .limit(1);

  return {
    orderId: order.id,
    paymentStatus: fresh?.paymentStatus ?? order.paymentStatus,
    orderStatus: fresh?.status ?? order.status,
    stripeStatus: pi.status,
    reconciled: pi.status === "succeeded" || pi.status === "canceled",
  };
}

// Stripe may send the same succeeded refund through several webhook types.
// Serialize on the order and retain one event per refund, including partial refunds.
export async function recordAutopartsRefund(piId: string, refundId: string, amountMinor: number, currency: string) {
  if (!refundId || !Number.isSafeInteger(amountMinor) || amountMinor < 1) return;
  const o = autopartsOrdersTable;
  const log = autopartsAdminAuditLogsTable;
  const [target] = await db.select().from(o).where(eq(o.stripePaymentIntentId, piId)).limit(1);
  if (!target || target.paymentStatus === "refunded") return;
  if (target.paymentStatus !== "paid") await reconcileAutopartsOrderPayment(target.id);
  const changed = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(o).where(and(eq(o.id, target.id),
      eq(o.stripePaymentIntentId, piId))).for("update");
    if (!order || order.paymentStatus === "refunded") return;
    if (order.paymentStatus !== "paid" || order.currency.toLowerCase() !== currency.toLowerCase()) {
      throw new Error("Auto Parts refund needs payment reconciliation");
    }
    const events = await tx.select({ meta: log.meta }).from(log).where(and(
      eq(log.entityType, "order"), eq(log.entityId, order.id), eq(log.action, "autoparts_refund_succeeded")));
    if (events.some((event) => event.meta.refundId === refundId)) return;
    const previous = events.reduce((sum, event) => sum + Number(event.meta.amountMinor), 0);
    if (previous + amountMinor > order.totalMinor) throw new Error("Auto Parts refund exceeds order total");
    await tx.insert(log).values({ action: "autoparts_refund_succeeded", entityType: "order",
      entityId: order.id, meta: { refundId, amountMinor, currency: order.currency } });
    if (previous + amountMinor === order.totalMinor) {
      // Stop dispatch before pickup. A parcel already in transit needs a
      // physical return and must remain traceable until it is handed back.
      await tx.update(deliveriesTable).set({
        status: "cancelled", packageReady: false, packageReadyAt: null,
        verificationCode: null, updatedAt: new Date(),
      }).where(and(eq(deliveriesTable.autopartsOrderId, order.id),
        inArray(deliveriesTable.status, ["preparing", "waiting", "driver_assigned", "arrived_pickup"])));
      await tx.update(o).set({ paymentStatus: "refunded", status: "refunded", updatedAt: new Date() })
        .where(eq(o.id, order.id));
    }
    return order;
  });
  if (changed) await safeNotify({ actorId: changed.sellerId, userId: changed.buyerId,
    type: "autoparts_refund", referenceId: changed.id,
    message: `Auto Parts · Stripe konfime yon ranbousman pou kòmand #${changed.id}.` }, logger);
}
