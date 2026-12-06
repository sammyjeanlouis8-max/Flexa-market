"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("boost-video does not teaser fake App Store / Play IAP checkout", () => {
  const src = read("app/boost-video.tsx");
  assert.match(src, /Purchase unavailable in app/);
  assert.match(src, /Boost purchase unavailable/);
  assert.equal(/Pay with App Store \/ Google Play/.test(src), false);
  assert.equal(/Continue to store billing/.test(src), false);
  assert.equal(/iapProductId/.test(src), false);
  // Optional web manage deep link is allowed; paid App Store CTA is not.
  assert.match(src, /Manage on web|my-boosts/);
});

test("boost keeps IAP blocked with optional web manage link only", () => {
  const src = read("app/boost.tsx");
  assert.match(src, /Purchase unavailable in app/);
  assert.match(src, /boost-manage-web/);
  assert.equal(/Pay with App Store \/ Google Play/.test(src), false);
  assert.equal(/iapProductId/.test(src), false);
});

test("subscription paid CTAs are unavailable in app (no external pay steer)", () => {
  const src = read("app/subscription.tsx");
  assert.match(src, /Unavailable in app/);
  assert.match(src, /sub_purchaseBlockedTitle/);
  assert.equal(/subscribe on flexamarket\.com/i.test(src), false);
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
