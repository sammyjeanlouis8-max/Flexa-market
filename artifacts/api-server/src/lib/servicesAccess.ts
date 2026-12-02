/**
 * Flexa Services public launch gate.
 * Keep in sync with marketplace + mobile `SERVICES_PUBLIC_LAUNCH` when those land.
 *
 * While false: Super Admin ONLY (not regular Admin / Moderator).
 * Intentionally avoids importing auth middleware (SESSION_SECRET side effects).
 */
export const SERVICES_PUBLIC_LAUNCH = true;

/** Default discovery / travel radius — ~10 miles. */
export const SERVICES_DEFAULT_RADIUS_KM = 16.1;
export const SERVICES_DEFAULT_RADIUS_MI = 10;

function roleOf(user: { role?: string | null } | null | undefined): string {
  return String(user?.role || "").trim().toLowerCase().replace(/[\s-_]+/g, "");
}

/** Super Admin only — used when public launch is false. */
export function canAccessServicesStaff(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return roleOf(user) === "superadmin";
}

export function canAccessServicesModule(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
): boolean {
  return SERVICES_PUBLIC_LAUNCH || canAccessServicesStaff(user);
}

/** Anyone authenticated may create a services catalog / business listing. */
export function canCreateServicesCatalog(
  _user?: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null,
): boolean {
  return true;
}

export const SERVICES_APPLICATION_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "additional_info_required",
  "approved",
  "rejected",
  "suspended",
  "closed",
] as const;

export type ServicesApplicationStatus = (typeof SERVICES_APPLICATION_STATUSES)[number];

/** Statuses that may appear in public discover listings. */
export const SERVICES_PUBLIC_LISTING_STATUSES = new Set(["approved"]);

export const SERVICES_BUSINESS_TYPES = [
  "independent",
  "company",
  "franchise",
  "mobile",
] as const;

export type ServicesBusinessType = (typeof SERVICES_BUSINESS_TYPES)[number];

/**
 * Booking lifecycle transitions (server-validated).
 * Canonical: requested → confirmed → on_the_way → arrived → in_progress → completed
 * Also: cancelled | disputed from appropriate states.
 * Legacy aliases kept for back-compat during migration.
 * Payment status is tracked separately.
 */
export const SERVICES_BOOKING_TRANSITIONS: Record<string, string[]> = {
  requested: ["confirmed", "cancelled", "disputed", "expired", "cancelled_by_customer", "cancelled_by_business"],
  pending_confirmation: ["confirmed", "cancelled", "disputed", "expired", "cancelled_by_customer", "cancelled_by_business"],
  confirmed: [
    "on_the_way",
    "arrived",
    "checked_in",
    "cancelled",
    "disputed",
    "rescheduled",
    "no_show",
    "cancelled_by_customer",
    "cancelled_by_business",
  ],
  on_the_way: ["arrived", "checked_in", "cancelled", "disputed", "no_show", "cancelled_by_business"],
  arrived: ["in_progress", "cancelled", "disputed", "no_show", "cancelled_by_business"],
  checked_in: ["in_progress", "cancelled", "disputed", "no_show", "cancelled_by_business"],
  in_progress: ["completed", "cancelled", "disputed", "cancelled_by_business"],
  completed: [],
  cancelled: [],
  cancelled_by_customer: [],
  cancelled_by_business: [],
  disputed: ["cancelled", "completed"],
  rescheduled: ["confirmed", "cancelled", "cancelled_by_customer", "cancelled_by_business"],
  no_show: [],
  expired: [],
};

/** Normalize legacy booking statuses to the canonical set. */
export function normalizeServicesBookingStatus(status: string): string {
  const s = String(status || "").trim().toLowerCase();
  if (s === "pending_confirmation") return "requested";
  if (s === "checked_in") return "arrived";
  if (s === "cancelled_by_customer" || s === "cancelled_by_business") return "cancelled";
  return s;
}

export function canTransitionServicesBooking(from: string, to: string): boolean {
  const fromN = normalizeServicesBookingStatus(from);
  const toN = normalizeServicesBookingStatus(to);
  // Allow legacy "to" names that map onto the same canonical target.
  const candidates = new Set([to, toN]);
  if (to === "cancelled_by_customer" || to === "cancelled_by_business") candidates.add("cancelled");
  if (to === "checked_in") candidates.add("arrived");
  if (to === "pending_confirmation") candidates.add("requested");

  const fromKeys = fromN === from ? [from] : [from, fromN];
  for (const key of fromKeys) {
    const allowed = SERVICES_BOOKING_TRANSITIONS[key];
    if (!allowed) continue;
    for (const c of candidates) {
      if (allowed.includes(c)) return true;
    }
  }
  return false;
}

/** Quote workflow transitions (server-validated). */
export const SERVICES_QUOTE_TRANSITIONS: Record<string, string[]> = {
  requested: ["quoted", "rejected", "cancelled_by_customer", "cancelled_by_business", "expired"],
  quoted: ["accepted", "rejected", "cancelled_by_customer", "cancelled_by_business", "expired"],
  accepted: ["converted_to_booking", "cancelled_by_customer", "cancelled_by_business"],
  rejected: [],
  cancelled_by_customer: [],
  cancelled_by_business: [],
  expired: [],
  converted_to_booking: [],
};

export function canTransitionServicesQuote(from: string, to: string): boolean {
  const allowed = SERVICES_QUOTE_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

/** Active bookings that block a staff member's calendar slot. */
export const SERVICES_BLOCKING_BOOKING_STATUSES = new Set([
  "requested",
  "pending_confirmation",
  "confirmed",
  "on_the_way",
  "arrived",
  "checked_in",
  "in_progress",
  "rescheduled",
  "disputed",
]);

/** Public discover visibility — approved, not catalog-only, not suspended/closed. */
export function isServicesBusinessPubliclyVisible(business: {
  status?: string | null;
  catalogOnly?: boolean | null;
}): boolean {
  if (!business) return false;
  if (business.catalogOnly) return false;
  return SERVICES_PUBLIC_LISTING_STATUSES.has(String(business.status || "").toLowerCase());
}

export const SERVICES_PRIVACY_NOTICE =
  "Your identification documents and selfie are strictly confidential. They are used to verify your identity and protect the Flexa Market community. Only authorized Flexa Market security and verification personnel can access this information. Your documents and selfie will never appear on your public Flexa Services profile.";
