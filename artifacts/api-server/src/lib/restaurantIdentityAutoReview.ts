/**
 * Restaurant identity auto-review clock (5 minutes).
 * Submissions stay `pending_review` until the sweep flips them to `verified`
 * (admin reject still wins races while status remains pending_review).
 */

export const RESTAURANT_IDENTITY_AUTO_REVIEW_MS = 5 * 60 * 1000;

let clockNow: () => Date = () => new Date();

/** Test-only injectable clock. */
export function setRestaurantIdentityReviewClock(nowFn: () => Date): void {
  clockNow = nowFn;
}

export function resetRestaurantIdentityReviewClock(): void {
  clockNow = () => new Date();
}

export function restaurantIdentityReviewNow(): Date {
  return clockNow();
}

export function computeRestaurantIdentityAutoApproveAt(
  submittedAt: Date = restaurantIdentityReviewNow(),
): Date {
  return new Date(submittedAt.getTime() + RESTAURANT_IDENTITY_AUTO_REVIEW_MS);
}

export function isRestaurantIdentityReviewDue(
  submittedAt: Date | string | null | undefined,
  now: Date = restaurantIdentityReviewNow(),
): boolean {
  if (!submittedAt) return false;
  const due = computeRestaurantIdentityAutoApproveAt(
    submittedAt instanceof Date ? submittedAt : new Date(submittedAt),
  );
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() <= now.getTime();
}
