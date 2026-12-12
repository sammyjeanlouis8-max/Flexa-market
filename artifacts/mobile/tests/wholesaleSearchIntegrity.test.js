"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function priceForQty(product, qty) {
  const sorted = [...(product.tiers ?? [])].sort((a, b) => b.minQuantity - a.minQuantity);
  for (const tier of sorted) {
    const inMin = qty >= tier.minQuantity;
    const inMax = tier.maxQuantity == null || qty <= tier.maxQuantity;
    if (inMin && inMax) return tier.unitPrice;
  }
  return product.unitPrice;
}

function wholesaleMinimumOrderValue(unitPrice, minOrderQty) {
  const price = Number(unitPrice);
  const moq = Number(minOrderQty);
  if (!Number.isFinite(price) || !Number.isFinite(moq) || price <= 0 || moq <= 0) return null;
  return Math.round(price * moq * 100) / 100;
}

test("wholesale search uses server filters and stable offset pagination", () => {
  const search = read("app/wholesale/search.tsx");
  const api = read("lib/wholesaleApi.ts");

  assert.match(search, /hasMore=\{hasMore\}/);
  assert.doesNotMatch(search, /!minPrice && !maxPrice && !maxMoq && !inStockOnly/);
  assert.match(search, /AbortController/);
  assert.match(search, /page\.pagination\.offset \+ page\.pagination\.limit/);
  assert.match(search, /setRevision/);
  assert.match(search, /wholesale_noSearchMatches/);
  assert.match(api, /minPrice\?: number/);
  assert.match(api, /inStockOnly/);
  assert.match(api, /qs\.set\("inStockOnly", "1"\)/);
});

test("product card uses reachable tier pricing at MOQ", () => {
  const card = read("components/wholesale/WholesaleProductCard.tsx");
  assert.match(card, /priceForQty/);
  assert.match(card, /reachableTierPrices/);
  assert.match(card, /effectiveUnitPrice/);
  assert.doesNotMatch(
    card,
    /wholesaleMinimumOrderValue\(\s*Number\(product\.unitPrice\),\s*Number\(product\.minOrderQty\)\s*\)/,
  );

  const product = {
    unitPrice: 10,
    minOrderQty: 20,
    tiers: [
      { minQuantity: 1, maxQuantity: 19, unitPrice: 10 },
      { minQuantity: 20, maxQuantity: 49, unitPrice: 8 },
      { minQuantity: 50, maxQuantity: null, unitPrice: 6 },
    ],
  };
  const moq = Number(product.minOrderQty);
  const effective = priceForQty(product, moq);
  assert.equal(effective, 8);
  assert.equal(wholesaleMinimumOrderValue(effective, moq), 160);
});

test("search empty intermediate pages advance by server offset", () => {
  const search = read("app/wholesale/search.tsx");
  assert.match(search, /if \(!page\.products\.length && more\)/);
  assert.match(search, /continue/);
  assert.match(search, /new Map\(/);
});
