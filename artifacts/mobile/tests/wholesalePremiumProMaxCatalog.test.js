"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("wholesale home matches Premium Pro Max catalog layout", () => {
  const src = read("app/wholesale/index.tsx");
  assert.match(src, /wholesale-hero-banner/);
  assert.match(src, /WHOLESALE_HERO_SLIDES/);
  assert.match(src, /wholesale-sell-cta/);
  assert.match(src, /wholesale_addProduct/);
  assert.match(src, /wholesale-home-cat-all/);
  assert.match(src, /compact/);
  assert.match(src, /wholesale_deals/);
  assert.doesNotMatch(src, /wholesale-info-cards/);
  assert.match(src, /useWindowDimensions/);
  assert.match(src, /request\.current/);
});

test("wholesale product card supports compact mode", () => {
  const src = read("components/wholesale/WholesaleProductCard.tsx");
  assert.match(src, /compact\s*=\s*false/);
  assert.match(src, /compact && \{ aspectRatio: 1\.42 \}/);
  assert.match(src, /wholesale_contactSupplier/);
});

test("wholesale Pro Max i18n keys exist in en/ht/fr/es", () => {
  for (const rel of [
    "locales/wholesaleEn.ts",
    "locales/wholesaleHt.ts",
    "locales/wholesaleFr.ts",
    "locales/wholesaleEs.ts",
  ]) {
    const src = read(rel);
    for (const key of [
      "wholesale_deals",
      "wholesale_seeAll",
      "wholesale_catAll",
      "wholesale_searchProductsOrSuppliers",
    ]) {
      assert.match(src, new RegExp(`${key}:`));
    }
  }
});
