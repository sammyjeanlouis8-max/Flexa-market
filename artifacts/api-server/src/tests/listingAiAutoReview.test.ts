import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LISTING_AI_REVIEW_MAX_MS,
  LISTING_AI_REVIEW_MIN_MS,
  computeListingAiAutoApproveAt,
  isListingAiReviewDue,
  resetListingAiReviewClock,
  setListingAiReviewClock,
} from "../lib/listingAiAutoReview";

const root = join(__dirname, "..");

describe("listing AI auto-review clock", () => {
  it("schedules at 16 minutes", () => {
    const submitted = new Date("2026-12-17T12:00:00.000Z");
    const minAt = computeListingAiAutoApproveAt(submitted, 0);
    const maxAt = computeListingAiAutoApproveAt(submitted, LISTING_AI_REVIEW_MAX_MS - LISTING_AI_REVIEW_MIN_MS);
    expect(minAt.getTime() - submitted.getTime()).toBe(LISTING_AI_REVIEW_MIN_MS);
    expect(maxAt.getTime() - submitted.getTime()).toBe(LISTING_AI_REVIEW_MAX_MS);
    expect(LISTING_AI_REVIEW_MIN_MS).toBe(16 * 60 * 1000);
    expect(LISTING_AI_REVIEW_MAX_MS).toBe(16 * 60 * 1000);
  });

  it("detects due reviews with injectable clock", () => {
    const submitted = new Date("2026-12-17T12:00:00.000Z");
    const dueAt = computeListingAiAutoApproveAt(submitted, 0);
    setListingAiReviewClock(() => new Date(dueAt.getTime() - 1000));
    expect(isListingAiReviewDue(dueAt)).toBe(false);
    setListingAiReviewClock(() => new Date(dueAt.getTime() + 1000));
    expect(isListingAiReviewDue(dueAt)).toBe(true);
    resetListingAiReviewClock();
  });
});

describe("listing AI auto-review wiring", () => {
  it("create/edit paths set autoApproveAt for pending listings", () => {
    const src = readFileSync(join(root, "routes/listings.ts"), "utf8");
    expect(src).toMatch(/startListingAiReviewClock/);
    expect(src).toMatch(/autoApproveAt: aiReviewClock\.autoApproveAt/);
    expect(src).toMatch(/eligibility\.decision === "pending"/);
  });

  it("sweep uses moderateListing + Message System notify", () => {
    const src = readFileSync(join(root, "lib/listingAiAutoReviewSweep.ts"), "utf8");
    expect(src).toMatch(/moderateListing/);
    expect(src).toMatch(/notifySellerListingModeration/);
    expect(src).toMatch(/Approved by AI rapid review/);
    expect(src).toMatch(/HIGH_REJECT_CONFIDENCE/);
  });

  it("API boots the listing AI sweep every minute", () => {
    const src = readFileSync(join(root, "index.ts"), "utf8");
    expect(src).toMatch(/sweepListingAiAutoReviews/);
  });

  it("seller receives chat and push with the 24-hour estimate", () => {
    const src = readFileSync(join(root, "lib/listingModerationNotify.ts"), "utf8");
    expect(src).toContain("mwens pase 24 èdtan");
    expect(src).toContain("apwouve avèk siksè");
    expect(src).toContain("sendExpoPushToUser(input.sellerId");
    expect(src).toContain("sendPushToUser(input.sellerId");
  });
});
