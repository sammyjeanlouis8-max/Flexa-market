import { prepareModulePayout, storeModulePayout } from "./moduleSellerSettlement";
import { modulePayoutMetadata } from "./moduleSellerPayoutPolicy";
import { and, eq, inArray, ne, asc, sql } from "drizzle-orm";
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

/** Create a Stripe PaymentIntent for a restaurant order (platform charge; commission frozen on the order). */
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
    const payout = await prepareModulePayout(db, "restaurant", input.orderId, charge.amountMinor, charge.currency, undefined, charge.fxRate);
    const pi = await stripe.paymentIntents.create(
      {
        amount: charge.amountMinor,
        currency: charge.currency.toLowerCase(),
        metadata: {
          flexaModule: "restaurant",
          restaurantOrderId: String(input.orderId),
          ...(payout ? modulePayoutMetadata(payout) : {}),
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
    await storeModulePayout(db, payout, "stripe", pi.id);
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
    const payout = await prepareModulePayout(db, "restaurant_reservation", input.reservationId, charge.amountMinor, charge.currency, undefined, charge.fxRate);
    const pi = await stripe.paymentIntents.create({
      amount: charge.amountMinor,
      currency: charge.currency.toLowerCase(),
      metadata: {
        flexaModule: "restaurant",
        restaurantReservationId: String(input.reservationId),
        ...(payout ? modulePayoutMetadata(payout) : {}),
        restaurantId: String(input.restaurantId),
        customerId: String(input.customerId),
      },
      automatic_payment_methods: { enabled: true },
    }, { idempotencyKey: `restaurant-reservation-payment-${input.reservationId}` });
    await storeModulePayout(db, payout, "stripe", pi.id);
    const [saved] = await db.update(restaurantReservationsTable).set({
      stripePaymentIntentId: pi.id,
      stripeChargeCurrency: charge.currency,
      stripeChargeMinor: charge.amountMinor,
      stripeFxRate: charge.fxRate,
      paymentStatus: pi.status === "processing" ? "processing" : "requires_payment",
      updatedAt: new Date(),
    }).where(and(eq(restaurantReservationsTable.id, input.reservationId), eq(restaurantReservationsTable.status, "pending"))).returning();
    if (!saved) {
      // The client never receives a secret for a cancelled reservation.
      await stripe.paymentIntents.cancel(pi.id, {}, { idempotencyKey: `restaurant-reservation-cancel-${pi.id}` });
      return { clientSecret: null, paymentIntentId: null };
    }
    return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
  } catch (err) {
    logger.warn({ err, reservationId: input.reservationId }, "Restaurant reservation PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null };
  }
}

const CANCELLED_RESERVATION_STATES = ["cancelled", "rejected"];

/**
 * Resolve a cancelled reservation's payment. Persist the pending state before
 * contacting Stripe so a crash, transient failure or delayed payment is retryable.
 * Stripe is authoritative; a cancellation is not a successful refund.
 */
export async function refundCancelledRestaurantReservation(reservationId: number): Promise<void> {
  const [row] = await db.select().from(restaurantReservationsTable)
    .where(eq(restaurantReservationsTable.id, reservationId)).limit(1);
  if (!row || !CANCELLED_RESERVATION_STATES.includes(row.status)) return;
  if (["not_required", "refunded", "canceled"].includes(row.paymentStatus)) return;
  const [pending] = await db.update(restaurantReservationsTable).set({
    paymentStatus: "refund_pending",
    updatedAt: new Date(),
  }).where(and(
    eq(restaurantReservationsTable.id, row.id),
    inArray(restaurantReservationsTable.status, CANCELLED_RESERVATION_STATES),
    ne(restaurantReservationsTable.paymentStatus, "refunded"),
    ne(restaurantReservationsTable.paymentStatus, "canceled"),
  )).returning();
  if (!pending) return;

  const paymentIntentId = pending.stripePaymentIntentId;
  // No PaymentIntent was ever created. Never call Stripe with an absent ID,
  // and never claim that a recorded paid reservation was refunded.
  if (!paymentIntentId) {
    if (row.paymentStatus === "requires_payment" || row.paymentStatus === "failed") {
      await db.update(restaurantReservationsTable).set({ paymentStatus: "canceled", updatedAt: new Date() })
        .where(and(eq(restaurantReservationsTable.id, row.id), eq(restaurantReservationsTable.paymentStatus, "refund_pending")));
      return;
    }
    throw new Error("Reservation payment reference missing; administrator review required");
  }

  const stripe = await getStripeClient();
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (intent.status !== "succeeded") {
    // Cancel uncollected authorizations. A payment that settles concurrently
    // will be retried by its succeeded webhook and the pending-payment worker.
    if (intent.status !== "canceled") {
      const cancelled = await stripe.paymentIntents.cancel(paymentIntentId, {}, {
        idempotencyKey: `restaurant-reservation-cancel-${paymentIntentId}`,
      });
      if (cancelled.status !== "canceled" || cancelled.amount_received > 0) {
        throw new Error("Reservation payment has not been canceled");
      }
    }
    if (intent.amount_received > 0) throw new Error("Reservation has a collected amount requiring review");
    await db.update(restaurantReservationsTable).set({ paymentStatus: "canceled", updatedAt: new Date() })
      .where(and(eq(restaurantReservationsTable.id, row.id), eq(restaurantReservationsTable.paymentStatus, "refund_pending")));
    return;
  }

  if (intent.amount_received <= 0) throw new Error("Reservation payment amount not verified");
  // Check existing refunds first, including after Stripe's idempotency cache
  // expires. Never request another refund while one is pending.
  const refunds = await stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 });
  const succeededMinor = refunds.data.filter(r => r.status === "succeeded").reduce((sum, r) => sum + r.amount, 0);
  if (succeededMinor >= intent.amount_received) {
    await markRestaurantReservationRefundedFromStripe(paymentIntentId);
    return;
  }
  if (refunds.has_more) throw new Error("Reservation refunds require administrator reconciliation");
  if (refunds.data.some(r => r.status === "pending" || r.status === "requires_action")) return;
  const refund = await stripe.refunds.create({
    payment_intent: paymentIntentId,
    reason: "requested_by_customer",
    metadata: { flexaModule: "restaurant", restaurantReservationId: String(row.id), reservationCancellationRefund: "true" },
  }, { idempotencyKey: `restaurant-reservation-refund-${paymentIntentId}` });
  if (refund.status === "succeeded") {
    await markRestaurantReservationRefundedFromStripe(paymentIntentId);
  } else if (refund.status === "failed" || refund.status === "canceled") {
    throw new Error("Reservation refund was rejected; administrator review required");
  }
}

export async function markRestaurantReservationRefundedFromStripe(paymentIntentId: string): Promise<void> {
  const [row] = await db.update(restaurantReservationsTable).set({
    paymentStatus: "refunded", updatedAt: new Date(),
  }).where(and(
    eq(restaurantReservationsTable.stripePaymentIntentId, paymentIntentId),
    inArray(restaurantReservationsTable.status, CANCELLED_RESERVATION_STATES),
    ne(restaurantReservationsTable.paymentStatus, "refunded"),
  )).returning();
  if (!row) return;
  await db.insert(restaurantNotificationsTable).values({
    userId: row.customerId, restaurantId: row.restaurantId,
    type: "reservation_refunded", title: `Reservation #${row.id} refunded`,
    body: "Your payment was refunded.", href: "/restaurant/my-reservations",
  });
}

/** Retry only cancellations explicitly left pending by the payment workflow. */
export async function retryPendingRestaurantReservationRefunds(): Promise<void> {
  const rows = await db.select().from(restaurantReservationsTable).where(and(
    eq(restaurantReservationsTable.paymentStatus, "refund_pending"),
    inArray(restaurantReservationsTable.status, CANCELLED_RESERVATION_STATES),
  )).orderBy(asc(restaurantReservationsTable.updatedAt)).limit(20);
  for (const row of rows) {
    try {
      await refundCancelledRestaurantReservation(row.id);
    } catch (err) {
      logger.error({ err, reservationId: row.id }, "Restaurant reservation refund reconciliation failed");
    }
  }
}

export async function markRestaurantReservationPaidFromStripe(piId: string, amountReceived: number, currency: string): Promise<boolean> {
  const [row] = await db.select().from(restaurantReservationsTable)
    .where(eq(restaurantReservationsTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!row) return false;
  if (CANCELLED_RESERVATION_STATES.includes(row.status)) {
    // Stripe may settle after a customer or manager has already cancelled.
    if (row.paymentStatus !== "refunded") {
      await db.update(restaurantReservationsTable).set({ paymentStatus: "refund_pending", updatedAt: new Date() })
        .where(and(eq(restaurantReservationsTable.id, row.id), ne(restaurantReservationsTable.paymentStatus, "refunded")));
      await refundCancelledRestaurantReservation(row.id);
    }
    return true;
  }
  if (row.paymentStatus === "paid" || row.paymentStatus === "refunded") return true;
  const expectedMinor = row.stripeChargeMinor ?? row.amountDueMinor;
  const expectedCurrency = String(row.stripeChargeCurrency || row.currency || "").toLowerCase();
  if (currency && expectedCurrency && currency.toLowerCase() !== expectedCurrency) {
    logger.error({ reservationId: row.id, expectedCurrency, currency }, "Restaurant reservation Stripe currency mismatch");
    return true;
  }
  if (expectedMinor > 0 && amountReceived !== expectedMinor) {
    logger.error({ reservationId: row.id, expected: expectedMinor, got: amountReceived }, "Restaurant reservation Stripe amount mismatch");
    await db.update(restaurantReservationsTable).set({ paymentStatus: "failed", updatedAt: new Date() })
      .where(and(eq(restaurantReservationsTable.id, row.id), eq(restaurantReservationsTable.status, row.status), eq(restaurantReservationsTable.paymentStatus, row.paymentStatus)));
    return true;
  }
  const [updated] = await db.update(restaurantReservationsTable).set({
    paymentStatus: "paid", updatedAt: new Date(),
  }).where(and(
    eq(restaurantReservationsTable.id, row.id),
    eq(restaurantReservationsTable.status, row.status),
    eq(restaurantReservationsTable.paymentStatus, row.paymentStatus),
  )).returning();
  if (!updated) {
    const [current] = await db.select().from(restaurantReservationsTable)
      .where(eq(restaurantReservationsTable.id, row.id)).limit(1);
    if (current && CANCELLED_RESERVATION_STATES.includes(current.status)) {
      await db.update(restaurantReservationsTable).set({ paymentStatus: "refund_pending", updatedAt: new Date() })
        .where(and(eq(restaurantReservationsTable.id, row.id), ne(restaurantReservationsTable.paymentStatus, "refunded")));
      await refundCancelledRestaurantReservation(row.id);
    }
    return true;
  }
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
