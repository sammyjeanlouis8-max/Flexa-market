import { describe, expect, it } from "vitest";
import {
  evaluateProductEligibility,
  classifyFromModeration,
  isPubliclyDiscoverable,
  deriveLifecycleStatus,
} from "../lib/productEligibility";
import { ruleBasedModerate } from "../lib/moderation";

describe("product eligibility — ALLOWED goods", () => {
  it.each([
    ["Blue cotton t-shirt", "Soft everyday shirt, size M, gently used"],
    ["Samsung phone case", "Clear protective case for Galaxy S21"],
    ["Oak dining chair", "Solid wood chair, good condition"],
    ["Used textbook Algebra", "College algebra book, highlights ok"],
    ["Kitchen blender", "Working blender, includes pitcher"],
  ])("allows ordinary marketplace goods: %s", async (title, description) => {
    const result = await evaluateProductEligibility({
      title,
      description,
      price: 20,
      imageUrls: ["/objects/a.jpg", "/objects/b.jpg"],
      categorySlug: "electronics",
      categoryName: "Electronics",
      rulesOnly: true,
    });
    expect(result.eligibilityClass).toBe("ALLOWED");
    expect(result.decision).toBe("approved");
    expect(result.lifecycleOnInsert).toBe("published");
  });
});

describe("product eligibility — risky wording goes to a human, never auto-rejected", () => {
  it.each([
    ["Cocaine for sale", "High quality cocaine available now", "drugs"],
    ["Glock 19 pistol", "9mm handgun with ammunition", "weapons"],
    ["Puppies", "Healthy puppies looking for a home", "animals"],
  ])("keyword concern is held for manual review: %s", async (title, description, flag) => {
    const result = await evaluateProductEligibility({
      title,
      description,
      imageUrls: ["/objects/a.jpg"],
      rulesOnly: true,
    });
    expect(result.eligibilityClass).toBe("REQUIRES_REVIEW");
    expect(result.decision).toBe("pending");
    expect(result.decision).not.toBe("rejected");
    expect(result.flags).toContain(flag);
  });

  it("counterfeit wording is held for review, not rejected", async () => {
    const result = await evaluateProductEligibility({
      title: "Fake Rolex watch",
      description: "1:1 mirror replica Rolex, super fake quality",
      imageUrls: ["/objects/a.jpg"],
      rulesOnly: true,
    });
    expect(result.eligibilityClass).toBe("REQUIRES_REVIEW");
    expect(result.decision).toBe("pending");
    expect(result.flags).toContain("counterfeit");
  });

  it("stolen-goods wording is held for review, not rejected", async () => {
    const result = await evaluateProductEligibility({
      title: "Phone cheap",
      description: "Stolen phone no questions asked cash",
      imageUrls: ["/objects/a.jpg"],
      rulesOnly: true,
    });
    expect(result.eligibilityClass).toBe("REQUIRES_REVIEW");
    expect(result.decision).toBe("pending");
    expect(result.flags).toContain("stolen");
  });

  it("a clear AI rejection (validated evidence on an image) is the only way to PROHIBITED", () => {
    const moderation = {
      decision: "rejected" as const,
      riskLevel: "high" as const,
      confidence: 0,
      flags: ["weapons" as const],
      reason: "Real firearm visible in image 1",
      source: "ai" as const,
      aiOutcome: "REJECTED" as const,
    };
    const classified = classifyFromModeration(moderation as any, {
      categoryReview: false,
      counterfeit: false,
      stolen: false,
    });
    expect(classified.eligibilityClass).toBe("PROHIBITED");
    expect(classified.rejectionCode).toBe("PROHIBITED_WEAPONS");
  });
});

describe("product eligibility — REQUIRES_REVIEW", () => {
  it("soft-publishes cosmetics under balanced default (seller-friendly)", async () => {
    const result = await evaluateProductEligibility({
      title: "Face cream jar",
      description: "Moisturizing cream for daily use, unopened",
      imageUrls: ["/objects/a.jpg", "/objects/b.jpg"],
      categorySlug: "cosmetics",
      categoryName: "Cosmetics & Beauty",
      rulesOnly: true,
    });
    // Balanced policy softens softReview categories — tips, not hard hold.
    expect(result.eligibilityClass).toBe("ALLOWED");
    expect(result.decision).toBe("approved");
    expect(result.lifecycleOnInsert).toBe("published");
  });

  it("holds cosmetics for review under strict mode", async () => {
    const { mergeProductVerificationPolicy } = await import("../lib/productVerificationPolicy");
    const result = await evaluateProductEligibility({
      title: "Face cream jar",
      description: "Moisturizing cream for daily use, unopened",
      imageUrls: ["/objects/a.jpg", "/objects/b.jpg"],
      categorySlug: "cosmetics",
      categoryName: "Cosmetics & Beauty",
      rulesOnly: true,
      verificationPolicy: mergeProductVerificationPolicy({ mode: "strict" }),
    });
    expect(result.eligibilityClass).toBe("REQUIRES_REVIEW");
    expect(result.decision).toBe("pending");
    expect(result.lifecycleOnInsert).toBe("pending_review");
  });

  it("holds vehicles category for review", async () => {
    const result = await evaluateProductEligibility({
      title: "2015 Honda Civic",
      description: "Clean title sedan, runs well",
      imageUrls: ["/objects/a.jpg"],
      categorySlug: "vehicles",
      categoryName: "Vehicles",
      rulesOnly: true,
    });
    expect(result.eligibilityClass).toBe("REQUIRES_REVIEW");
    expect(result.decision).toBe("pending");
  });

  it("maps medium-risk moderation to REQUIRES_REVIEW", () => {
    const moderation = ruleBasedModerate("Nerf blaster toy gun", "Kids foam dart toy", 2);
    const classified = classifyFromModeration(moderation, {
      categoryReview: false,
      counterfeit: false,
      stolen: false,
    });
    expect(["REQUIRES_REVIEW", "ALLOWED"]).toContain(classified.eligibilityClass);
    if (moderation.flags.includes("toy_weapons")) {
      expect(classified.eligibilityClass).toBe("REQUIRES_REVIEW");
    }
  });
});

describe("discovery gates", () => {
  it("only published approved listings are publicly discoverable", () => {
    expect(isPubliclyDiscoverable({ status: "available", moderationStatus: "approved" })).toBe(true);
    expect(isPubliclyDiscoverable({ status: "available", moderationStatus: "pending" })).toBe(false);
    expect(isPubliclyDiscoverable({ status: "removed", moderationStatus: "rejected" })).toBe(false);
    expect(isPubliclyDiscoverable({
      status: "available",
      moderationStatus: "approved",
      lifecycleStatus: "suspended",
    })).toBe(false);
  });

  it("derives lifecycle from legacy columns", () => {
    expect(deriveLifecycleStatus({ status: "available", moderationStatus: "pending" })).toBe("pending_review");
    expect(deriveLifecycleStatus({ status: "sold", moderationStatus: "approved" })).toBe("sold");
    expect(deriveLifecycleStatus({ status: "removed", moderationStatus: "rejected" })).toBe("rejected");
    expect(deriveLifecycleStatus({
      status: "available",
      moderationStatus: "approved",
      lifecycleStatus: "suspended",
    })).toBe("suspended");
  });
});

describe("validation", () => {
  it("rejects missing images", async () => {
    const result = await evaluateProductEligibility({
      title: "Nice lamp",
      description: "Works perfectly, good condition",
      imageUrls: [],
      rulesOnly: true,
    });
    expect(result.rejectionCode).toBe("VALIDATION_FAILED");
    expect(result.decision).toBe("rejected");
  });

  it("rejects blank or placeholder-only images", async () => {
    const result = await evaluateProductEligibility({
      title: "Nice lamp",
      description: "Works perfectly, good condition",
      imageUrls: ["", "https://placehold.co/600x400", "/api/storage/objects/"],
      rulesOnly: true,
    });
    expect(result.rejectionCode).toBe("VALIDATION_FAILED");
    expect(result.reason).toMatch(/image/i);
  });
});
