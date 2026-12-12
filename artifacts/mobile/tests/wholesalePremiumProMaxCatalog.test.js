"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("wholesale home matches premium marketplace discovery layout", () => {
  const src = read("app/wholesale/index.tsx");
  assert.doesNotMatch(src, /wholesale-sell-cta/);
  assert.match(src, /wholesale-home-cat-all|wholesale-home-cat-\$/);
  assert.match(src, /compact/);
  assert.match(src, /wholesale_deals|wholesale\.home\.offers/);
  assert.doesNotMatch(src, /wholesale-info-cards/);
  assert.match(src, /useWindowDimensions/);
  assert.match(src, /request\.current/);
  assert.match(src, /numColumns=\{columns\}/);
  assert.match(src, /onEndReached/);
  assert.match(src, /openWholesaleSearch/);
});

test("wholesale product card supports compact premium home mode", () => {
  const src = read("components/wholesale/WholesaleProductCard.tsx");
  assert.match(src, /compact\s*=\s*false/);
  assert.match(src, /contentFit="contain"/);
  assert.match(src, /productPrice/);
  assert.match(src, /wholesale_contactSupplier/);
  assert.match(src, /priceForQty/);
});

test("creation CTA lives on seller profile, not homepage", () => {
  const home = read("app/wholesale/index.tsx");
  const shell = read("components/wholesale/WholesaleShell.tsx");
  const seller = read("app/wholesale/seller/index.tsx");
  const store = read("app/wholesale/stores/[id].tsx");
  assert.doesNotMatch(home, /wholesale-sell-cta/);
  assert.match(shell, /showHeaderSell = false/);
  assert.match(seller, /wholesale-seller-add-product/);
  assert.match(seller, /Mes produits|wholesale_myProducts/);
  assert.match(store, /wholesale-store-add-product/);
  assert.match(store, /isOwner/);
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
      "wholesale_myProducts",
      "wholesale_resetFilters",
    ]) {
      assert.match(src, new RegExp(`${key}:`));
    }
  }
});
