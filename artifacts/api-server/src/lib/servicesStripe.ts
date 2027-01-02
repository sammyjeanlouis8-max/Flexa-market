import { prepareModulePayout, storeModulePayout } from "./moduleSellerSettlement";
import { modulePayoutMetadata } from "./moduleSellerPayoutPolicy";
import { eq } from "drizzle-orm";
import { db, servicesBookingsTable, servicesNotificationsTable } from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import { canTransitionServicesBooking } from "./servicesAccess";
import {
  isInPersonServiceLocation,
  issueServicesBookingPins,
  notifyCustomerPins,
} from "./servicesSafety";

/** Create a Stripe PaymentIntent for a services booking (0% commission until SA configures). */
export async function createServicesPaymentIntent(input: {
  bookingId: number;
  amountMinor: number;
  currency: string;
  customerId: number;
  businessId: number;
  mode: "full" | "deposit";
  idempotencyKey?: string | null;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null }> {
  await db.update(servicesBookingsTable).set({
    paymentStatus: "unpaid",
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.id, input.bookingId));

  try {
    const stripe = await getStripeClient();
    const payout = await prepareModulePayout(db, "services", input.bookingId, input.amountMinor, input.currency, input.mode);
    const pi = await stripe.paymentIntents.create(
      {
        amount: input.amountMinor,
        currency: input.currency.toLowerCase(),
        metadata: {
          flexaModule: "services",
          servicesBookingId: String(input.bookingId),
          ...(payout ? modulePayoutMetadata(payout) : {}),
          servicesBusinessId: String(input.businessId),
          customerId: String(input.customerId),
          paymentMode: input.mode,
        },
        automatic_payment_methods: { enabled: true },
      },
      input.idempotencyKey
        ? { idempotencyKey: `services-booking-${input.idempotencyKey}-${input.mode}` }
        : undefined,
    );
    await storeModulePayout(db, payout, "stripe", pi.id);
    await db.update(servicesBookingsTable).set({
      stripePaymentIntentId: pi.id,
      updatedAt: new Date(),
    }).where(eq(servicesBookingsTable.id, input.bookingId));
    return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
  } catch (err) {
    logger.warn({ err, bookingId: input.bookingId }, "Services PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null };
  }
}

export async function markServicesBookingPaidFromStripe(
  piId: string,
  amountReceived: number,
  _currency: string,
): Promise<void> {
  const [booking] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!booking) return;
  if (booking.paymentStatus === "paid" || booking.paymentStatus === "deposit_paid") return;

  const expectedDeposit = booking.depositMinorSnapshot || 0;
  const expectedFull = booking.totalMinor;
  let nextPayment: string;
  if (expectedDeposit > 0 && amountReceived === expectedDeposit && amountReceived < expectedFull) {
    nextPayment = "deposit_paid";
  } else if (amountReceived === expectedFull || (expectedDeposit === 0 && amountReceived === expectedFull)) {
    nextPayment = "paid";
  } else if (expectedDeposit > 0 && amountReceived === expectedFull) {
    nextPayment = "paid";
  } else {
    logger.error({
      bookingId: booking.id,
      expectedFull,
      expectedDeposit,
      got: amountReceived,
    }, "Services Stripe amount mismatch");
    await db.update(servicesBookingsTable).set({
      paymentStatus: "failed",
      updatedAt: new Date(),
    }).where(eq(servicesBookingsTable.id, booking.id));
    return;
  }

  let nextStatus = booking.status;
  if (
    (booking.status === "pending_confirmation" || booking.status === "requested")
    && canTransitionServicesBooking(booking.status, "confirmed")
  ) {
    nextStatus = "confirmed";
  }

  const becameConfirmed = nextStatus === "confirmed" && booking.status !== "confirmed";

  await db.update(servicesBookingsTable).set({
    paymentStatus: nextPayment,
    status: nextStatus,
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.id, booking.id));

  await db.insert(servicesNotificationsTable).values({
    userId: booking.customerId,
    businessId: booking.businessId,
    bookingId: booking.id,
    type: "payment_confirmation",
    title: `Booking #${booking.id} payment received`,
    body: nextPayment === "deposit_paid"
      ? "Your deposit was received. The remaining balance is due at the service."
      : "Payment received. Your booking is confirmed.",
    href: "/services/my-bookings",
  });

  if (becameConfirmed && isInPersonServiceLocation(booking.serviceLocation)) {
    try {
      const pins = await issueServicesBookingPins(booking.id, null);
      // Webhook has no customer HTTP response — persist clear PINs briefly for first delivery,
      // then customer my-notifications / reveal path must redact.
      await notifyCustomerPins({
        customerId: booking.customerId,
        businessId: booking.businessId,
        bookingId: booking.id,
        startPin: pins.startPin,
        endPin: pins.endPin,
        expiresAt: pins.expiresAt,
        persistClearPins: true,
      });
    } catch (err) {
      logger.warn({ err, bookingId: booking.id }, "Failed to issue services safety PINs after payment");
    }
  }
}

export async function markServicesBookingPaymentFailed(piId: string): Promise<void> {
  const [booking] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!booking || booking.paymentStatus === "paid" || booking.paymentStatus === "deposit_paid") return;
  await db.update(servicesBookingsTable).set({
    paymentStatus: "failed",
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.id, booking.id));
}

export function servicesBusinessCancelRequiresRefund(paymentStatus: string): boolean {
  return paymentStatus === "paid" || paymentStatus === "deposit_paid";
}

export async function markServicesBookingRefundedFromStripe(paymentIntentId: string): Promise<void> {
  await db.update(servicesBookingsTable).set({
    paymentStatus: "refunded",
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.stripePaymentIntentId, paymentIntentId));
}

export async function refundServicesBooking(
  bookingId: number,
  _actorId: number,
  reason?: string,
): Promise<{ ok: boolean; error?: string; refundStatus?: string }> {
  const [booking] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, bookingId))
    .limit(1);
  if (!booking) return { ok: false, error: "Booking not found" };
  if (booking.paymentStatus === "refunded") return { ok: true, refundStatus: "succeeded" };
  if (!servicesBusinessCancelRequiresRefund(booking.paymentStatus)) {
    return { ok: false, error: "No paid amount to refund" };
  }
  if (!booking.stripePaymentIntentId) {
    return { ok: false, error: "Paid booking has no Stripe payment to refund" };
  }
  try {
    const stripe = await getStripeClient();
    const refund = await stripe.refunds.create({
      payment_intent: booking.stripePaymentIntentId,
      reason: "requested_by_customer",
      metadata: {
        flexaModule: "services",
        servicesBookingId: String(bookingId),
        note: reason || "",
      },
    }, { idempotencyKey: `services-refund-${bookingId}` });
    if (refund.status === "succeeded") {
      await db.update(servicesBookingsTable).set({
        paymentStatus: "refunded",
        updatedAt: new Date(),
      }).where(eq(servicesBookingsTable.id, bookingId));
    }
    return { ok: true, refundStatus: refund.status ?? "pending" };
  } catch (err: any) {
    logger.error({ err, bookingId }, "Services refund failed");
    return { ok: false, error: err?.message || "Refund failed" };
  }
}
