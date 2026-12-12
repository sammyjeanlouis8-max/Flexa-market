/**
 * Customer home-service chat / booking access.
 * Reuses userHasVerifiedIdentity — never a second IDV system.
 *
 * Rules:
 * - provider_location (shop): chat + booking allowed without customer IDV
 * - customer_location (home): requires approved identity
 * - digital: no customer IDV solely for contacting the seller
 */
import { userHasVerifiedIdentity } from "./userIdentityEligibility";

export type ServiceLocation =
  | "provider_location"
  | "customer_location"
  | "digital";

export type CustomerAccessResult = {
  allowed: boolean;
  requiresVerification: boolean;
  identityApproved: boolean;
  code: "ACCESS_GRANTED" | "CUSTOMER_IDENTITY_REQUIRED";
  location: ServiceLocation;
};

export function evaluateCustomerAccess(
  location: ServiceLocation,
  identityApproved: boolean,
): CustomerAccessResult {
  const requiresVerification = location === "customer_location";
  const allowed = !requiresVerification || identityApproved;
  return {
    allowed,
    requiresVerification,
    identityApproved,
    code: allowed ? "ACCESS_GRANTED" : "CUSTOMER_IDENTITY_REQUIRED",
    location,
  };
}

/**
 * Map persisted Flexa location strings to the canonical ServiceLocation enum.
 * `both` without an explicit customer choice stays provider_location (shop default)
 * so general inquiry chat is not blocked; callers must pass the selected mode
 * when the customer picks "at my location".
 */
export function normalizeServiceLocation(
  raw: string | null | undefined,
  selected?: string | null,
): ServiceLocation {
  const pick = String(selected || raw || "").trim().toLowerCase();
  if (
    pick === "remote" ||
    pick === "digital" ||
    pick === "online"
  ) {
    return "digital";
  }
  if (
    pick === "at_customer" ||
    pick === "customer_location" ||
    pick === "on_site" ||
    pick === "home" ||
    pick === "customer"
  ) {
    return "customer_location";
  }
  if (
    pick === "at_business" ||
    pick === "provider_location" ||
    pick === "shop" ||
    pick === "salon" ||
    pick === "studio"
  ) {
    return "provider_location";
  }
  if (pick === "both") {
    // Ambiguous offering: require explicit selection for home gating.
    const explicit = String(selected || "").trim().toLowerCase();
    if (
      explicit === "at_customer" ||
      explicit === "customer_location" ||
      explicit === "on_site" ||
      explicit === "home"
    ) {
      return "customer_location";
    }
    return "provider_location";
  }
  // Default: treat unknown/empty as provider location (do not over-block).
  return "provider_location";
}

/** True when the resolved location is a home visit. */
export function isHomeServiceLocation(raw: string | null | undefined): boolean {
  return normalizeServiceLocation(raw) === "customer_location";
}

export function customerIdentityRequiredPayload(access: CustomerAccessResult) {
  return {
    error: "Identity verification is required before requesting a home service",
    code: "CUSTOMER_IDENTITY_REQUIRED" as const,
    requiresVerification: true as const,
    identityApproved: access.identityApproved,
    location: access.location,
  };
}

export async function resolveCustomerIdentityApproved(userId: number): Promise<boolean> {
  const result = await userHasVerifiedIdentity(userId);
  return result.ok;
}

export async function evaluateCustomerHomeServiceAccess(opts: {
  userId: number;
  /** Offering / appointment / booking location snapshot */
  storedLocation?: string | null;
  /** Explicit customer selection (required when offering supports both) */
  selectedLocation?: string | null;
}): Promise<CustomerAccessResult> {
  const location = normalizeServiceLocation(opts.storedLocation, opts.selectedLocation);
  const identityApproved = await resolveCustomerIdentityApproved(opts.userId);
  return evaluateCustomerAccess(location, identityApproved);
}
