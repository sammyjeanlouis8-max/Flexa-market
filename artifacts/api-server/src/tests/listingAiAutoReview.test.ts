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
  it("schedules between 5 and 10 minutes", () => {
    const submitted = new Date("2026-12-17T12:00:00.000Z");
    const minAt = computeListingAiAutoApproveAt(submitted, 0);
    const maxAt = computeListingAiAutoApproveAt(submitted, LISTING_AI_REVIEW_MAX_MS - LISTING_AI_REVIEW_MIN_MS);
    expect(minAt.getTime() - submitted.getTime()).toBe(LISTING_AI_REVIEW_MIN_MS);
    expect(maxAt.getTime() - submitted.getTime()).toBe(LISTING_AI_REVIEW_MAX_MS);
    expect(LISTING_AI_REVIEW_MIN_MS).toBe(5 * 60 * 1000);
    expect(LISTING_AI_REVIEW_MAX_MS).toBe(10 * 60 * 1000);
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
    // Confidence thresholds were replaced by validated structured evidence.
    expect(src).not.toMatch(/HIGH_REJECT_CONFIDENCE|confidence\s*>=/);
    // Every AI write is guarded by pending status + unchanged content hash.
    expect(src).toMatch(/LISTING_CONTENT_HASH_SQL/);
    expect(src).toMatch(/queueForManualReview/);
  });

  it("API boots the listing AI sweep every minute", () => {
    const src = readFileSync(join(root, "index.ts"), "utf8");
    expect(src).toMatch(/sweepListingAiAutoReviews/);
  });

  it("pending Message System copy mentions 5–10 minute AI check", () => {
    const src = readFileSync(join(root, "lib/listingModerationNotify.ts"), "utf8");
    expect(src).toMatch(/5–10 minutes|5 a 10 minit|5 à 10 minutes|5–10 minutos/i);
  });
});
