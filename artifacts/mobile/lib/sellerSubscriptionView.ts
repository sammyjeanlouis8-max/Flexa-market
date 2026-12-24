import { NATIVE_CATALOG, type NativePaidPlanId } from "./sellerPlanIds.ts";
import type { NativeEntitlement } from "./subscriptionApi";
import type { StoreProductInfo } from "./revenueCat";

export type CatalogPlan = (typeof NATIVE_CATALOG)[number];
export type PlanAction = "buy" | "manage" | "compare" | "unavailable";
export type StoreOffers = {
  products: Partial<Record<NativePaidPlanId, StoreProductInfo>>;
  packages: Record<string, unknown>;
};

// A web tier can share a name with a native product without sharing its billing.
export function sellerPlanView(account: NativeEntitlement, platform: string) {
  const { planId } = account.entitlement;
  const current = NATIVE_CATALOG.find(p => p.id === planId || p.id === planId.replace(/^web_/, "native_"));
  const isFree = planId === "free";
  const store = account.billingProvider !== "revenuecat" ? null
    : account.source === "revenuecat_android" ? "android"
    : account.source === "revenuecat" ? "ios" : null;
  const localStore = store !== null && store === platform;
  const enabled = account.sellerSubscriptionsEnabled === true;
  const canBuy = enabled && isFree && account.canPurchaseNative === true &&
    account.paidActive === false && account.pendingSync === false;
  const canManage = !isFree && localStore;
  return {
    current, isFree, canManage, store,
    alternatives: enabled ? NATIVE_CATALOG.filter(p => p !== current) : [],
    actionFor(id: CatalogPlan["id"], offers: StoreOffers): PlanAction {
      if (!enabled || id === current?.id || account.pendingSync || (!canBuy && !canManage)) return "compare";
      if (id === "free") return "manage";
      if (!offers.products[id]?.priceString?.trim() || !offers.packages[id]) return "unavailable";
      return canBuy ? "buy" : "manage";
    },
  };
}

export function planDate(account: NativeEntitlement, lang: string) {
  if (account.entitlement.planId === "free" || !account.expiresAt) return null;
  const date = new Date(account.expiresAt);
  if (!Number.isFinite(date.getTime())) return null;
  const renewal = account.status === "active" && account.cancelAtPeriodEnd === false &&
    account.billingProvider === "revenuecat";
  return {
    key: renewal ? "sub_renewsOn" : "sub_accessUntil",
    text: date.toLocaleDateString(lang === "ht" ? "fr-HT" : lang,
      { day: "numeric", month: "short", year: "numeric" }),
  };
}
