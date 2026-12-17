/**
 * Market listing AI rapid review clock (5–10 minutes).
 * Pending listings get an `auto_approve_at`; the sweep re-runs AI then
 * auto-approves safe listings (or rejects clear high-risk violations).
 */
export const LISTING_AI_REVIEW_MIN_MS = 5 * 60 * 1000;
export const LISTING_AI_REVIEW_MAX_MS = 10 * 60 * 1000;

let clockNow: () => Date = () => new Date();

/** Test-only injectable clock. */
export function setListingAiReviewClock(nowFn: () => Date): void {
  clockNow = nowFn;
}

export function resetListingAiReviewClock(): void {
  clockNow = () => new Date();
}

export function listingAiReviewNow(): Date {
  return clockNow();
}

/** Random delay in [5, 10] minutes so reviews don't all fire together. */
export function computeListingAiAutoApproveAt(
  submittedAt: Date = listingAiReviewNow(),
  jitterMs?: number,
): Date {
  const span = LISTING_AI_REVIEW_MAX_MS - LISTING_AI_REVIEW_MIN_MS;
  const jitter =
    typeof jitterMs === "number" && Number.isFinite(jitterMs)
      ? Math.max(0, Math.min(span, Math.floor(jitterMs)))
      : Math.floor(Math.random() * (span + 1));
  return new Date(submittedAt.getTime() + LISTING_AI_REVIEW_MIN_MS + jitter);
}

export function isListingAiReviewDue(
  autoApproveAt: Date | string | null | undefined,
  now: Date = listingAiReviewNow(),
): boolean {
  if (!autoApproveAt) return false;
  const due = autoApproveAt instanceof Date ? autoApproveAt : new Date(autoApproveAt);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() <= now.getTime();
}

export function startListingAiReviewClock(submittedAt: Date = listingAiReviewNow()) {
  return {
    autoApproveAt: computeListingAiAutoApproveAt(submittedAt),
  };
}
