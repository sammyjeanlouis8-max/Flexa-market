"use strict";

/**
 * P0: infinite gray spinner under PDP title/details after listing loads.
 * Root cause: ProductEngagementBar rendered only ActivityIndicator while eng
 * stayed null when GET /listings/:id/engagement 404'd or hung on production.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("active PDP route renders PremiumListingDetail (not unused legacy UI)", () => {
  const route = read("app/listing/[id].tsx");
  assert.match(route, /PremiumListingDetail/);
  assert.match(route, /return <PremiumListingDetail/);
  const alias = read("app/listings/[id].tsx");
  assert.match(alias, /listing\/\[id\]/);
});

test("engagement fetch has timeout, cancel, bounded retries, empty fallback", () => {
  const api = read("lib/engagementApi.ts");
  assert.match(api, /emptyListingEngagement/);
  assert.match(api, /AbortController/);
  assert.match(api, /timeoutMs/);
  assert.match(api, /ENGAGEMENT_MAX_ATTEMPTS|retries/);
  assert.match(api, /404/);
});

test("ProductEngagementBar clears loading and keeps chrome on API failure", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  assert.match(bar, /emptyListingEngagement\(listingId\)/);
  assert.match(bar, /setLoading\(false\)/);
  assert.match(bar, /product-like/);
  assert.match(bar, /product-dislike/);
  assert.match(bar, /product-comments/);
  // Must not replace the entire bar with a lone spinner when eng is null.
  assert.doesNotMatch(
    bar,
    /if\s*\(\s*!eng\s*\)\s*\{[\s\S]{0,120}ActivityIndicator[\s\S]{0,80}return/,
  );
});

test("PremiumListingDetail keeps redesign hooks on the live native PDP", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(pdp, /EmeraldBenefitsStrip/);
  assert.match(pdp, /#065F46|flexaEmerald/);
  assert.match(pdp, /button-img-prev/);
  assert.match(pdp, /button-img-next/);
  assert.match(pdp, /pdp-message-seller/);
  assert.match(pdp, /listing-owner-panel/);
  assert.match(pdp, /ProductEngagementBar/);
  assert.match(pdp, /pdp-add-to-cart/);
  assert.match(pdp, /pdp-buy-now/);
});

test("OTA-safe: engagement spinner fix uses Expo RN modules only", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const api = read("lib/engagementApi.ts");
  assert.doesNotMatch(bar, /react-native-maps|expo-barcode|expo-camera/);
  assert.doesNotMatch(api, /react-native-maps|expo-barcode|expo-camera/);
});

test("web ProductEngagementBar resolves auth + soft-fails missing engagement API", () => {
  const webRoot = path.join(root, "..", "marketplace", "src");
  const bar = fs.readFileSync(path.join(webRoot, "components/ProductEngagementBar.tsx"), "utf8");
  assert.match(bar, /@\/contexts\/auth/);
  assert.doesNotMatch(bar, /@\/hooks\/use-auth/);
  assert.match(bar, /status === 404/);
  assert.match(bar, /retry:\s*1/);
  const web = fs.readFileSync(path.join(webRoot, "pages/ListingDetail.tsx"), "utf8");
  assert.match(web, /country: pdpCountry/);
  assert.match(web, /pdp-emerald-benefits-strip/);
  assert.match(web, /pdp-engagement-slot/);
});
