import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  RESTAURANT_IDENTITY_AUTO_REVIEW_MS,
  computeRestaurantIdentityAutoApproveAt,
  isRestaurantIdentityReviewDue,
  resetRestaurantIdentityReviewClock,
  setRestaurantIdentityReviewClock,
} from "../lib/restaurantIdentityAutoReview";

describe("restaurant identity 5-minute auto-review clock", () => {
  const t0 = new Date("2026-06-01T12:00:00.000Z");

  beforeEach(() => {
    setRestaurantIdentityReviewClock(() => new Date(t0));
  });

  afterEach(() => {
    resetRestaurantIdentityReviewClock();
  });

  it("computes auto-approve at exactly +5 minutes", () => {
    expect(computeRestaurantIdentityAutoApproveAt(t0).toISOString()).toBe(
      new Date(t0.getTime() + RESTAURANT_IDENTITY_AUTO_REVIEW_MS).toISOString(),
    );
  });

  it("is not due before 5 minutes and is due at/after 5 minutes", () => {
    expect(isRestaurantIdentityReviewDue(t0, new Date(t0.getTime() + RESTAURANT_IDENTITY_AUTO_REVIEW_MS - 1))).toBe(false);
    expect(isRestaurantIdentityReviewDue(t0, new Date(t0.getTime() + RESTAURANT_IDENTITY_AUTO_REVIEW_MS))).toBe(true);
    expect(isRestaurantIdentityReviewDue(t0, new Date(t0.getTime() + RESTAURANT_IDENTITY_AUTO_REVIEW_MS + 1))).toBe(true);
  });
});
