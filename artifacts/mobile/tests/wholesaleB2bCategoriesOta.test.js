/**
 * Wholesale B2B category taxonomy + packaging + chat-only (OTA-safe surface checks).
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native taxonomy has 12 B2B wholesale categories", () => {
  const tax = read("lib/wholesaleTaxonomy.ts");
  assert.match(tax, /Food & Beverages/);
  assert.match(tax, /Agriculture & Fresh Produce/);
  assert.match(tax, /Clothing & Footwear/);
  assert.match(tax, /Beauty & Personal Care/);
  assert.match(tax, /Electronics & Accessories/);
  assert.match(tax, /Household & Cleaning Supplies/);
  assert.match(tax, /Construction Materials & Hardware/);
  assert.match(tax, /Automotive & Spare Parts/);
  assert.match(tax, /Industrial Equipment/);
  assert.match(tax, /Packaging & Supplies/);
  assert.match(tax, /Office & School Supplies/);
  assert.match(tax, /Health & Medical Supplies/);
  assert.match(tax, /isWholesaleQaListing/);
  assert.match(tax, /QA\[-_\]\?ISO|isWholesaleQaListing/);
});

test("categories screens use shared taxonomy slugs", () => {
  const index = read("app/wholesale/categories/index.tsx");
  const slug = read("app/wholesale/categories/[slug].tsx");
  assert.match(index, /WHOLESALE_CATEGORIES/);
  assert.match(index, /wholesale-category-\$/);
  assert.match(slug, /findWholesaleCategory/);
});

test("packaging includes bulk + classic wholesale units", () => {
  const pack = read("lib/wholesalePackaging.ts");
  for (const p of ["dozen", "carton", "box", "bag", "case", "pallet", "bulk", "custom"]) {
    assert.match(pack, new RegExp(`"${p}"`));
  }
  assert.match(pack, /WHOLESALE_PACKAGING_TYPES = \[[\s\S]*"bulk"/);
});

test("PDP offers chat and quotes without direct checkout", () => {
  const pdp = read("app/wholesale/products/[id].tsx");
  assert.match(pdp, /wholesale-chat-seller/);
  assert.match(pdp, /wholesale_buyerInfoNote/);
  assert.match(read("locales/wholesaleEn.ts"), /Stripe card only after acceptance/);
  assert.doesNotMatch(pdp, /Buy now|Add to cart|pdp-buy-now|pdp-add-to-cart/);
});
