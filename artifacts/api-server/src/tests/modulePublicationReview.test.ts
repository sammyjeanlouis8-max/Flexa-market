import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  MODULE_AUTO_REVIEW_MS,
  computeModuleAutoApproveAt,
  isModuleReviewDue,
  moduleReviewApiFields,
  rejectModuleReviewFields,
  resetModuleReviewClock,
  setModuleReviewClock,
  startModuleReviewClock,
} from "../lib/modulePublicationReview";

describe("module publication 16-minute auto-review clock", () => {
  const t0 = new Date("2026-06-01T12:00:00.000Z");

  beforeEach(() => {
    setModuleReviewClock(() => new Date(t0));
  });

  afterEach(() => {
    resetModuleReviewClock();
  });

  it("starts under_review with autoApproveAt exactly +16 minutes", () => {
    const clock = startModuleReviewClock(t0);
    expect(clock.status).toBe("under_review");
    expect(clock.reviewStatus).toBe("under_review");
    expect(clock.reviewSubmittedAt.toISOString()).toBe(t0.toISOString());
    expect(clock.autoApproveAt.toISOString()).toBe(
      new Date(t0.getTime() + MODULE_AUTO_REVIEW_MS).toISOString(),
    );
    expect(clock.rejectionReason).toBeNull();
  });

  it("stays under_review at 15:59 and is due at 16:00", () => {
    const submittedAt = t0;
    const autoApproveAt = computeModuleAutoApproveAt(submittedAt, t0);

    const almost = new Date(autoApproveAt.getTime() - 1000); // 15:59
    expect(isModuleReviewDue(autoApproveAt, almost)).toBe(false);

    const exact = new Date(autoApproveAt.getTime()); // 16:00
    expect(isModuleReviewDue(autoApproveAt, exact)).toBe(true);

    const after = new Date(autoApproveAt.getTime() + 1);
    expect(isModuleReviewDue(autoApproveAt, after)).toBe(true);
  });

  it("exposes seller-facing ETA while under review", () => {
    const clock = startModuleReviewClock(t0);
    setModuleReviewClock(() => new Date(t0.getTime() + 60_000));
    const api = moduleReviewApiFields({
      status: clock.status,
      reviewSubmittedAt: clock.reviewSubmittedAt,
      autoApproveAt: clock.autoApproveAt,
    });
    expect(api.underReview).toBe(true);
    expect(api.reviewStatus).toBe("under_review");
    expect(api.autoApproveInMs).toBe(MODULE_AUTO_REVIEW_MS - 60_000);
    expect(api.autoApproveAt).toBe(clock.autoApproveAt.toISOString());
  });

  it("admin reject clears the auto-approve clock", () => {
    const rejected = rejectModuleReviewFields({
      reason: "Policy violation",
      rejectedBy: 42,
      rejectedAt: t0,
    });
    expect(rejected.status).toBe("rejected");
    expect(rejected.reviewStatus).toBe("rejected");
    expect(rejected.rejectionReason).toBe("Policy violation");
    expect(rejected.rejectedBy).toBe(42);
    expect(rejected.autoApproveAt).toBeNull();
  });

  it("treats submitted as under_review for API display", () => {
    const api = moduleReviewApiFields({
      status: "submitted",
      reviewSubmittedAt: t0,
      autoApproveAt: computeModuleAutoApproveAt(t0),
    });
    expect(api.underReview).toBe(true);
    expect(api.reviewStatus).toBe("under_review");
  });

  it("maps restaurant published and wholesale verified to approved", () => {
    expect(moduleReviewApiFields({ status: "published" }).reviewStatus).toBe("approved");
    expect(moduleReviewApiFields({ status: "verified" }).reviewStatus).toBe("approved");
    expect(moduleReviewApiFields({ reviewStatus: "approved" }).reviewStatus).toBe("approved");
  });
});
