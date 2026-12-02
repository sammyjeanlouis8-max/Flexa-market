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
 * Payment status is tracked separately.
 */
export const SERVICES_BOOKING_TRANSITIONS: Record<string, string[]> = {
  pending_confirmation: ["confirmed", "cancelled_by_customer", "cancelled_by_business", "expired"],
  confirmed: ["checked_in", "in_progress", "cancelled_by_customer", "cancelled_by_business", "rescheduled", "no_show"],
  checked_in: ["in_progress", "cancelled_by_business", "no_show"],
  in_progress: ["completed", "cancelled_by_business"],
  completed: [],
  cancelled_by_customer: [],
  cancelled_by_business: [],
  rescheduled: ["confirmed", "cancelled_by_customer", "cancelled_by_business"],
  no_show: [],
  expired: [],
};

export function canTransitionServicesBooking(from: string, to: string): boolean {
  const allowed = SERVICES_BOOKING_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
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
  "pending_confirmation",
  "confirmed",
  "checked_in",
  "in_progress",
  "rescheduled",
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
