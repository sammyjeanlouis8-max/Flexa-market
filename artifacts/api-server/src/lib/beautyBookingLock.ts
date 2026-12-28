/**
 * Concurrency-safe slot locking for Séduire Beauty appointments.
 * Advisory locks serialize writers per professional; exclusion constraints
 * (startup migration) provide DB-level overlap rejection as a hard backstop.
 */
import { and, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db, beautyAppointmentsTable } from "@workspace/db";
import {
  BEAUTY_BLOCKING_APPOINTMENT_STATUSES,
  canTransitionBeautyAppointment,
} from "./beautyAccess";

/** Serialize booking/reschedule writers for one professional (or business-wide null-pro queue). */
export async function acquireBeautySlotLock(
  tx: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> },
  input: { businessId: number; professionalId: number | null },
): Promise<void> {
  const key = input.professionalId != null
    ? `beauty-slot-pro-${input.professionalId}`
    : `beauty-slot-biz-${input.businessId}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * Expire abandoned payment-pending appointments whose reservation window elapsed.
 * Releases calendar capacity so concurrent bookers can take the slot.
 */
export async function expireAbandonedBeautyAppointments(opts?: {
  businessId?: number;
  professionalId?: number | null;
  now?: Date;
}): Promise<number> {
  const now = opts?.now ?? new Date();
  const conditions = [
    eq(beautyAppointmentsTable.status, "pending_confirmation"),
    inArray(beautyAppointmentsTable.paymentStatus, ["unpaid", "failed"]),
    isNotNull(beautyAppointmentsTable.reservationExpiresAt),
    lte(beautyAppointmentsTable.reservationExpiresAt, now),
  ];
  if (opts?.businessId != null) {
    conditions.push(eq(beautyAppointmentsTable.businessId, opts.businessId));
  }
  if (opts?.professionalId != null) {
    conditions.push(eq(beautyAppointmentsTable.professionalId, opts.professionalId));
  }

  const expired = await db.select({
    id: beautyAppointmentsTable.id,
    status: beautyAppointmentsTable.status,
  }).from(beautyAppointmentsTable).where(and(...conditions)).limit(200);

  let count = 0;
  for (const row of expired) {
    if (!canTransitionBeautyAppointment(row.status, "expired")) continue;
    const [updated] = await db.update(beautyAppointmentsTable).set({
      status: "expired",
      paymentStatus: "expired",
      updatedAt: now,
    }).where(and(
      eq(beautyAppointmentsTable.id, row.id),
      eq(beautyAppointmentsTable.status, "pending_confirmation"),
    )).returning({ id: beautyAppointmentsTable.id });
    if (updated) count += 1;
  }
  return count;
}

export function beautyBlockingStatuses(): string[] {
  return [...BEAUTY_BLOCKING_APPOINTMENT_STATUSES];
}
