import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  autopartsOrdersTable,
  autopartsStoresTable,
  deliveriesTable,
} from "@workspace/db";
import { getStripeClient } from "./stripeClient";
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

/** Create or reuse a Stripe PaymentIntent for an autoparts order. */
export async function createAutopartsPaymentIntent(input: {
  orderId: number;
  amountMinor: number;
  currency: string;
  buyerId: number;
  sellerId: number;
  storeId: number;
  listingId: number;
  idempotencyKey?: string | null;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null }> {
  const [existing] = await db
    .select({
      id: autopartsOrdersTable.id,
      stripePaymentIntentId: autopartsOrdersTable.stripePaymentIntentId,
      paymentStatus: autopartsOrdersTable.paymentStatus,
    })
    .from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, input.orderId))
    .limit(1);

  if (existing?.paymentStatus === "paid") {
    return {
      clientSecret: null,
      paymentIntentId: existing.stripePaymentIntentId,
    };
  }

  try {
    const stripe = await getStripeClient();

    if (existing?.stripePaymentIntentId) {
      try {
        const prior = await stripe.paymentIntents.retrieve(existing.stripePaymentIntentId);
        if (
          prior
          && ["requires_payment_method", "requires_confirmation", "requires_action"].includes(prior.status)
          && prior.amount === input.amountMinor
          && prior.currency === input.currency.toLowerCase()
        ) {
          return { clientSecret: prior.client_secret, paymentIntentId: prior.id };
        }
      } catch (retrieveErr) {
        logger.warn({ err: retrieveErr, orderId: input.orderId }, "Autoparts PI retrieve failed; creating new");
      }
    }

    if (!existing || !["paid", "refunded"].includes(String(existing.paymentStatus))) {
      await db.update(autopartsOrdersTable).set({
        paymentStatus: "unpaid",
        updatedAt: new Date(),
      }).where(eq(autopartsOrdersTable.id, input.orderId));
    }

    const pi = await stripe.paymentIntents.create(
      {
        amount: input.amountMinor,
        currency: input.currency.toLowerCase(),
        metadata: {
          flexaModule: "autoparts",
          autopartsOrderId: String(input.orderId),
          autopartsStoreId: String(input.storeId),
          listingId: String(input.listingId),
          buyerId: String(input.buyerId),
          sellerId: String(input.sellerId),
        },
        automatic_payment_methods: { enabled: true },
      },
      input.idempotencyKey
        ? { idempotencyKey: `autoparts-order-${input.idempotencyKey}` }
        : undefined,
    );

    await db.update(autopartsOrdersTable).set({
      stripePaymentIntentId: pi.id,
      updatedAt: new Date(),
    }).where(eq(autopartsOrdersTable.id, input.orderId));

    return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
  } catch (err) {
    logger.warn({ err, orderId: input.orderId }, "Autoparts PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null };
  }
}

/** Haiti-only Livrezon delivery row for a paid autoparts order. */
export async function ensureAutopartsLivrezonDelivery(orderId: number): Promise<number | null> {
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, orderId))
    .limit(1);
  if (!order) return null;
  if (order.fulfillmentMode !== "livrezon") return order.deliveryId ?? null;
  if (!isAutopartsHaitiCountry(order.listingCountry)) return order.deliveryId ?? null;
  if (order.deliveryId) return order.deliveryId;

  const [store] = await db.select().from(autopartsStoresTable)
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

  const listingPriceUsd = Math.max(0, Number(order.totalMinor || 0) / 100);
  const fees = snapshotModuleLivrezonFees({
    pickupCity: store?.city || null,
    deliveryCity: order.shippingCity || null,
    listingPriceUsd,
  });

  const [delivery] = await db.insert(deliveriesTable).values({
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
    status: "waiting",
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

  await db.update(autopartsOrdersTable).set({
    deliveryId: delivery.id,
    updatedAt: new Date(),
  }).where(eq(autopartsOrdersTable.id, order.id));

  return delivery.id;
}

export async function markAutopartsOrderPaidFromStripe(
  piId: string,
  amountReceived: number,
  _currency: string,
): Promise<void> {
  await db.transaction(async (tx) => {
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

    if (order.totalMinor > 0 && amountReceived !== order.totalMinor) {
      logger.error({
        orderId: order.id,
        expected: order.totalMinor,
        got: amountReceived,
      }, "Autoparts Stripe amount mismatch");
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
  });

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
  }).where(eq(autopartsOrdersTable.id, order.id));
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
      pi.amount_received || pi.amount || 0,
      pi.currency || order.currency,
    );
  } else if (["canceled", "cancelled"].includes(pi.status)) {
    await markAutopartsOrderPaymentFailed(pi.id);
    await db.update(autopartsOrdersTable).set({
      paymentStatus: "canceled",
      updatedAt: new Date(),
    }).where(eq(autopartsOrdersTable.id, order.id));
  } else if (pi.status === "processing") {
    await db.update(autopartsOrdersTable).set({
      paymentStatus: "processing",
      updatedAt: new Date(),
    }).where(eq(autopartsOrdersTable.id, order.id));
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
