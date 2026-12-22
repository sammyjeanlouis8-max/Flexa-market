/**
 * Server-side RevenueCat / store product → canonical Flexa plan mapping.
 * Never trust client-supplied plan IDs. Keep legacy product IDs working.
 */

export type NativeMappedPlan =
  | "native_basic"
  | "native_business"
  | "native_professional"
  | "standard"
  | "premium";

/** Apple App Store product identifiers → plan. */
export const IOS_REVENUECAT_PRODUCTS: Record<string, NativeMappedPlan> = {
  // New native seller catalog
  "com.flexamarket.subscription.basic.monthly": "native_basic",
  "com.flexamarket.subscription.business.monthly": "native_business",
  "com.flexamarket.subscription.professional.monthly": "native_professional",
  "com.flexamarket.mobile.subscription.basic.monthly": "native_basic",
  "com.flexamarket.mobile.subscription.business.monthly": "native_business",
  "com.flexamarket.mobile.subscription.professional.monthly": "native_professional",
  // Legacy (preserve)
  "com.flexamarket.subscription.standard.monthly": "standard",
  "com.flexamarket.subscription.premium.monthly": "premium",
  "com.flexamarket.mobile.subscription.standard.monthly": "standard",
  "com.flexamarket.mobile.subscription.premium.monthly": "premium",
};

/**
 * Google Play product id (and productId:basePlanId) → plan.
 * Base plan id for monthly SKUs is `monthly` when using Play subscriptions v2.
 */
export const ANDROID_REVENUECAT_PRODUCTS: Record<string, NativeMappedPlan> = {
  // New native seller catalog
  flexa_basic_monthly: "native_basic",
  "flexa_basic_monthly:monthly": "native_basic",
  flexa_business_monthly: "native_business",
  "flexa_business_monthly:monthly": "native_business",
  flexa_professional_monthly: "native_professional",
  "flexa_professional_monthly:monthly": "native_professional",
  // Legacy
  flexa_standard_monthly: "standard",
  "flexa_standard_monthly:monthly": "standard",
  flexa_premium_monthly: "premium",
  "flexa_premium_monthly:monthly": "premium",
};

/** Canonical Flexa plan → expected store product ids (for checklist / client hints). */
export const NATIVE_PLAN_STORE_PRODUCTS = {
  native_basic: {
    ios: "com.flexamarket.mobile.subscription.basic.monthly",
    androidProductId: "flexa_basic_monthly",
    androidBasePlanId: "monthly",
  },
  native_business: {
    ios: "com.flexamarket.mobile.subscription.business.monthly",
    androidProductId: "flexa_business_monthly",
    androidBasePlanId: "monthly",
  },
  native_professional: {
    ios: "com.flexamarket.mobile.subscription.professional.monthly",
    androidProductId: "flexa_professional_monthly",
    androidBasePlanId: "monthly",
  },
} as const;

export function mapIosRevenueCatProduct(productId: string): NativeMappedPlan | undefined {
  return IOS_REVENUECAT_PRODUCTS[productId];
}

// RevenueCat app IDs, distinct from the Play package names and SDK keys.
const CURRENT_PLAY_APP = "app29f5b3dabd"; // com.flexamarket.app
const LEGACY_PLAY_APP = "app516a5c6a4b"; // com.flexa.market

export function mapAndroidRevenueCatProduct(
  productId: string,
  opts?: { appId?: string; store?: string; environment?: string },
): NativeMappedPlan | undefined {
  if (opts?.appId !== CURRENT_PLAY_APP && opts?.appId !== LEGACY_PLAY_APP) return undefined;
  if (opts.store !== "PLAY_STORE") return undefined;
  if (opts.environment !== "SANDBOX" && opts.environment !== "PRODUCTION") return undefined;
  if (!Object.hasOwn(ANDROID_REVENUECAT_PRODUCTS, productId)) return undefined;
  const plan = ANDROID_REVENUECAT_PRODUCTS[productId];
  // Older unlimited plans belong exclusively to the legacy Play catalog.
  if (opts.appId === CURRENT_PLAY_APP && (plan === "standard" || plan === "premium")) return undefined;
  return plan;
}
