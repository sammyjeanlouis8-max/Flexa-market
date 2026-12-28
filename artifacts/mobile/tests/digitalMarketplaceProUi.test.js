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
  assert.match(home, /cardWidth/);
  assert.match(home, /columns = winW >= 900 \? 3 : 2/);
  assert.doesNotMatch(home, /fullWidth/);
  assert.doesNotMatch(home, /flexGrow:\s*1/);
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
  assert.match(detail, /digital-service-gallery-pager/);
  assert.match(detail, /pagingEnabled/);
  assert.match(detail, /nestedScrollEnabled/);
  assert.match(detail, /showGalleryPhoto/);
  assert.match(detail, /portfolioGrid|portfolioThumbs/);
  assert.match(detail, /services_clientReviews|services_reviews/);
  assert.match(detail, /localizeDigitalPackageText/);
  assert.match(detail, /services_revision/);
  assert.match(detail, /emptyNote/);
});

test("digital detail empty-state copy is localized in Fr/Ht/Es", () => {
  const expected = {
    "locales/extraFr.ts": {
      services_noPortfolio: "Aucun portfolio pour le moment.",
      services_noReviews: "Aucun avis pour le moment.",
    },
    "locales/extraHt.ts": {
      services_noPortfolio: "Poko gen portfolio.",
      services_noReviews: "Pa gen avis pou kounye a.",
    },
    "locales/extraEs.ts": {
      services_noPortfolio: "Aún no hay portafolio.",
      services_noReviews: "Aún no hay reseñas.",
    },
  };
  for (const [file, keys] of Object.entries(expected)) {
    const src = read(file);
    for (const [key, value] of Object.entries(keys)) {
      assert.ok(src.includes(`${key}: "${value}"`), `${file} ${key}`);
    }
    assert.doesNotMatch(src, /services_noPortfolio:\s*"Non portfolio photos yet\."/);
    assert.doesNotMatch(src, /services_noReviews:\s*"Non reviews yet\."/);
  }
});

test("web digital detail gallery can slide between photos", () => {
  const web = fs.readFileSync(
    path.join(root, "../marketplace/src/pages/services/digital/DigitalServiceDetail.tsx"),
    "utf8",
  );
  assert.match(web, /digital-service-gallery/);
  assert.match(web, /snap-x snap-mandatory/);
  assert.match(web, /overflow-x-auto/);
  assert.match(web, /showPhoto/);
  assert.match(web, /onPointerMove/);
  assert.match(web, /ChevronLeft/);
  assert.match(web, /ChevronRight/);
});

test("local services hub uses two columns on phones", () => {
  const hub = read("app/services/index.tsx");
  assert.match(hub, /columns = winW >= 900 \? 3 : 2/);
  assert.doesNotMatch(hub, /winW >= 640 \? 2 : 1/);
});

test("local service detail slides cover and portfolio photos", () => {
  const detail = read("app/services/[id].tsx");
  assert.match(detail, /ServicePhotoPager/);
  assert.match(detail, /fetchServicesPortfolio/);
  assert.match(detail, /local-service-gallery/);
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
