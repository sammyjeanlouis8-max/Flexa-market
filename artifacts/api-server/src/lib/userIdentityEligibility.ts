/**
 * Cross-module personal identity eligibility.
 * Once a user is verified in Market KYC, seller IDV (wholesale/autoparts),
 * Restaurant, Beauty, or Services, they are eligible everywhere else.
 * Business/depot docs stay module-specific.
 */
import { and, eq, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  sellerIdentityProfilesTable,
  restaurantsTable,
  restaurantIdentityVerificationsTable,
  beautyBusinessesTable,
  servicesBusinessesTable,
} from "@workspace/db";

export type VerifiedIdentitySource =
  | "market_kyc"
  | "seller_profile"
  | "restaurant"
  | "beauty"
  | "services";

export type VerifiedIdentityResult = {
  ok: boolean;
  source: VerifiedIdentitySource | null;
};

const VERIFIED = new Set(["verified", "approved"]);

export async function userHasVerifiedIdentity(userId: number): Promise<VerifiedIdentityResult> {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return { ok: false, source: null };
  }

  const [user] = await db
    .select({ kycStatus: sql<string>`kyc_status`, expired: sql<boolean>`kyc_expires_at <= now()`, banned: usersTable.isBanned })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  // A negative central decision overrides copied module approvals.
  if (!user || user.banned || user.expired || !["approved","not_submitted","not_verified"].includes(String(user.kycStatus).toLowerCase())) {
    return {ok:false,source:null};
  }
  if (String(user?.kycStatus || "").toLowerCase() === "approved") {
    return { ok: true, source: "market_kyc" };
  }

  const [seller] = await db
    .select({ identityStatus: sellerIdentityProfilesTable.identityStatus })
    .from(sellerIdentityProfilesTable)
    .where(eq(sellerIdentityProfilesTable.userId, userId))
    .limit(1);
  if (VERIFIED.has(String(seller?.identityStatus || "").toLowerCase())) {
    return { ok: true, source: "seller_profile" };
  }

  const [restaurant] = await db
    .select({ id: restaurantsTable.id })
    .from(restaurantsTable)
    .where(and(
      eq(restaurantsTable.ownerId, userId),
      eq(restaurantsTable.identityStatus, "verified"),
    ))
    .limit(1);
  if (restaurant) return { ok: true, source: "restaurant" };

  // Also honor a verified restaurant IDV submission even if the restaurant row
  // status drifted (older admin flows / partial updates).
  const [restaurantIdv] = await db
    .select({ id: restaurantIdentityVerificationsTable.id })
    .from(restaurantIdentityVerificationsTable)
    .where(and(
      eq(restaurantIdentityVerificationsTable.userId, userId),
      eq(restaurantIdentityVerificationsTable.status, "verified"),
    ))
    .limit(1);
  if (restaurantIdv) return { ok: true, source: "restaurant" };

  const [beauty] = await db
    .select({ id: beautyBusinessesTable.id })
    .from(beautyBusinessesTable)
    .where(and(
      eq(beautyBusinessesTable.ownerId, userId),
      eq(beautyBusinessesTable.identityStatus, "verified"),
    ))
    .limit(1);
  if (beauty) return { ok: true, source: "beauty" };

  const [services] = await db
    .select({ id: servicesBusinessesTable.id })
    .from(servicesBusinessesTable)
    .where(and(
      eq(servicesBusinessesTable.ownerId, userId),
      eq(servicesBusinessesTable.identityStatus, "verified"),
    ))
    .limit(1);
  if (services) return { ok: true, source: "services" };

  return { ok: false, source: null };
}

/** True when local module status is already verified/approved. */
export function isLocalIdentityVerified(status: string | null | undefined): boolean {
  return VERIFIED.has(String(status || "").toLowerCase());
}
