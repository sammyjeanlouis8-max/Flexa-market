/**
 * Flexa Auto Parts public launch gate.
 * Keep in sync with marketplace + mobile `AUTOPARTS_PUBLIC_LAUNCH` when those land.
 *
 * While false: Super Admin ONLY (not regular Admin / Moderator).
 * Intentionally avoids importing auth middleware (SESSION_SECRET side effects).
 */
export const AUTOPARTS_PUBLIC_LAUNCH = true;

function roleOf(user: { role?: string | null } | null | undefined): string {
  return String(user?.role || "").trim().toLowerCase().replace(/[\s-_]+/g, "");
}

/** Super Admin only — used when public launch is false. */
export function canAccessAutopartsStaff(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return roleOf(user) === "superadmin";
}

export function canAccessAutoparts(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
): boolean {
  return AUTOPARTS_PUBLIC_LAUNCH || canAccessAutopartsStaff(user);
}

export const AUTOPARTS_STORE_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "additional_info_required",
  "approved",
  "rejected",
  "suspended",
] as const;

export type AutopartsStoreStatus = (typeof AUTOPARTS_STORE_STATUSES)[number];

/** Statuses that may appear in public discover listings. */
export const AUTOPARTS_PUBLIC_STORE_STATUSES = new Set(["approved"]);

export const AUTOPARTS_STORE_TRANSITIONS: Record<string, string[]> = {
  draft: ["submitted"],
  submitted: ["under_review", "additional_info_required", "approved", "rejected"],
  under_review: ["additional_info_required", "approved", "rejected", "suspended"],
  additional_info_required: ["submitted", "under_review", "rejected"],
  approved: ["suspended", "under_review"],
  rejected: ["draft", "submitted"],
  suspended: ["approved", "under_review"],
};

export function canTransitionAutopartsStore(from: string, to: string): boolean {
  const allowed = AUTOPARTS_STORE_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export const AUTOPARTS_LISTING_STATUSES = ["draft", "published", "unpublished"] as const;
export type AutopartsListingStatus = (typeof AUTOPARTS_LISTING_STATUSES)[number];

export const AUTOPARTS_LISTING_TRANSITIONS: Record<string, string[]> = {
  draft: ["published"],
  published: ["unpublished"],
  unpublished: ["published", "draft"],
};

export function canTransitionAutopartsListing(from: string, to: string): boolean {
  const allowed = AUTOPARTS_LISTING_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export const AUTOPARTS_CONDITIONS = ["new", "used", "refurbished", "remanufactured"] as const;

export const AUTOPARTS_FITMENT_STATUSES = ["verified", "possible", "unknown"] as const;

export const AUTOPARTS_IDENTIFIER_TYPES = [
  "barcode",
  "gtin",
  "upc",
  "ean",
  "oem",
  "mpn",
  "flexa_qr",
] as const;

export const SMART_SCAN_MODES = ["photo", "barcode", "qr", "manual"] as const;

export const PART_REQUEST_STATUSES = ["open", "matched", "closed", "cancelled"] as const;
export const PART_OFFER_STATUSES = ["pending", "accepted", "declined", "withdrawn"] as const;
