import { describe, expect, it } from "vitest";
import { getAndroidRevenueCatPlan } from "../routes/androidSubscriptionMapping";
import {
  marketLimitPayload,
  moduleRequiredPayload,
  resolveSellerEntitlement,
  planRank,
} from "../lib/sellerPlans";
import {
  mapAndroidRevenueCatProduct,
  mapIosRevenueCatProduct,
  NATIVE_PLAN_STORE_PRODUCTS,
} from "../lib/nativeRevenueCatProducts";

describe("resolveSellerEntitlement", () => {
  it("maps legacy basic to Free (not paid Basic)", () => {
    const e = resolveSellerEntitlement("basic", null);
    expect(e.planId).toBe("free");
    expect(e.marketListingLimit).toBe(3);
    expect(e.professionalModules).toBe(false);
  });

  it("models Business listing limit separately from modules", () => {
    const end = new Date(Date.now() + 86_400_000);
    const e = resolveSellerEntitlement("native_business", end);
    expect(e.marketListingLimit).toBe(3);
    expect(e.professionalModules).toBe(true);
    expect(e.targetCents).toBe(799);
  });

  it("keeps Professional market limit configurable (default 100)", () => {
    const end = new Date(Date.now() + 86_400_000);
    const e = resolveSellerEntitlement("native_professional", end);
    expect(e.marketListingLimit).toBe(100);
    expect(e.professionalModules).toBe(true);
  });

  it("preserves legacy paid as unlimited + modules", () => {
    const e = resolveSellerEntitlement("premium", null);
    expect(e.planId).toBe("legacy");
    expect(e.marketListingLimit).toBeNull();
    expect(e.professionalModules).toBe(true);
  });

  it("does not recommend Business for a 3-listing Market paywall", () => {
    expect(marketLimitPayload(3, "en").eligible).toEqual(["native_basic", "native_professional"]);
  });

  it("offers Business or Professional for module gates", () => {
    expect(moduleRequiredPayload("en").eligible).toEqual(["native_business", "native_professional"]);
  });

  it("ranks legacy paid above native paid", () => {
    expect(planRank("premium")).toBeGreaterThan(planRank("native_professional"));
  });
});

describe("RevenueCat product maps", () => {
  it("maps iOS and Android products without name inference", () => {
    expect(mapIosRevenueCatProduct(NATIVE_PLAN_STORE_PRODUCTS.native_basic.ios)).toBe("native_basic");
    expect(mapIosRevenueCatProduct("com.flexamarket.subscription.premium.monthly")).toBe("premium");
    expect(mapIosRevenueCatProduct("basic")).toBeUndefined();
    expect(
      mapAndroidRevenueCatProduct("flexa_professional_monthly:monthly", {
        appId: "app516a5c6a4b",
        store: "PLAY_STORE",
        environment: "SANDBOX",
      }),
    ).toBe("native_professional");
  });

  it("getAndroidRevenueCatPlan covers legacy + native", () => {
    const base = {
      app_id: "app516a5c6a4b",
      store: "PLAY_STORE",
      environment: "SANDBOX",
      product_id: "flexa_standard_monthly",
    };
    expect(getAndroidRevenueCatPlan(base)).toBe("standard");
    expect(getAndroidRevenueCatPlan({ ...base, product_id: "flexa_basic_monthly" })).toBe("native_basic");
    expect(getAndroidRevenueCatPlan({ ...base, product_id: "flexa_business_monthly" })).toBe("native_business");
    expect(getAndroidRevenueCatPlan({ ...base, app_id: "wrong" })).toBeUndefined();
  });
});
