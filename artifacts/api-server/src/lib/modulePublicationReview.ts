/**
 * 16-minute automatic publication review for Flexa modules:
 * Wholesale, Restaurant, Séduire Beauty, Flexa Services, Auto Parts.
 *
 * Draft / autosave never starts the clock — only an accepted Publish/Submit
 * action calls `startModuleReviewClock`. Auto-approve is atomic and only
 * applies while status is still `under_review` (admin reject wins races).
 */

export const MODULE_AUTO_REVIEW_MS = 16 * 60 * 1000;

export type ModulePublicationKey =
  | "wholesale"
  | "restaurant"
  | "beauty"
  | "services"
  | "autoparts";

export type ModuleReviewStatus = "under_review" | "approved" | "rejected";

export type ModuleEntityKind = "business" | "item";

let clockNow: () => Date = () => new Date();

/** Test-only injectable clock (server wall clock by default). */
export function setModuleReviewClock(nowFn: () => Date): void {
  clockNow = nowFn;
}

export function resetModuleReviewClock(): void {
  clockNow = () => new Date();
}

export function moduleReviewNow(): Date {
  return clockNow();
}

export function computeModuleAutoApproveAt(submittedAt: Date, now: Date = moduleReviewNow()): Date {
  return new Date(submittedAt.getTime() + MODULE_AUTO_REVIEW_MS);
}

export function isModuleReviewDue(autoApproveAt: Date | string | null | undefined, now: Date = moduleReviewNow()): boolean {
  if (!autoApproveAt) return false;
  const due = autoApproveAt instanceof Date ? autoApproveAt : new Date(autoApproveAt);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() <= now.getTime();
}

/** Fields written when a publish/submit is accepted by the server. */
export function startModuleReviewClock(submittedAt: Date = moduleReviewNow()) {
  const autoApproveAt = computeModuleAutoApproveAt(submittedAt);
  return {
    reviewStatus: "under_review" as const,
    status: "under_review" as const,
    reviewSubmittedAt: submittedAt,
    autoApproveAt,
    rejectionReason: null as string | null,
    rejectedAt: null as Date | null,
    rejectedBy: null as number | null,
  };
}

export function moduleReviewApiFields(input: {
  reviewStatus?: string | null;
  status?: string | null;
  reviewSubmittedAt?: Date | string | null;
  autoApproveAt?: Date | string | null;
  rejectionReason?: string | null;
  rejectedAt?: Date | string | null;
  rejectedBy?: number | null;
}) {
  const statusRaw = String(input.reviewStatus || input.status || "").toLowerCase();
  const underReview = statusRaw === "under_review" || statusRaw === "submitted";
  const rejected = statusRaw === "rejected";
  const approved =
    statusRaw === "approved" ||
    statusRaw === "published" ||
    statusRaw === "verified" ||
    statusRaw === "active";

  let reviewStatus: ModuleReviewStatus | "submitted" | string = statusRaw || "draft";
  if (underReview) reviewStatus = "under_review";
  else if (rejected) reviewStatus = "rejected";
  else if (approved) reviewStatus = "approved";

  const submittedAt = toIso(input.reviewSubmittedAt);
  const autoApproveAt = toIso(input.autoApproveAt);
  const now = moduleReviewNow().getTime();
  const autoMs = autoApproveAt ? Math.max(0, new Date(autoApproveAt).getTime() - now) : null;

  return {
    reviewStatus,
    underReview,
    reviewSubmittedAt: submittedAt,
    autoApproveAt,
    autoApproveInMs: underReview ? autoMs : null,
    rejectionReason: input.rejectionReason ?? null,
    rejectedAt: toIso(input.rejectedAt),
    rejectedBy: input.rejectedBy ?? null,
  };
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function isPubliclyVisibleModulePublication(input: {
  reviewStatus?: string | null;
  status?: string | null;
}): boolean {
  const fields = moduleReviewApiFields(input);
  return fields.reviewStatus === "approved";
}

/** Admin reject payload — clears the auto-approve clock. */
export function rejectModuleReviewFields(opts: {
  reason: string;
  rejectedBy: number;
  rejectedAt?: Date;
}) {
  const rejectedAt = opts.rejectedAt ?? moduleReviewNow();
  return {
    reviewStatus: "rejected" as const,
    status: "rejected" as const,
    rejectionReason: String(opts.reason || "").trim().slice(0, 2000) || "Rejected by admin",
    rejectedAt,
    rejectedBy: opts.rejectedBy,
    autoApproveAt: null as Date | null,
  };
}

export function approveModuleReviewFields(opts?: { approvedAt?: Date; bySystem?: boolean }) {
  const approvedAt = opts?.approvedAt ?? moduleReviewNow();
  return {
    reviewStatus: "approved" as const,
    publishedAt: approvedAt,
    rejectedAt: null as Date | null,
    rejectedBy: null as number | null,
    rejectionReason: null as string | null,
    autoApproveAt: null as Date | null,
  };
}

export const MODULE_PUBLICATION_KEYS: ModulePublicationKey[] = [
  "wholesale",
  "restaurant",
  "beauty",
  "services",
  "autoparts",
];

export function normalizeModulePublicationKey(raw: unknown): ModulePublicationKey | null {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "wholesale" || v === "flexa_wholesale") return "wholesale";
  if (v === "restaurant" || v === "restaurants" || v === "flexa_restaurant") return "restaurant";
  if (v === "beauty" || v === "seduire" || v === "séduire" || v === "seduire_beauty") return "beauty";
  if (v === "services" || v === "flexa_services") return "services";
  if (v === "autoparts" || v === "auto_parts" || v === "auto-parts") return "autoparts";
  return null;
}
