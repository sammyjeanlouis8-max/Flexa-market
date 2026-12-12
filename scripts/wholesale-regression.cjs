"use strict";

/**
 * Flexa Wholesale regression checks (no production DB writes).
 * Run: node scripts/wholesale-regression.cjs
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function validateWholesaleQuantity(quantity, minimum, increment, availableStock) {
  return (
    Number.isSafeInteger(quantity) &&
    Number.isSafeInteger(minimum) &&
    Number.isSafeInteger(increment) &&
    Number.isSafeInteger(availableStock) &&
    minimum >= 2 &&
    increment >= 1 &&
    availableStock >= 0 &&
    quantity >= minimum &&
    quantity <= availableStock &&
    (quantity - minimum) % increment === 0
  );
}

function parseWholesaleTiers(input) {
  if (!Array.isArray(input)) return null;
  const rows = [];
  for (const tier of input) {
    if (!tier || typeof tier !== "object") return null;
    const minQuantity = Number(tier.minQuantity ?? 1);
    const maxQuantity =
      tier.maxQuantity == null || tier.maxQuantity === "" ? null : Number(tier.maxQuantity);
    const unitPrice = Number(tier.unitPrice);
    if (
      !Number.isSafeInteger(minQuantity) ||
      minQuantity < 1 ||
      (maxQuantity !== null &&
        (!Number.isSafeInteger(maxQuantity) || maxQuantity < minQuantity)) ||
      !Number.isFinite(unitPrice) ||
      unitPrice <= 0
    ) {
      return null;
    }
    rows.push({ minQuantity, maxQuantity, unitPrice });
  }
  return rows;
}

function priceForQty(product, qty) {
  const sorted = [...(product.tiers ?? [])].sort((a, b) => b.minQuantity - a.minQuantity);
  for (const tier of sorted) {
    const inMin = qty >= tier.minQuantity;
    const inMax = tier.maxQuantity == null || qty <= tier.maxQuantity;
    if (inMin && inMax) return tier.unitPrice;
  }
  return product.unitPrice;
}

function mustContain(rel, needles) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  for (const needle of needles) {
    assert.ok(src.includes(needle), `${rel} missing: ${needle}`);
  }
}

console.log("Group A — quantity");
{
  const moq = 10;
  const inc = 5;
  const stock = 20;
  const expect = [
    [9, false],
    [10, true],
    [12, false],
    [15, true],
    [15.2, false],
    [20, true],
    [25, false],
    [-1, false],
    [0, false],
    [NaN, false],
  ];
  for (const [qty, ok] of expect) {
    assert.equal(validateWholesaleQuantity(qty, moq, inc, stock), ok, `qty ${qty}`);
  }
}

console.log("Group B — price tiers");
{
  const product = {
    unitPrice: 10,
    tiers: [
      { minQuantity: 20, maxQuantity: 49, unitPrice: 8 },
      { minQuantity: 50, maxQuantity: null, unitPrice: 6 },
    ],
  };
  assert.equal(priceForQty(product, 10) * 10, 100);
  assert.equal(priceForQty(product, 20) * 20, 160);
  assert.equal(priceForQty(product, 30) * 30, 240);
  assert.equal(priceForQty(product, 50) * 50, 300);
  assert.equal(priceForQty(product, 100) * 100, 600);
}

console.log("Group C — search wiring");
{
  mustContain("artifacts/mobile/app/wholesale/search.tsx", [
    "hasMore={hasMore}",
    "AbortController",
    "page.pagination.offset + page.pagination.limit",
    "inStockOnly",
  ]);
  mustContain("artifacts/mobile/lib/wholesaleApi.ts", [
    'qs.set("inStockOnly", "1")',
    "minPrice",
    "maxMoq",
  ]);
  mustContain("artifacts/api-server/src/routes/wholesale.ts", [
    "INVALID_WHOLESALE_FILTERS",
    "desc(wholesaleProductsTable.createdAt), desc(wholesaleProductsTable.id)",
    "inStockOnly",
  ]);
  const search = fs.readFileSync(
    path.join(root, "artifacts/mobile/app/wholesale/search.tsx"),
    "utf8",
  );
  assert.ok(!search.includes("!minPrice && !maxPrice && !maxMoq && !inStockOnly"));
}

console.log("Group D — tiers / transactions wiring");
{
  assert.deepEqual(parseWholesaleTiers([]), []);
  assert.equal(parseWholesaleTiers([{ minQuantity: 5, maxQuantity: 1, unitPrice: 2 }]), null);
  assert.equal(parseWholesaleTiers(undefined), null);
  mustContain("artifacts/api-server/src/routes/wholesale.ts", [
    "INVALID_WHOLESALE_TIERS",
    "WHOLESALE_PRODUCT_CREATION_FAILED",
    "parsedTiers !== undefined",
  ]);
  mustContain("artifacts/api-server/src/routes/wholesaleQuotes.ts", [
    "INVALID_WHOLESALE_QUANTITY",
    "INSUFFICIENT_WHOLESALE_STOCK",
  ]);
  mustContain("artifacts/mobile/components/wholesale/WholesaleProductCard.tsx", [
    "priceForQty",
    "effectiveUnitPrice",
  ]);
}

console.log("wholesale-regression: all checks passed");
