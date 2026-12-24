import assert from "node:assert/strict";
import test from "node:test";
import { NATIVE_CATALOG } from "../lib/sellerPlanIds.ts";
import { planDate, sellerPlanView, type StoreOffers } from "../lib/sellerSubscriptionView.ts";
import type { NativeEntitlement } from "../lib/subscriptionApi.ts";
import { NATIVE_SCREEN_I18N } from "../i18n/nativeScreens.ts";

const account: NativeEntitlement = {
  sellerSubscriptionsEnabled: true,
  entitlement: { planId: "native_basic", displayName: "Basic", rawPlan: "native_basic",
    marketListingLimit: 15, professionalModules: false, videoEnabled: false, targetPriceUsd: 5 },
  activeMarketListings: 4, expiresAt: "2027-01-22T18:00:00Z", status: "active",
  cancelAtPeriodEnd: false, billingProvider: "revenuecat", source: "revenuecat",
  paidActive: true, canPurchaseNative: false, revenueCatAppUserId: "42", pendingSync: false,
};
const free = { ...account, entitlement: { ...account.entitlement, planId: "free", rawPlan: "basic" },
  billingProvider: null, source: null, status: "free", paidActive: false, canPurchaseNative: true };
const offers: StoreOffers = {
  packages: { native_business: {} },
  products: { native_business: { planId: "native_business", productId: "plan", priceString: "7,99 €" } },
};

test("launch disables paid offers even for a stale purchase flag and preserves management", () => {
  for (const sellerSubscriptionsEnabled of [false, undefined]) {
    const view = sellerPlanView({ ...free, sellerSubscriptionsEnabled } as NativeEntitlement, "ios");
    assert.deepEqual(view.alternatives, []);
    assert.equal(view.actionFor("native_business", offers), "compare");
  }
  const paid = sellerPlanView({ ...account, sellerSubscriptionsEnabled: false }, "ios");
  assert.equal(paid.canManage, true);
  assert.deepEqual(paid.alternatives, []);
});

test("each current tier is shown once, even if its price is unavailable", () => {
  for (const { id } of NATIVE_CATALOG) {
    const model = sellerPlanView({ ...account, entitlement: { ...account.entitlement, planId: id } }, "ios");
    assert.equal(model.current?.id, id);
    assert.equal(model.alternatives.length, 3);
    assert.equal(model.alternatives.some(plan => plan.id === id), false);
    assert.equal(model.actionFor(id, offers), "compare");
  }
  assert.equal(sellerPlanView(free, "ios").current?.id, "free");
});

test("only confirmed free accounts with a priced package can start a purchase", () => {
  const model = sellerPlanView(free, "ios");
  assert.equal(model.actionFor("native_business", offers), "buy");
  assert.equal(model.actionFor("native_business", { ...offers, packages: {} }), "unavailable");
  assert.equal(model.actionFor("native_basic", offers), "unavailable");
  for (const flag of [{ paidActive: true }, { canPurchaseNative: false }, { pendingSync: true }]) {
    assert.equal(sellerPlanView({ ...free, ...flag }, "ios").actionFor("native_business", offers), "compare");
  }
});

test("paid plan changes use the original store, including a return to free", () => {
  for (const source of ["revenuecat", "revenuecat_android"]) {
    const android = source === "revenuecat_android";
    const subscriber = { ...account, source, canPurchaseNative: true };
    const model = sellerPlanView(subscriber, android ? "android" : "ios");
    assert.equal(model.actionFor("native_business", offers), "manage");
    assert.equal(model.actionFor("free", offers), "manage");
    const foreign = sellerPlanView(subscriber, android ? "ios" : "android");
    assert.equal(foreign.canManage, false);
    assert.equal(foreign.actionFor("native_business", offers), "compare");
  }
});

test("web equivalents are not duplicated and legacy access stays independent", () => {
  for (const planId of ["web_basic", "legacy"]) {
    const model = sellerPlanView({ ...account, billingProvider: null, paidActive: false,
      canPurchaseNative: true, entitlement: { ...account.entitlement, planId } }, "ios");
    assert.equal(model.current?.id, planId === "web_basic" ? "native_basic" : undefined);
    assert.equal(model.canManage, false);
    assert.equal(model.actionFor("native_business", offers), "compare");
  }
});

test("cancelled, grace, free and invalid dates never claim a renewal", () => {
  assert.equal(planDate(account, "fr")?.key, "sub_renewsOn");
  for (const change of [{ cancelAtPeriodEnd: true }, { status: "grace_period" }, { billingProvider: null }]) {
    assert.equal(planDate({ ...account, ...change }, "ht")?.key, "sub_accessUntil");
  }
  assert.equal(planDate(free, "fr"), null);
  assert.equal(planDate({ ...account, expiresAt: "invalid" }, "es"), null);
});

test("all seller plan strings and placeholders exist in the four storefront languages", () => {
  for (const lang of Object.values(NATIVE_SCREEN_I18N)) {
    for (const key of ["sellerTitle", "otherPlans", "recommended", "modulesIncluded", "renewsOn",
      "originalProvider", "storeError", "restoreUnconfirmed", "missingPrices", "manageAll", "appStore"]) assert.ok(lang["sub_" + key]?.trim(), key);
    assert.ok(lang.sub_choose.includes("{{plan}}"));
    assert.ok(lang.sub_monthlyTerms.includes("{{store}}"));
    assert.ok(lang.sub_changeInStore.includes("{{store}}"));
  }
});
