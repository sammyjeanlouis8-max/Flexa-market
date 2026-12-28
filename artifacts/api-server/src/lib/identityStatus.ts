/**
 * Canonical identity verification lifecycle (Flexa-wide).
 * Maps legacy / module-specific strings onto a shared vocabulary without
 * requiring a destructive schema migration.
 */

export const IDENTITY_STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "UNDER_REVIEW",
  "VERIFIED",
  "REJECTED",
  "ADDITIONAL_INFORMATION_REQUIRED",
  "EXPIRED",
] as const;

export type IdentityStatusCanonical = (typeof IDENTITY_STATUSES)[number];

/** Normalize DB / API identity status into the canonical set. */
export function toCanonicalIdentityStatus(raw: unknown): IdentityStatusCanonical {
  const v = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
  if (!v || v === "unverified" || v === "not_started" || v === "none") return "NOT_STARTED";
  if (v === "in_progress" || v === "draft" || v === "started") return "IN_PROGRESS";
  if (v === "pending_review" || v === "pending" || v === "under_review" || v === "submitted") {
    return "UNDER_REVIEW";
  }
  if (v === "verified" || v === "approved" || v === "complete") return "VERIFIED";
  if (v === "rejected" || v === "denied") return "REJECTED";
  if (
    v === "additional_information_required" ||
    v === "needs_more_info" ||
    v === "info_required" ||
    v === "more_info"
  ) {
    return "ADDITIONAL_INFORMATION_REQUIRED";
  }
  if (v === "expired") return "EXPIRED";
  return "NOT_STARTED";
}

/** Persistable DB value for seller_identity_profiles.identity_status. */
export function toDbIdentityStatus(canonical: IdentityStatusCanonical): string {
  switch (canonical) {
    case "NOT_STARTED":
      return "unverified";
    case "IN_PROGRESS":
      return "in_progress";
    case "UNDER_REVIEW":
      return "pending_review";
    case "VERIFIED":
      return "verified";
    case "REJECTED":
      return "rejected";
    case "ADDITIONAL_INFORMATION_REQUIRED":
      return "additional_information_required";
    case "EXPIRED":
      return "expired";
    default:
      return "unverified";
  }
}
