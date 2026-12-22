import { expect, it } from "vitest";
import { activeAudienceLimit, productBoostPhoto, IMAGE_DRAFT_METHOD, isProductPhotoDraft } from "../lib/nativeProductBoost";
import { NATIVE_VIDEO_BOOST_PLANS, nativeVideoBoostPlanIdForProduct, validateNativeVideoBoostPricing } from "../lib/boostTargeting";

const listing = {
  images: ["main.jpg", "other.jpg"], country: "Haiti", sellerId: 123,
  moderationStatus: "approved", status: "available", lifecycleStatus: "published",
  isBoosted: false, boostExpiresAt: null,
};

it("uses the approved primary photo and enforces seller, territory, visibility and availability", () => {
  expect(productBoostPhoto(listing, 123, "Haiti")).toBe("main.jpg");
  for (const change of [
    { country: "Canada" }, { sellerId: 124 }, { status: "hidden" }, { images: [] },
    { images: ["  "] }, { moderationStatus: "pending" }, { lifecycleStatus: "sold" },
    { isBoosted: true, boostExpiresAt: new Date(Date.now() + 60000) },
  ]) expect(productBoostPhoto({ ...listing, ...change }, 123, "Haiti")).toBeNull();
});

it.each(["1day", "7day"] as const)("accepts only unpaid native photo drafts for %s", plan => {
  const terms = NATIVE_VIDEO_BOOST_PLANS[plan];
  const draft = {
    plan, paymentMethod: IMAGE_DRAFT_METHOD, paymentStatus: "draft", campaignStatus: "draft",
    paymentRef: null, adFormat: "image", videoUrl: null, durationDays: terms.days, budget: terms.amountUsd,
  };
  expect(isProductPhotoDraft(draft, plan, terms)).toBe(true);
  for (const change of [
    { paymentMethod: "wallet" }, { budget: 0 }, { plan: "3day" }, { durationDays: 3 },
    { videoUrl: "wrong" }, { adFormat: "video" }, { paymentRef: "used" },
    { campaignStatus: "active" }, { paymentStatus: "paid" },
  ]) expect(isProductPhotoDraft({ ...draft, ...change }, plan, terms)).toBe(false);
});

it("does not substitute a different store product for an unconfigured duration", () => {
  for (const id of ["__proto__", "constructor", "com.flexamarket.mobile.boost.video.3day"]) {
    expect(nativeVideoBoostPlanIdForProduct(id)).toBeNull();
  }
  expect(validateNativeVideoBoostPricing({ planId: "3day", durationDays: 3 }).ok).toBe(false);
  expect(validateNativeVideoBoostPricing({ planId: "1day", durationDays: 7 }).ok).toBe(false);
  expect(validateNativeVideoBoostPricing({ planId: "7day", budget: 5 }).ok).toBe(false);
});

it("withholds sparse estimates and caps each audience by its actual campaign budget", () => {
  for (const count of [0, 1, 9, NaN]) expect(activeAudienceLimit(count, 5)).toBeNull();
  expect(activeAudienceLimit(123, 5)).toBe(123);
  expect(activeAudienceLimit(4500, 5)).toBe(1000);
  expect(activeAudienceLimit(4500, 15)).toBe(3000);
  expect(activeAudienceLimit(4500, NaN)).toBeNull();
});
