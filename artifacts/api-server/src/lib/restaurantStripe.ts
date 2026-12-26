import { eq, sql } from "drizzle-orm";
import crypto from "node:crypto";
import { db, restaurantOrdersTable, restaurantNotificationsTable, restaurantReservationsTable } from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import { restaurantStripeCharge } from "./restaurantStripeCharge";
import { releaseRestaurantOrderStock } from "./restaurantOrderStock";

function randomPin(): string {
  return String(crypto.randomInt(100000, 1000000));
}

const TERMINAL_PAID = new Set(["paid", "refunded", "partially_refunded"]);

/** Create a Stripe PaymentIntent for a restaurant order (platform charge; 0% commission at launch). */
export async function createRestaurantPaymentIntent(input: {
  orderId: number;
  totalMinor: number;
  currency: string;
  customerId: number;
  restaurantId: number;
  idempotencyKey?: string | null;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null; confirmationPin: string }> {
  const [existing] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.id, input.orderId))
    .limit(1);
  if (existing?.paymentStatus === "paid") {
    return {
      clientSecret: null,
      paymentIntentId: existing.stripePaymentIntentId,
      confirmationPin: existing.confirmationPin || "",
    };
  }
  const confirmationPin = existing?.confirmationPin || randomPin();
  const charge = restaurantStripeCharge(input.totalMinor, input.currency);
  await db.update(restaurantOrdersTable).set({
    confirmationPin,
    paymentStatus: "requires_payment",
    status: existing?.status === "pending_payment" || !existing ? "pending_payment" : existing.status,
    stripeChargeCurrency: charge.currency,
    stripeChargeMinor: charge.amountMinor,
    stripeFxRate: charge.fxRate,
    usesFlexaDrivers: false,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, input.orderId));

  if (existing?.stripePaymentIntentId && existing.paymentStatus === "requires_payment") {
    try {
      const stripe = await getStripeClient();
      const current = await stripe.paymentIntents.retrieve(existing.stripePaymentIntentId);
      if (current.client_secret && current.status !== "canceled" && current.status !== "succeeded") {
        return {
          clientSecret: current.client_secret,
          paymentIntentId: current.id,
          confirmationPin,
        };
      }
    } catch (err) {
      logger.warn({ err, orderId: input.orderId }, "Restaurant PaymentIntent reuse failed");
    }
  }

  try {
    const stripe = await getStripeClient();
    const pi = await stripe.paymentIntents.create(
      {
        amount: charge.amountMinor,
        currency: charge.currency.toLowerCase(),
        metadata: {
          flexaModule: "restaurant",
          restaurantOrderId: String(input.orderId),
          restaurantId: String(input.restaurantId),
          customerId: String(input.customerId),
          usesFlexaDrivers: "false",
        },
        automatic_payment_methods: { enabled: true },
      },
      input.idempotencyKey
        ? { idempotencyKey: `restaurant-order-${input.idempotencyKey}` }
        : undefined,
    );
    await db.update(restaurantOrdersTable).set({
      stripePaymentIntentId: pi.id,
      paymentStatus: pi.status === "processing" ? "processing" : "requires_payment",
      updatedAt: new Date(),
    }).where(eq(restaurantOrdersTable.id, input.orderId));
    return {
      clientSecret: pi.client_secret,
      paymentIntentId: pi.id,
      confirmationPin,
    };
  } catch (err) {
    logger.warn({ err, orderId: input.orderId }, "Restaurant PaymentIntent unavailable — order stays pending_payment");
    return { clientSecret: null, paymentIntentId: null, confirmationPin };
  }
}

export async function createRestaurantReservationPaymentIntent(input: {
  reservationId: number;
  totalMinor: number;
  currency: string;
  customerId: number;
  restaurantId: number;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null }> {
  const charge = restaurantStripeCharge(input.totalMinor, input.currency);
  try {
    const stripe = await getStripeClient();
    const pi = await stripe.paymentIntents.create({
      amount: charge.amountMinor,
      currency: charge.currency.toLowerCase(),
      metadata: {
        flexaModule: "restaurant",
        restaurantReservationId: String(input.reservationId),
        restaurantId: String(input.restaurantId),
        customerId: String(input.customerId),
      },
      automatic_payment_methods: { enabled: true },
    });
    await db.update(restaurantReservationsTable).set({
      stripePaymentIntentId: pi.id,
      stripeChargeCurrency: charge.currency,
      stripeChargeMinor: charge.amountMinor,
      stripeFxRate: charge.fxRate,
      paymentStatus: pi.status === "processing" ? "processing" : "requires_payment",
      updatedAt: new Date(),
    }).where(eq(restaurantReservationsTable.id, input.reservationId));
    return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
  } catch (err) {
    logger.warn({ err, reservationId: input.reservationId }, "Restaurant reservation PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null };
  }
}

export async function markRestaurantReservationPaidFromStripe(piId: string, amountReceived: number, currency: string): Promise<boolean> {
  const [row] = await db.select().from(restaurantReservationsTable)
    .where(eq(restaurantReservationsTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!row) return false;
  if (row.paymentStatus === "paid") return true;
  const expectedMinor = row.stripeChargeMinor ?? row.amountDueMinor;
  const expectedCurrency = String(row.stripeChargeCurrency || row.currency || "").toLowerCase();
  if (currency && expectedCurrency && currency.toLowerCase() !== expectedCurrency) {
    logger.error({ reservationId: row.id, expectedCurrency, currency }, "Restaurant reservation Stripe currency mismatch");
    return true;
  }
  if (expectedMinor > 0 && amountReceived !== expectedMinor) {
    logger.error({ reservationId: row.id, expected: expectedMinor, got: amountReceived }, "Restaurant reservation Stripe amount mismatch");
    await db.update(restaurantReservationsTable).set({ paymentStatus: "failed", updatedAt: new Date() })
      .where(eq(restaurantReservationsTable.id, row.id));
    return true;
  }
  await db.update(restaurantReservationsTable).set({
    paymentStatus: "paid",
    updatedAt: new Date(),
  }).where(eq(restaurantReservationsTable.id, row.id));
  await db.insert(restaurantNotificationsTable).values({
    userId: row.customerId,
    restaurantId: row.restaurantId,
    type: "reservation_paid",
    title: `Reservation #${row.id} paid`,
    body: "Payment received. The business will confirm your reservation.",
    href: "/restaurant/my-reservations",
  });
  return true;
}

/** Mark restaurant order paid when Stripe PaymentIntent succeeds (webhook). Idempotent. */
export async function markRestaurantOrderPaidFromStripe(piId: string, amountReceived: number, currency: string): Promise<void> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order) return;
  if (order.paymentStatus === "paid") return;
  if (TERMINAL_PAID.has(order.paymentStatus) && order.paymentStatus !== "paid") return;
  if (["canceled", "cancelled", "rejected", "refunded", "refund_pending"].includes(order.status)) {
    try {
      const stripe = await getStripeClient();
      await stripe.refunds.create({ payment_intent: piId, reason: "requested_by_customer" });
    } catch (err) {
      logger.error({ err, orderId: order.id }, "Restaurant late payment refund failed");
    }
    return;
  }
  const expectedMinor = order.stripeChargeMinor ?? order.totalMinor;
  const expectedCurrency = String(order.stripeChargeCurrency || order.currency || "").toLowerCase();
  if (currency && expectedCurrency && currency.toLowerCase() !== expectedCurrency) {
    logger.error({ orderId: order.id, expectedCurrency, currency }, "Restaurant Stripe currency mismatch");
    return;
  }
  if (expectedMinor > 0 && amountReceived !== expectedMinor) {
    logger.error({
      orderId: order.id,
      expected: order.totalMinor,
      got: amountReceived,
      currency,
    }, "Restaurant Stripe amount mismatch");
    await db.update(restaurantOrdersTable).set({
      paymentStatus: "failed",
      updatedAt: new Date(),
    }).where(eq(restaurantOrdersTable.id, order.id));
    return;
  }
  await db.update(restaurantOrdersTable).set({
    paymentStatus: "paid",
    status: "order_placed",
    usesFlexaDrivers: false,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, order.id));
  await db.insert(restaurantNotificationsTable).values({
    userId: order.customerId,
    restaurantId: order.restaurantId,
    type: "payment_paid",
    title: `Order #${order.id} paid`,
    body: "Payment received. The business will confirm and prepare your food.",
    href: "/restaurant/my-orders",
  });
  try {
    await db.execute(sql`
      INSERT INTO restaurant_order_status_history (order_id, from_status, to_status, actor_id, note)
      VALUES (${order.id}, ${order.status}, 'order_placed', ${order.customerId}, 'stripe_payment_intent.succeeded')
    `);
  } catch {
    /* history table optional mid-deploy */
  }
}

export async function markRestaurantOrderPaymentFailed(piId: string): Promise<void> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus)) return;
  await db.update(restaurantOrdersTable).set({
    paymentStatus: "failed",
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, order.id));
  await releaseRestaurantOrderStock(order.id);
}

export async function markRestaurantOrderPaymentCanceled(piId: string): Promise<void> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus)) return;
  await db.update(restaurantOrdersTable).set({
    paymentStatus: "canceled",
    status: "canceled",
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, order.id));
  await releaseRestaurantOrderStock(order.id);
}

export async function markRestaurantOrderPaymentExpired(piId: string): Promise<void> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus)) return;
  await db.update(restaurantOrdersTable).set({
    paymentStatus: "expired",
    status: "canceled",
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, order.id));
  await releaseRestaurantOrderStock(order.id);
}

export async function markRestaurantOrderPaymentProcessing(piId: string): Promise<void> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus) || order.paymentStatus === "processing") return;
  await db.update(restaurantOrdersTable).set({
    paymentStatus: "processing",
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, order.id));
}

/** Apply Stripe refund / partial refund to a restaurant order (idempotent). */
export async function markRestaurantOrderRefundedFromStripe(
  piId: string,
  opts?: { amountRefunded?: number; fullyRefunded?: boolean },
): Promise<void> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order) return;
  if (order.paymentStatus === "refunded") return;

  const fully =
    opts?.fullyRefunded
    ?? (opts?.amountRefunded != null && order.totalMinor > 0 && opts.amountRefunded >= order.totalMinor);

  await db.update(restaurantOrdersTable).set({
    paymentStatus: fully ? "refunded" : "partially_refunded",
    status: fully ? "refunded" : order.status,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, order.id));

  if (fully) {
    await db.insert(restaurantNotificationsTable).values({
      userId: order.customerId,
      restaurantId: order.restaurantId,
      type: "refunded",
      title: `Order #${order.id} refunded`,
      body: "Your payment was refunded.",
      href: "/restaurant/my-orders",
    });
  }
}

/** Full refund of a paid restaurant order via Stripe. */
export async function refundRestaurantOrder(orderId: number, actorId: number, reason?: string): Promise<{ ok: boolean; error?: string }> {
  const [order] = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.id, orderId))
    .limit(1);
  if (!order) return { ok: false, error: "Not found" };
  if (order.paymentStatus !== "paid" && order.paymentStatus !== "partially_refunded") {
    return { ok: false, error: "Order is not paid" };
  }
  await db.update(restaurantOrdersTable).set({
    status: "refund_pending",
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, orderId));
  if (order.stripePaymentIntentId) {
    try {
      const stripe = await getStripeClient();
      await stripe.refunds.create({
        payment_intent: order.stripePaymentIntentId,
        reason: "requested_by_customer",
        metadata: {
          flexaModule: "restaurant",
          restaurantOrderId: String(orderId),
          actorId: String(actorId),
          note: reason || "",
        },
      });
    } catch (err: any) {
      logger.error({ err, orderId }, "Restaurant Stripe refund failed");
      await db.update(restaurantOrdersTable).set({
        status: order.status,
        updatedAt: new Date(),
      }).where(eq(restaurantOrdersTable.id, orderId));
      return { ok: false, error: err?.message || "Refund failed" };
    }
  }
  await db.update(restaurantOrdersTable).set({
    status: "refunded",
    paymentStatus: "refunded",
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, orderId));
  await db.insert(restaurantNotificationsTable).values({
    userId: order.customerId,
    restaurantId: order.restaurantId,
    type: "refunded",
    title: `Order #${orderId} refunded`,
    body: reason || "Your payment was refunded.",
    href: "/restaurant/my-orders",
  });
  return { ok: true };
}
