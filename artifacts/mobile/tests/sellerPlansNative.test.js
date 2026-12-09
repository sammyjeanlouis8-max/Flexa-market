const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const idsPath = path.join(__dirname, "../lib/sellerPlanIds.ts");
const subPath = path.join(__dirname, "../app/subscription.tsx");
const rcPath = path.join(__dirname, "../lib/revenueCat.ts");
const sellPath = path.join(__dirname, "../app/sell.tsx");

describe("native seller plans source guards", () => {
  it("keeps Market paywall from recommending Business", () => {
    const src = fs.readFileSync(idsPath, "utf8");
    assert.match(src, /marketUpgradeEligible/);
    assert.match(src, /native_basic/);
    assert.match(src, /native_professional/);
    assert.doesNotMatch(
      src.slice(src.indexOf("marketUpgradeEligible"), src.indexOf("moduleUpgradeEligible")),
      /native_business/,
    );
  });

  it("subscription screen never opens Stripe or web checkout for seller plans", () => {
    const src = fs.readFileSync(subPath, "utf8");
    assert.doesNotMatch(src, /stripe-checkout|Stripe Checkout|checkout\.stripe/i);
    assert.doesNotMatch(src, /Linking\.openURL\([^)]*subscription/);
    assert.match(src, /purchaseNativePlan|Restore Purchases|Manage Subscription/);
  });

  it("RevenueCat bridge refuses to simulate success and logs out users", () => {
    const src = fs.readFileSync(rcPath, "utf8");
    assert.match(src, /logoutRevenueCat/);
    assert.match(src, /identifyRevenueCatUser/);
    assert.doesNotMatch(src, /fakePurchase|mockSuccess|pretendPurchase/i);
    assert.match(src, /Never simulates a successful purchase/);
  });

  it("sell flow keeps draft on MARKET_LIMIT paywall", () => {
    const src = fs.readFileSync(sellPath, "utf8");
    assert.match(src, /MARKET_LIMIT/);
    assert.match(src, /SellerPaywall/);
    assert.match(src, /persistDraft/);
    assert.match(src, /Keep my draft|setPaywall\(false\)/);
  });
});
