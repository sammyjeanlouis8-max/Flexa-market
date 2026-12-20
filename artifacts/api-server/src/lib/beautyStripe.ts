import { and, eq, inArray, sql } from "drizzle-orm";
import { db, beautyAppointmentsTable, beautyNotificationsTable } from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import { canTransitionBeautyAppointment } from "./beautyAccess";

/** Create or reuse a Stripe PaymentIntent for a beauty appointment. */
export async function createBeautyPaymentIntent(input: {
  appointmentId: number;
  amountMinor: number;
  currency: string;
  customerId: number;
  businessId: number;
  mode: "full" | "deposit";
  idempotencyKey?: string | null;
}): Promise<{ clientSecret: string | null; paymentIntentId: string | null }> {
  const [existingAppt] = await db.select({
    id: beautyAppointmentsTable.id,
    stripePaymentIntentId: beautyAppointmentsTable.stripePaymentIntentId,
    paymentStatus: beautyAppointmentsTable.paymentStatus,
    paymentMode: beautyAppointmentsTable.paymentMode,
    currency: beautyAppointmentsTable.currency,
    totalMinor: beautyAppointmentsTable.totalMinor,
    depositMinorSnapshot: beautyAppointmentsTable.depositMinorSnapshot,
    customerId: beautyAppointmentsTable.customerId,
    businessId: beautyAppointmentsTable.businessId,
  }).from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, input.appointmentId))
    .limit(1);

  if (!existingAppt) return { clientSecret: null, paymentIntentId: null };
  const expected = input.mode === "deposit" ? existingAppt.depositMinorSnapshot : existingAppt.totalMinor;
  if (input.mode !== existingAppt.paymentMode || expected <= 0 || expected !== input.amountMinor ||
      input.currency.toUpperCase() !== existingAppt.currency.toUpperCase() ||
      input.businessId !== existingAppt.businessId || input.customerId !== existingAppt.customerId) {
    return { clientSecret: null, paymentIntentId: null };
  }
  if (!["unpaid", "failed", "canceled", "pending"].includes(existingAppt.paymentStatus)) {
    return {
      clientSecret: null,
      paymentIntentId: existingAppt.stripePaymentIntentId,
    };
  }

  try {
    const stripe = await getStripeClient();

    // Reuse an open PaymentIntent to prevent duplicate charges on retries.
    if (existingAppt.stripePaymentIntentId) {
      try {
        const existing = await stripe.paymentIntents.retrieve(existingAppt.stripePaymentIntentId);
        if (
          existing
          && ["requires_payment_method", "requires_confirmation", "requires_action"].includes(existing.status)
          && existing.amount === input.amountMinor
          && existing.currency === input.currency.toLowerCase()
        ) {
          return { clientSecret: existing.client_secret, paymentIntentId: existing.id };
        }
        // Keep processing and succeeded intents bound to this booking until reconciliation.
        if (existing.status !== "canceled") {
          return { clientSecret: null, paymentIntentId: existing.id };
        }
      } catch (retrieveErr) {
        logger.warn({ err: retrieveErr, appointmentId: input.appointmentId }, "Beauty PI lookup failed");
        return { clientSecret: null, paymentIntentId: existingAppt.stripePaymentIntentId };
      }
    }

    const pi = await stripe.paymentIntents.create(
      {
        amount: input.amountMinor,
        currency: input.currency.toLowerCase(),
        metadata: {
          flexaModule: "beauty",
          beautyAppointmentId: String(input.appointmentId),
          beautyBusinessId: String(input.businessId),
          customerId: String(input.customerId),
          paymentMode: input.mode,
        },
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: `beauty-appt-${input.appointmentId}-${input.mode}-${existingAppt.stripePaymentIntentId ?? "initial"}` },
    );
    const [bound] = await db.update(beautyAppointmentsTable).set({
      stripePaymentIntentId: pi.id,
      paymentStatus: "unpaid",
      updatedAt: new Date(),
    }).where(and(
      eq(beautyAppointmentsTable.id, input.appointmentId),
      inArray(beautyAppointmentsTable.paymentStatus, ["unpaid", "failed", "canceled", "pending"]),
      sql`${beautyAppointmentsTable.stripePaymentIntentId} IS NOT DISTINCT FROM ${existingAppt.stripePaymentIntentId}`,
    )).returning({ id: beautyAppointmentsTable.id });
    if (!bound) return { clientSecret: null, paymentIntentId: null };
    return { clientSecret: pi.client_secret, paymentIntentId: pi.id };
  } catch (err) {
    logger.warn({ err, appointmentId: input.appointmentId }, "Beauty PaymentIntent unavailable");
    return { clientSecret: null, paymentIntentId: null };
  }
}

/** Retrieve client_secret for an existing unpaid beauty PaymentIntent. */
export async function retrieveBeautyPaymentClientSecret(
  paymentIntentId: string | null | undefined,
): Promise<string | null> {
  if (!paymentIntentId) return null;
  try {
    const stripe = await getStripeClient();
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (["succeeded", "canceled"].includes(pi.status)) return null;
    return pi.client_secret;
  } catch (err) {
    logger.warn({ err, paymentIntentId }, "Beauty PI client_secret retrieve failed");
    return null;
  }
}

export async function markBeautyAppointmentPaidFromStripe(
  piId: string,
  amountReceived: number,
  currency: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      SELECT id FROM beauty_appointments
      WHERE stripe_payment_intent_id = ${piId}
      FOR UPDATE
    `);

    const [appt] = await tx.select().from(beautyAppointmentsTable)
      .where(eq(beautyAppointmentsTable.stripePaymentIntentId, piId))
      .limit(1);
    if (!appt) return;
    if (["paid", "deposit_paid", "refunded", "partial_refund"].includes(appt.paymentStatus)) return;

    const expectedDeposit = appt.depositMinorSnapshot || 0;
    const expectedFull = appt.totalMinor;
    const expected = appt.paymentMode === "deposit" ? expectedDeposit : expectedFull;
    const nextPayment = appt.paymentMode === "deposit" && expectedDeposit < expectedFull
      ? "deposit_paid" : "paid";
    if (!["deposit", "full"].includes(appt.paymentMode) || amountReceived !== expected || expected <= 0 || currency.toUpperCase() !== appt.currency.toUpperCase()) {
      logger.error({
        appointmentId: appt.id,
        expectedFull,
        expectedDeposit,
        got: amountReceived,
      }, "Beauty Stripe amount or currency mismatch");
      await tx.update(beautyAppointmentsTable).set({
        paymentStatus: "failed",
        updatedAt: new Date(),
      }).where(and(
        eq(beautyAppointmentsTable.id, appt.id),
        inArray(beautyAppointmentsTable.paymentStatus, ["unpaid", "processing", "failed", "canceled"]),
      ));
      return;
    }

    let nextStatus = appt.status;
    if (appt.status === "pending_confirmation" && canTransitionBeautyAppointment(appt.status, "confirmed")) {
      nextStatus = "confirmed";
    }

    const [updated] = await tx.update(beautyAppointmentsTable).set({
      paymentStatus: nextPayment,
      status: nextStatus,
      updatedAt: new Date(),
    }).where(and(
      eq(beautyAppointmentsTable.id, appt.id),
      inArray(beautyAppointmentsTable.paymentStatus, ["unpaid", "processing", "failed", "canceled", "pay_at_location"]),
    )).returning({ id: beautyAppointmentsTable.id });

    // Conditional update lost the race — another webhook already marked paid.
    if (!updated) return;

    await tx.insert(beautyNotificationsTable).values({
      userId: appt.customerId,
      businessId: appt.businessId,
      appointmentId: appt.id,
      type: "payment_confirmation",
      title: `Appointment #${appt.id} payment received`,
      body: nextPayment === "deposit_paid"
        ? "Your deposit was received. The remaining balance is due at the appointment."
        : "Payment received. Your appointment is confirmed.",
      href: "/beauty/my-appointments",
    });
  });
}

export async function markBeautyAppointmentPaymentFailed(piId: string): Promise<void> {
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.stripePaymentIntentId, piId))
    .limit(1);
  if (!appt || appt.paymentStatus === "paid" || appt.paymentStatus === "deposit_paid") return;
  await db.update(beautyAppointmentsTable).set({
    paymentStatus: "failed",
    updatedAt: new Date(),
  }).where(eq(beautyAppointmentsTable.id, appt.id));
}

/**
 * Authoritative server-side reconciliation against Stripe PaymentIntent status.
 * Never trust client URL params (`paid=1`) or browser dismissal as payment proof.
 */
export async function reconcileBeautyAppointmentPayment(
  appointmentId: number,
): Promise<{
  appointmentId: number;
  paymentStatus: string;
  appointmentStatus: string;
  stripeStatus: string | null;
  reconciled: boolean;
}> {
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, appointmentId))
    .limit(1);
  if (!appt) {
    throw Object.assign(new Error("NOT_FOUND"), { http: 404 });
  }
  if (["paid", "deposit_paid", "refunded", "partial_refund"].includes(appt.paymentStatus)) {
    return {
      appointmentId: appt.id,
      paymentStatus: appt.paymentStatus,
      appointmentStatus: appt.status,
      stripeStatus: null,
      reconciled: false,
    };
  }
  if (!appt.stripePaymentIntentId) {
    return {
      appointmentId: appt.id,
      paymentStatus: appt.paymentStatus,
      appointmentStatus: appt.status,
      stripeStatus: null,
      reconciled: false,
    };
  }

  const stripe = await getStripeClient();
  const pi = await stripe.paymentIntents.retrieve(appt.stripePaymentIntentId);

  if (pi.status === "succeeded") {
    await markBeautyAppointmentPaidFromStripe(
      pi.id,
      pi.amount_received || pi.amount || 0,
      pi.currency,
    );
  } else if (["canceled", "cancelled"].includes(pi.status)) {
    await markBeautyAppointmentPaymentFailed(pi.id);
    await db.update(beautyAppointmentsTable).set({
      paymentStatus: "canceled",
      updatedAt: new Date(),
    }).where(eq(beautyAppointmentsTable.id, appt.id));
  } else if (pi.status === "processing") {
    await db.update(beautyAppointmentsTable).set({
      paymentStatus: "processing",
      updatedAt: new Date(),
    }).where(eq(beautyAppointmentsTable.id, appt.id));
  }

  const [fresh] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, appointmentId))
    .limit(1);

  return {
    appointmentId: appt.id,
    paymentStatus: fresh?.paymentStatus ?? appt.paymentStatus,
    appointmentStatus: fresh?.status ?? appt.status,
    stripeStatus: pi.status,
    reconciled: pi.status === "succeeded" || pi.status === "canceled",
  };
}

export function beautyBusinessCancelRequiresRefund(paymentStatus: string): boolean {
  return paymentStatus === "paid" || paymentStatus === "deposit_paid";
}

export async function markBeautyAppointmentRefundedFromStripe(paymentIntentId: string): Promise<void> {
  await db.update(beautyAppointmentsTable).set({
    paymentStatus: "refunded",
    updatedAt: new Date(),
  }).where(and(
    eq(beautyAppointmentsTable.stripePaymentIntentId, paymentIntentId),
    inArray(beautyAppointmentsTable.paymentStatus, ["paid", "deposit_paid", "processing"]),
  ));
}

export async function refundBeautyAppointment(
  appointmentId: number,
  _actorId: number,
  reason?: string,
): Promise<{ ok: boolean; error?: string; refundStatus?: string }> {
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, appointmentId))
    .limit(1);
  if (!appt) return { ok: false, error: "Appointment not found" };
  if (appt.paymentStatus === "refunded") return { ok: true, refundStatus: "succeeded" };
  if (!beautyBusinessCancelRequiresRefund(appt.paymentStatus)) {
    return { ok: false, error: "No paid amount to refund" };
  }
  if (!appt.stripePaymentIntentId) {
    return { ok: false, error: "Paid appointment has no Stripe payment to refund" };
  }
  try {
    const stripe = await getStripeClient();
    const refund = await stripe.refunds.create({
      payment_intent: appt.stripePaymentIntentId,
      reason: "requested_by_customer",
      metadata: {
        flexaModule: "beauty",
        beautyAppointmentId: String(appointmentId),
        note: reason || "",
      },
    }, { idempotencyKey: `beauty-refund-${appointmentId}` });
    if (refund.status === "succeeded") {
      await db.update(beautyAppointmentsTable).set({
        paymentStatus: "refunded",
        updatedAt: new Date(),
      }).where(eq(beautyAppointmentsTable.id, appointmentId));
    }
    return { ok: true, refundStatus: refund.status ?? "pending" };
  } catch (err: any) {
    logger.error({ err, appointmentId }, "Beauty refund failed");
    return { ok: false, error: err?.message || "Refund failed" };
  }
}
