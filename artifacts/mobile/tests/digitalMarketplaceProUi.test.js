"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("digital marketplace card + hub icon categories exist", () => {
  assert.ok(fs.existsSync(path.join(root, "components/services/DigitalMarketplaceCard.tsx")));
  assert.ok(fs.existsSync(path.join(root, "components/services/DigitalServicesHomeContent.tsx")));
  assert.ok(fs.existsSync(path.join(root, "lib/digitalHubCategories.ts")));
  const hub = read("lib/digitalHubCategories.ts");
  assert.match(hub, /website-development/);
  assert.match(hub, /graphic-design/);
  assert.match(hub, /logo-design/);
  assert.match(hub, /video-editing/);
});

test("services hub wires digital browse home with recommended grid", () => {
  const index = read("app/services/index.tsx");
  assert.match(index, /DigitalServicesHomeContent/);
  assert.match(index, /digitalBrowseHome/);
  const home = read("components/services/DigitalServicesHomeContent.tsx");
  assert.match(home, /services-digital-recommended/);
  assert.match(home, /services_recommendedServices/);
  assert.match(home, /DigitalMarketplaceCard/);
});

test("recommended grid ranks listings without duplicating the browse home", () => {
  const home = read("components/services/DigitalServicesHomeContent.tsx");
  assert.match(home, /recommended/);
  assert.match(home, /sellerCompletedOrders/);
  assert.doesNotMatch(home, /services-digital-inspired/);
  assert.doesNotMatch(home, /services-digital-trending/);
});

test("digital detail has gallery, packages, sticky CTA, portfolio, reviews", () => {
  const detail = read("app/services/digital/[id].tsx");
  assert.match(detail, /digital-sticky-order|digital-sticky-cta/);
  assert.match(detail, /digital-package-tiers/);
  assert.match(detail, /fetchDigitalProviderPortfolio/);
  assert.match(detail, /services_aboutThisService|services_about/);
  assert.match(detail, /services_contactProvider/);
  assert.match(detail, /gallery/);
  assert.match(detail, /portfolioGrid|portfolioThumbs/);
  assert.match(detail, /services_clientReviews|services_reviews/);
});

test("digital marketplace i18n keys present in En/Fr/Ht/Es", () => {
  const keys = [
    "services_inspiredByHistory",
    "services_trendingNow",
    "services_recommendedServices",
    "services_hubWebApp",
    "services_aboutThisService",
    "services_contactProvider",
    "services_verifiedProvider",
  ];
  for (const file of [
    "locales/extraEn.ts",
    "locales/extraFr.ts",
    "locales/extraHt.ts",
    "locales/extraEs.ts",
  ]) {
    const src = read(file);
    for (const key of keys) {
      assert.match(src, new RegExp(`${key}:\\s*"[^"]+"`), `${file} missing ${key}`);
    }
  }
});
