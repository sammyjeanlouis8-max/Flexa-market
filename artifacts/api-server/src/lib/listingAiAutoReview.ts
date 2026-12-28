/**
 * Market listing AI rapid review clock (16 minutes).
 * Pending listings get an `auto_approve_at`; the sweep re-runs AI then
 * auto-approves safe listings (or rejects clear high-risk violations).
 */
export const LISTING_AI_REVIEW_MIN_MS = 16 * 60 * 1000;
export const LISTING_AI_REVIEW_MAX_MS = LISTING_AI_REVIEW_MIN_MS;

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

/** Newly submitted pending listings become eligible for review at 16 minutes. */
export function computeListingAiAutoApproveAt(
  submittedAt: Date = listingAiReviewNow(),
  _legacyJitterMs?: number,
): Date {
  return new Date(submittedAt.getTime() + LISTING_AI_REVIEW_MIN_MS);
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
