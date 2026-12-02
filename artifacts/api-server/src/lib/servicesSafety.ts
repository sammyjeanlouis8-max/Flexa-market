/**
 * Flexa Services SAFETY helpers — PIN hashing, eligibility gates, alert types.
 */
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  servicesBusinessesTable,
  servicesBusinessCategoriesTable,
  servicesCategoriesTable,
  servicesLicensesTable,
  servicesBookingPinsTable,
  servicesSafetyAuditLogsTable,
  servicesNotificationsTable,
} from "@workspace/db";

export const SERVICES_INPERSON_STATUSES = [
  "requested",
  "confirmed",
  "on_the_way",
  "arrived",
  "in_progress",
  "completed",
  "cancelled",
  "disputed",
] as const;

export const SAFETY_ALERT_TYPES = [
  "overdue",
  "no_show",
  "long_running",
  "pin_recovery",
  "incident",
  "emergency",
  "other",
] as const;

export type SafetyAlertType = (typeof SAFETY_ALERT_TYPES)[number];

export const SAFETY_ALERT_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const SAFETY_ALERT_STATUSES = [
  "open",
  "acknowledged",
  "investigating",
  "escalated",
  "resolved",
] as const;

const PIN_KEYLEN = 64;

export function generateNumericPin(digits = 6): string {
  const max = 10 ** digits;
  const n = randomInt(0, max);
  return String(n).padStart(digits, "0");
}

export function hashPin(pin: string, salt?: string): { hash: string; salt: string } {
  const useSalt = salt ?? randomBytes(16).toString("hex");
  const derived = scryptSync(String(pin), useSalt, PIN_KEYLEN);
  return { hash: derived.toString("hex"), salt: useSalt };
}

export function verifyPin(pin: string, hash: string, salt: string): boolean {
  try {
    const derived = scryptSync(String(pin), salt, PIN_KEYLEN);
    const a = Buffer.from(derived.toString("hex"), "hex");
    const b = Buffer.from(hash, "hex");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function generateBookingRef(bookingId?: number): string {
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  const idPart = bookingId != null ? String(bookingId) : String(randomInt(1000, 9999));
  return `FS-${idPart}-${suffix}`;
}

export function isInPersonServiceLocation(location: string | null | undefined): boolean {
  const loc = String(location || "").toLowerCase();
  return loc === "at_customer" || loc === "both";
}

export type CustomerEligibility = {
  ok: boolean;
  isPhoneVerified: boolean;
  kycStatus: string;
  reasons: string[];
};

export async function canCustomerConfirmInPerson(userId: number): Promise<CustomerEligibility> {
  const [user] = await db.select({
    isPhoneVerified: usersTable.isPhoneVerified,
    kycStatus: sql<string>`kyc_status`,
  }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);

  const isPhoneVerified = !!user?.isPhoneVerified;
  const kycStatus = String(user?.kycStatus || "not_submitted").toLowerCase();
  const reasons: string[] = [];
  if (!isPhoneVerified) reasons.push("phone_not_verified");
  if (kycStatus !== "approved") reasons.push("kyc_not_approved");
  return {
    ok: reasons.length === 0,
    isPhoneVerified,
    kycStatus,
    reasons,
  };
}

export type ProfessionalEligibility = {
  ok: boolean;
  identityStatus: string;
  businessStatus: string;
  ownerPhoneVerified: boolean;
  licensesOk: boolean;
  requiresLicense: boolean;
  reasons: string[];
};

export async function canProfessionalAccept(businessId: number): Promise<ProfessionalEligibility> {
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!biz) {
    return {
      ok: false,
      identityStatus: "unknown",
      businessStatus: "unknown",
      ownerPhoneVerified: false,
      licensesOk: false,
      requiresLicense: false,
      reasons: ["business_not_found"],
    };
  }

  const [owner] = await db.select({
    isPhoneVerified: usersTable.isPhoneVerified,
  }).from(usersTable).where(eq(usersTable.id, biz.ownerId)).limit(1);

  const identityStatus = String(biz.identityStatus || "").toLowerCase();
  const businessStatus = String(biz.status || "").toLowerCase();
  const ownerPhoneVerified = !!owner?.isPhoneVerified;
  const identityOk = identityStatus === "verified" || identityStatus === "approved";
  const businessOk = businessStatus === "approved";

  const catRows = await db.select({
    requiresLicense: servicesCategoriesTable.requiresLicense,
    categoryId: servicesCategoriesTable.id,
  }).from(servicesBusinessCategoriesTable)
    .innerJoin(
      servicesCategoriesTable,
      eq(servicesBusinessCategoriesTable.categoryId, servicesCategoriesTable.id),
    )
    .where(eq(servicesBusinessCategoriesTable.businessId, businessId));

  const requiresLicense = catRows.some((c) => c.requiresLicense)
    || !!biz.licenseNumber
    || biz.licenseVerified;

  let licensesOk = true;
  if (requiresLicense) {
    if (biz.licenseVerified) {
      licensesOk = true;
    } else {
      const licenses = await db.select({
        status: servicesLicensesTable.status,
      }).from(servicesLicensesTable)
        .where(eq(servicesLicensesTable.businessId, businessId));
      licensesOk = licenses.some((l) => String(l.status).toLowerCase() === "verified");
    }
  }

  const reasons: string[] = [];
  if (!identityOk) reasons.push("identity_not_verified");
  if (!businessOk) reasons.push("business_not_approved");
  if (!ownerPhoneVerified) reasons.push("owner_phone_not_verified");
  if (requiresLicense && !licensesOk) reasons.push("license_not_verified");

  return {
    ok: reasons.length === 0,
    identityStatus,
    businessStatus,
    ownerPhoneVerified,
    licensesOk,
    requiresLicense,
    reasons,
  };
}

export function pinExpiryFromNow(hours = 72): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

export function fingerprintForAudit(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 16);
}

/** Statuses where a dispute may be opened. */
export const SERVICES_DISPUTABLE_STATUSES = new Set([
  "confirmed",
  "on_the_way",
  "arrived",
  "checked_in",
  "in_progress",
  "completed",
]);

/** Statuses where cancellation is allowed. */
export const SERVICES_CANCELLABLE_STATUSES = new Set([
  "requested",
  "pending_confirmation",
  "confirmed",
  "on_the_way",
  "arrived",
  "checked_in",
  "in_progress",
  "rescheduled",
]);

export async function loadCustomerKycSnapshot(userId: number): Promise<{
  kycStatus: string;
  isPhoneVerified: boolean;
  verifiedAt: Date | null;
}> {
  const elig = await canCustomerConfirmInPerson(userId);
  return {
    kycStatus: elig.kycStatus,
    isPhoneVerified: elig.isPhoneVerified,
    verifiedAt: elig.ok ? new Date() : null,
  };
}

/** Issue start+end PIN hashes. Returns clear PINs once for customer delivery. */
export async function issueServicesBookingPins(bookingId: number, actorId?: number | null): Promise<{
  startPin: string;
  endPin: string;
  expiresAt: Date;
}> {
  const startPin = generateNumericPin(6);
  const endPin = generateNumericPin(6);
  const expiresAt = pinExpiryFromNow(72);
  const start = hashPin(startPin);
  const end = hashPin(endPin);

  await db.update(servicesBookingPinsTable).set({
    invalidatedAt: new Date(),
    updatedAt: new Date(),
  }).where(and(
    eq(servicesBookingPinsTable.bookingId, bookingId),
    isNull(servicesBookingPinsTable.usedAt),
    isNull(servicesBookingPinsTable.invalidatedAt),
  ));

  await db.insert(servicesBookingPinsTable).values([
    {
      bookingId,
      pinType: "start",
      pinHash: start.hash,
      salt: start.salt,
      expiresAt,
    },
    {
      bookingId,
      pinType: "end",
      pinHash: end.hash,
      salt: end.salt,
      expiresAt,
    },
  ]);

  await db.insert(servicesSafetyAuditLogsTable).values({
    actorId: actorId ?? null,
    action: "pins_issued",
    entityType: "booking",
    entityId: bookingId,
    meta: { expiresAt: expiresAt.toISOString() },
  });

  return { startPin, endPin, expiresAt };
}

export async function notifyCustomerPins(input: {
  customerId: number;
  businessId: number;
  bookingId: number;
  startPin: string;
  endPin: string;
  expiresAt: Date;
}): Promise<void> {
  await db.insert(servicesNotificationsTable).values({
    userId: input.customerId,
    businessId: input.businessId,
    bookingId: input.bookingId,
    type: "booking_pins",
    title: `Safety PINs for booking #${input.bookingId}`,
    body: `Start PIN: ${input.startPin} · End PIN: ${input.endPin}. Share only at the service. Expires ${input.expiresAt.toISOString()}.`,
    href: "/services/my-bookings",
  });
}
