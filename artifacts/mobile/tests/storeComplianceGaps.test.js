"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("boost-video does not teaser fake App Store / Play IAP checkout", () => {
  const src = read("app/boost-video.tsx");
  assert.match(src, /Boost purchase unavailable/);
  assert.match(src, /Purchase unavailable in app/);
  assert.equal(/Pay with App Store \/ Google Play/.test(src), false);
  assert.equal(/Continue to store billing/.test(src), false);
  assert.equal(/iapProductId/.test(src), false);
  assert.equal(/openBrowserAsync/.test(src), false);
  assert.equal(/Manage on web/.test(src), false);
  assert.equal(/flexamarket\.com\/my-boosts/.test(src), false);
});

test("boost keeps digital checkout blocked with in-app manage only", () => {
  const src = read("app/boost.tsx");
  assert.match(src, /boost-pay-blocked|boost_payBlockedTitle|Boost purchase unavailable/);
  assert.match(src, /boost-manage-in-app/);
  assert.equal(/Pay with App Store \/ Google Play/.test(src), false);
  assert.equal(/iapProductId/.test(src), false);
  assert.equal(/openBrowserAsync/.test(src), false);
  assert.equal(/Manage boosts on web/.test(src), false);
});

test("boostApi has no client IAP product IDs and quarantines wallet initiate", () => {
  const src = read("lib/boostApi.ts");
  assert.equal(/iapProductId/.test(src), false);
  assert.match(src, /Quarantined/);
  assert.match(src, /initiateBoostWallet/);
  assert.match(src, /ANDROID_DIGITAL_PURCHASE_UNAVAILABLE/);
});

test("subscription paid CTAs are unavailable in app (no external pay steer)", () => {
  const src = read("app/subscription.tsx");
  assert.match(src, /Unavailable in app/);
  assert.match(src, /sub_purchaseBlockedTitle/);
  assert.equal(/subscribe on flexamarket\.com/i.test(src), false);
});

test("commission promo blocks wallet withdraw in store app", () => {
  const src = read("app/commission-promo.tsx");
  assert.match(src, /commission-withdraw-blocked/);
  assert.match(src, /Withdraw unavailable in app/);
  assert.equal(/promo-purchase-commissions\/withdraw/.test(src), false);
});

test("music now-playing has no purchase pay CTA", () => {
  const src = read("app/music/now-playing.tsx");
  assert.equal(/music-purchase-to-play/.test(src), false);
  assert.match(src, /music-stream-unavailable-info|music_purchaseUnavailable/);
  assert.equal(/Buy this track/i.test(src), false);
});

test("native API helpers send store User-Agent markers", () => {
  const ua = read("lib/nativeStoreUa.ts");
  assert.match(ua, /FlexaMarketAndroid/);
  assert.match(ua, /FlexaMarketiOS/);
  const req = read("lib/request.ts");
  assert.match(req, /withNativeStoreHeaders/);
  const boost = read("lib/boostApi.ts");
  assert.match(boost, /withNativeStoreHeaders/);
});

test("PremiumListingDetail exposes Report listing / Report seller / Block user", () => {
  const src = read("components/listing/PremiumListingDetail.tsx");
  assert.match(src, /testID="pdp-report-listing"/);
  assert.match(src, /testID="pdp-report-seller"/);
  assert.match(src, /testID="pdp-block-seller"/);
  assert.match(src, /reportListing/);
  assert.match(src, /blockUser/);
});

test("register EULA confirms 18+ age", () => {
  const src = read("screens/auth/RegisterScreen.tsx");
  assert.match(src, /at least 18 years old/);
});

test("fintech loans and credit-score routes redirect to orders", () => {
  for (const rel of ["app/loans.tsx", "app/credit-score.tsx"]) {
    const src = read(rel);
    assert.match(src, /Redirect/);
    assert.match(src, /\/orders/);
  }
});

test("chat thread exposes UGC report and block actions", () => {
  const src = read("app/chat/[id].tsx");
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
  assert.ok(/chat-more/.test(src) || /onMore/.test(src));
});

test("website screen does not open flexamarket.com in browser", () => {
  const src = read("app/website.tsx");
  assert.equal(/openBrowserAsync/.test(src), false);
  assert.equal(/flexamarket\.com/.test(src), false);
});

test("nativePath maps wallet and loans deep links to orders", () => {
  const src = read("lib/nativePath.ts");
  assert.match(src, /"\/wallet": "\/orders"/);
  assert.match(src, /"\/loans": "\/orders"/);
});
