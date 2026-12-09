/** Canonical native seller plan ids + expected store product ids (client hints only). */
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

export type NativePaidPlanId = keyof typeof NATIVE_PLAN_STORE_PRODUCTS;

export const NATIVE_CATALOG = [
  {
    id: "free" as const,
    nameKey: "sellerPlan_free",
    targetUsd: 0,
    marketLimit: 3,
    modules: false,
  },
  {
    id: "native_basic" as const,
    nameKey: "sellerPlan_basic",
    targetUsd: 5,
    marketLimit: 15,
    modules: false,
  },
  {
    id: "native_business" as const,
    nameKey: "sellerPlan_business",
    targetUsd: 7.99,
    marketLimit: 3,
    modules: true,
  },
  {
    id: "native_professional" as const,
    nameKey: "sellerPlan_professional",
    targetUsd: 14.99,
    marketLimit: 100,
    modules: true,
  },
];

/** Paywall suggestions: Market quota never recommends Business. */
export function marketUpgradeEligible(limit: number): NativePaidPlanId[] {
  if (limit <= 3) return ["native_basic", "native_professional"];
  if (limit <= 15) return ["native_professional"];
  return ["native_professional"];
}

export function moduleUpgradeEligible(): NativePaidPlanId[] {
  return ["native_business", "native_professional"];
}
