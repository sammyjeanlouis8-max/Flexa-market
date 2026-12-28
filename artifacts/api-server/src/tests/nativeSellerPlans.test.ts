import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => { vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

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
    expect(moduleRequiredPayload("en").eligible).toEqual([
      "native_business",
      "native_professional",
      "web_business",
      "web_professional",
    ]);
  });

  it("ranks legacy paid above native paid", () => {
    expect(planRank("premium")).toBeGreaterThan(planRank("native_professional"));
  });

  it("Free blocks at 3; Basic at 15; Business at 3 with modules; Professional at 100", () => {
    const end = new Date(Date.now() + 86_400_000);
    expect(resolveSellerEntitlement("free", null).marketListingLimit).toBe(3);
    expect(resolveSellerEntitlement("native_basic", end).marketListingLimit).toBe(15);
    expect(resolveSellerEntitlement("native_basic", end).professionalModules).toBe(false);
    const biz = resolveSellerEntitlement("native_business", end);
    expect(biz.marketListingLimit).toBe(3);
    expect(biz.professionalModules).toBe(true);
    expect(resolveSellerEntitlement("native_professional", end).marketListingLimit).toBe(100);
    // 4th listing under free/business → Basic or Professional (never Business-only)
    expect(marketLimitPayload(3, "en").eligible).not.toContain("native_business");
    // 16th under Basic → Professional
    expect(marketLimitPayload(15, "en").eligible).toEqual(["native_professional"]);
  });

  it("expires paid native to Free and keeps cancellation access until expiry", () => {
    expect(resolveSellerEntitlement("native_professional", new Date(Date.now() - 1000)).planId).toBe("free");
    const stillPaid = resolveSellerEntitlement(
      "native_basic",
      new Date(Date.now() + 7 * 86_400_000),
    );
    expect(stillPaid.planId).toBe("native_basic");
    expect(stillPaid.marketListingLimit).toBe(15);
  });

  it("aligns web_* plans with the same rights as native_*", () => {
    const end = new Date(Date.now() + 86_400_000);
    const webBiz = resolveSellerEntitlement("web_business", end);
    const natBiz = resolveSellerEntitlement("native_business", end);
    expect(webBiz.marketListingLimit).toBe(natBiz.marketListingLimit);
    expect(webBiz.professionalModules).toBe(natBiz.professionalModules);
    expect(webBiz.targetCents).toBe(natBiz.targetCents);
  });

  it("includes usage in MARKET_LIMIT payload", () => {
    const body = marketLimitPayload(3, "en", 3);
    expect(body.activeMarketListings).toBe(3);
    expect(body.listingLimit).toBe(3);
    expect(body.code).toBe("MARKET_LIMIT");
  });
});

describe("RevenueCat product maps", () => {
  const current = {
    app_id: "app29f5b3dabd", store: "PLAY_STORE", environment: "PRODUCTION",
    product_id: "flexa_basic_monthly:monthly",
  };

  it.each(["SANDBOX", "PRODUCTION"])("accepts the new Play seller catalog in %s", environment => {
    for (const [plan, product] of Object.entries(NATIVE_PLAN_STORE_PRODUCTS)) {
      for (const id of [product.androidProductId, product.androidProductId + ":monthly"]) {
        expect(getAndroidRevenueCatPlan({ ...current, environment, product_id: id })).toBe(plan);
      }
    }
  });

  it("rejects other apps, missing fields, cross-store and non-subscription events", () => {
    for (const patch of [
      { app_id: undefined }, { app_id: "appdc19c7d7f1" }, { app_id: "unknown" },
      { store: "APP_STORE" }, { store: undefined }, { environment: undefined },
      { environment: "OTHER" }, { product_id: [current.product_id] },
    ]) {
      expect(getAndroidRevenueCatPlan({ ...current, ...patch })).toBeUndefined();
    }
    for (const product_id of [
      "flexa_standard_monthly", "flexa_premium_monthly:monthly", "flexa_basic_monthly:yearly",
      NATIVE_PLAN_STORE_PRODUCTS.native_basic.ios, "com.flexamarket.mobile.boost.video.1day",
      "com.flexamarket.mobile.boost.video.7day", "constructor", "__proto__",
    ]) {
      expect(getAndroidRevenueCatPlan({ ...current, product_id })).toBeUndefined();
    }
    expect(getAndroidRevenueCatPlan({
      ...current, app_id: "app516a5c6a4b", product_id: "flexa_premium_monthly:monthly",
    })).toBe("premium");
  });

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
