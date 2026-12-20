import { and, eq, isNull, sql } from "drizzle-orm";
import crypto from "node:crypto";
import {
  db,
  restaurantOrdersTable,
  restaurantNotificationsTable,
} from "@workspace/db";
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
}): Promise<{
  clientSecret: string | null;
  paymentIntentId: string | null;
  confirmationPin: string;
}> {
  const [existing] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.id, input.orderId))
    .limit(1);
  if (
    !existing ||
    existing.customerId !== input.customerId ||
    existing.restaurantId !== input.restaurantId ||
    existing.totalMinor !== input.totalMinor ||
    existing.currency !== input.currency
  ) {
    throw new Error("Restaurant payment scope mismatch");
  }
  const confirmationPin = existing.confirmationPin || randomPin();
  const unavailable = {
    clientSecret: null,
    paymentIntentId: existing.stripePaymentIntentId,
    confirmationPin,
  };
  if (
    TERMINAL_PAID.has(existing.paymentStatus) ||
    existing.status !== "pending_payment" ||
    existing.stockReleased
  ) {
    return unavailable;
  }
  // A lost response or a webhook in flight is never a reason to issue a second charge.
  if (existing.stripePaymentIntentId) {
    try {
      const stripe = await getStripeClient();
      const current = await stripe.paymentIntents.retrieve(
        existing.stripePaymentIntentId,
      );
      if (
        current.id !== existing.stripePaymentIntentId ||
        current.metadata?.flexaModule !== "restaurant" ||
        current.metadata.restaurantOrderId !== String(existing.id) ||
        current.metadata.restaurantId !== String(existing.restaurantId) ||
        current.metadata.customerId !== String(existing.customerId) ||
        current.amount !==
          (existing.stripeChargeMinor ?? existing.totalMinor) ||
        current.currency !==
          (existing.stripeChargeCurrency || existing.currency).toLowerCase() ||
        ![
          "requires_payment_method",
          "requires_confirmation",
          "requires_action",
        ].includes(current.status)
      )
        return unavailable;
      return {
        clientSecret: current.client_secret,
        paymentIntentId: current.id,
        confirmationPin,
      };
    } catch {
      logger.warn(
        { orderId: input.orderId },
        "Restaurant PaymentIntent lookup unavailable",
      );
      return unavailable;
    }
  }
  const charge = restaurantStripeCharge(input.totalMinor, input.currency);
  const [reserved] = await db
    .update(restaurantOrdersTable)
    .set({
      confirmationPin: sql`COALESCE(${restaurantOrdersTable.confirmationPin}, ${confirmationPin})`,
      paymentStatus: "requires_payment",

      stripeChargeCurrency: charge.currency,
      stripeChargeMinor: charge.amountMinor,
      stripeFxRate: charge.fxRate,
      usesFlexaDrivers: false,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, input.orderId),
        eq(restaurantOrdersTable.status, "pending_payment"),
        eq(restaurantOrdersTable.stockReleased, false),
        isNull(restaurantOrdersTable.stripePaymentIntentId),
      ),
    )
    .returning({ pin: restaurantOrdersTable.confirmationPin });
  if (!reserved) return unavailable;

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
        : { idempotencyKey: `restaurant-intent-v1-${input.orderId}` },
    );
    const [linked] = await db
      .update(restaurantOrdersTable)
      .set({
        stripePaymentIntentId: pi.id,
        paymentStatus:
          pi.status === "processing" ? "processing" : "requires_payment",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(restaurantOrdersTable.id, input.orderId),
          eq(restaurantOrdersTable.status, "pending_payment"),
          eq(restaurantOrdersTable.stockReleased, false),
          isNull(restaurantOrdersTable.stripePaymentIntentId),
        ),
      )
      .returning({ pin: restaurantOrdersTable.confirmationPin });
    if (!linked) return unavailable;
    return {
      clientSecret: pi.client_secret,
      paymentIntentId: pi.id,
      confirmationPin: linked.pin ?? confirmationPin,
    };
  } catch {
    logger.warn(
      { orderId: input.orderId },
      "Restaurant PaymentIntent unavailable — order stays pending_payment",
    );
    return unavailable;
  }
}

/** Mark restaurant order paid when Stripe PaymentIntent succeeds (webhook). Idempotent. */
export async function markRestaurantOrderPaidFromStripe(
  piId: string,
  amountReceived: number,
  currency: string,
): Promise<void> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order) return;
  if (order.paymentStatus === "paid") return;
  if (TERMINAL_PAID.has(order.paymentStatus) && order.paymentStatus !== "paid")
    return;
  if (
    order.stockReleased ||
    order.paymentStatus === "failed" ||
    [
      "canceled",
      "cancelled",
      "rejected",
      "refunded",
      "refund_pending",
    ].includes(order.status)
  ) {
    try {
      const stripe = await getStripeClient();
      await stripe.refunds.create(
        { payment_intent: piId, reason: "requested_by_customer" },
        { idempotencyKey: `restaurant-late-refund-${piId}` },
      );
    } catch {
      logger.error(
        { orderId: order.id },
        "Restaurant late payment refund failed",
      );
    }
    return;
  }
  const expectedMinor = order.stripeChargeMinor ?? order.totalMinor;
  const expectedCurrency = String(
    order.stripeChargeCurrency || order.currency || "",
  ).toLowerCase();
  if (
    !currency ||
    !expectedCurrency ||
    currency.toLowerCase() !== expectedCurrency
  ) {
    logger.error(
      { orderId: order.id, expectedCurrency, currency },
      "Restaurant Stripe currency mismatch",
    );
    return;
  }
  if (!Number.isSafeInteger(expectedMinor) || expectedMinor <= 0 || amountReceived !== expectedMinor) {
    logger.error(
      {
        orderId: order.id,
        expected: order.totalMinor,
        got: amountReceived,
        currency,
      },
      "Restaurant Stripe amount mismatch",
    );
    await db
      .update(restaurantOrdersTable)
      .set({
        paymentStatus: "failed",
        updatedAt: new Date(),
      })
      .where(and(
        eq(restaurantOrdersTable.id, order.id),
        eq(restaurantOrdersTable.stripePaymentIntentId, piId),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
        eq(restaurantOrdersTable.status, order.status),
      ));
    return;
  }
  const [paid] = await db
    .update(restaurantOrdersTable)
    .set({
      paymentStatus: "paid",
      status: "order_placed",
      usesFlexaDrivers: false,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, order.id),
        eq(restaurantOrdersTable.status, order.status),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!paid) return;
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

export async function markRestaurantOrderPaymentFailed(
  piId: string,
): Promise<void> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus)) return;
  const [changed] = await db
    .update(restaurantOrdersTable)
    .set({
      paymentStatus: "failed",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, order.id),
        eq(restaurantOrdersTable.status, "pending_payment"),
        eq(restaurantOrdersTable.stockReleased, false),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!changed) return;
  await releaseRestaurantOrderStock(order.id);
}

export async function markRestaurantOrderPaymentCanceled(
  piId: string,
): Promise<void> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus)) return;
  const [changed] = await db
    .update(restaurantOrdersTable)
    .set({
      paymentStatus: "canceled",
      status: "canceled",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, order.id),
        eq(restaurantOrdersTable.status, "pending_payment"),
        eq(restaurantOrdersTable.stockReleased, false),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!changed) return;
  await releaseRestaurantOrderStock(order.id);
}

export async function markRestaurantOrderPaymentExpired(
  piId: string,
): Promise<void> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order || TERMINAL_PAID.has(order.paymentStatus)) return;
  const [changed] = await db
    .update(restaurantOrdersTable)
    .set({
      paymentStatus: "expired",
      status: "canceled",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, order.id),
        eq(restaurantOrdersTable.status, "pending_payment"),
        eq(restaurantOrdersTable.stockReleased, false),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!changed) return;
  await releaseRestaurantOrderStock(order.id);
}

export async function markRestaurantOrderPaymentProcessing(
  piId: string,
): Promise<void> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (
    !order ||
    TERMINAL_PAID.has(order.paymentStatus) ||
    order.paymentStatus === "processing"
  )
    return;
  const [changed] = await db
    .update(restaurantOrdersTable)
    .set({
      paymentStatus: "processing",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, order.id),
        eq(restaurantOrdersTable.status, "pending_payment"),
        eq(restaurantOrdersTable.stockReleased, false),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!changed) return;
}

/** Apply Stripe refund / partial refund to a restaurant order (idempotent). */
export async function markRestaurantOrderRefundedFromStripe(
  piId: string,
  opts?: { amountRefunded?: number; fullyRefunded?: boolean },
): Promise<void> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!order) return;
  if (order.paymentStatus === "refunded") return;

  const fully =
    opts?.fullyRefunded ??
    (opts?.amountRefunded != null &&
      (order.stripeChargeMinor ?? order.totalMinor) > 0 &&
      opts.amountRefunded >= (order.stripeChargeMinor ?? order.totalMinor));

  const [changed] = await db
    .update(restaurantOrdersTable)
    .set({
      paymentStatus: fully ? "refunded" : "partially_refunded",
      ...(fully ? { status: "refunded" } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, order.id),
        sql`${restaurantOrdersTable.paymentStatus} <> 'refunded'`,
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!changed) return;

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
export async function refundRestaurantOrder(
  orderId: number,
  actorId: number,
  reason?: string,
): Promise<{ ok: boolean; error?: string }> {
  const [order] = await db
    .select()
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.id, orderId))
    .limit(1);
  if (!order) return { ok: false, error: "Not found" };
  if (
    order.paymentStatus !== "paid" &&
    order.paymentStatus !== "partially_refunded"
  ) {
    return { ok: false, error: "Order is not paid" };
  }
  const intent = order.stripePaymentIntentId;
  if (!intent) return { ok: false, error: "Missing Stripe payment reference" };
  // Keep the operation stable across retries by different authorized actors.
  // Actor and reason belong to the application's order history.
  const [claimed] = await db
    .update(restaurantOrdersTable)
    .set({
      status: "refund_pending",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(restaurantOrdersTable.id, orderId),
        eq(restaurantOrdersTable.status, order.status),
        eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
      ),
    )
    .returning({ id: restaurantOrdersTable.id });
  if (!claimed)
    return { ok: false, error: "Order changed. Refresh and retry." };
  if (order.status !== "refund_pending") {
    try {
      await db.execute(sql`
        INSERT INTO restaurant_order_status_history (order_id, from_status, to_status, actor_id, note)
        VALUES (${orderId}, ${order.status}, 'refund_pending', ${actorId}, ${(reason || "").slice(0, 500)})
      `);
    } catch {
      logger.warn(
        { orderId, actorId },
        "Restaurant refund history unavailable",
      );
    }
  }
  try {
    const stripe = await getStripeClient();
    const refund = await stripe.refunds.create(
      {
        payment_intent: intent,
        reason: "requested_by_customer",
        metadata: {
          flexaModule: "restaurant",
          restaurantOrderId: String(orderId),
        },
      },
      { idempotencyKey: `restaurant-full-refund-v1-${intent}` },
    );
    if (refund.status === "succeeded") {
      await markRestaurantOrderRefundedFromStripe(intent, {
        fullyRefunded: true,
      });
      return { ok: true };
    }
    if (refund.status === "failed" || refund.status === "canceled") {
      await db
        .update(restaurantOrdersTable)
        .set({ status: order.status, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantOrdersTable.id, orderId),
            eq(restaurantOrdersTable.status, "refund_pending"),
            eq(restaurantOrdersTable.paymentStatus, order.paymentStatus),
          ),
        );
      return { ok: false, error: "Stripe refund failed" };
    }
    return { ok: true }; // Pending until a confirmed Stripe event arrives.
  } catch {
    logger.warn({ orderId, actorId }, "Restaurant refund needs reconciliation");
    return {
      ok: false,
      error: "Refund unconfirmed. Retry with the same order.",
    };
  }
}
