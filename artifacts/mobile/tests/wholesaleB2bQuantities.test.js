"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("wholesale packaging helpers reject retail unit and clamp MOQ", async () => {
  const mod = await import("../lib/wholesalePackaging.ts");
  assert.equal(mod.normalizePackagingType("unit"), null);
  assert.equal(mod.normalizePackagingType("Carton"), "carton");
  assert.equal(mod.isWholesaleConfigComplete({ wholesaleUnitType: "unit", itemsPerPackage: 1, minOrderQty: 1, quantityIncrement: 1, unitPrice: 10 }), false);
  assert.equal(mod.isWholesaleConfigComplete({ wholesaleUnitType: "carton", itemsPerPackage: 12, minOrderQty: 1, quantityIncrement: 1, unitPrice: 120 }), false);
  assert.equal(mod.isWholesaleConfigComplete({ wholesaleUnitType: "carton", itemsPerPackage: 12, minOrderQty: 5, quantityIncrement: 1, unitPrice: 120 }), true);
  assert.equal(mod.clampWholesaleQty(1, { minOrderQty: 5, quantityIncrement: 1, stockQuantity: 100 }), 5);
  assert.equal(mod.clampWholesaleQty(7, { minOrderQty: 5, quantityIncrement: 2, stockQuantity: 100 }), 7); // 5+1*2=7
  assert.equal(mod.totalItemsForQty(5, 12), 60);
  const bad = mod.validateWholesalePublishFields({ wholesaleUnitType: "unit", itemsPerPackage: 1, minOrderQty: 1, quantityIncrement: 1, unitPrice: 10 });
  assert.equal(bad.ok, false);
  const retailMoq = mod.validateWholesalePublishFields({
    wholesaleUnitType: "carton",
    itemsPerPackage: 12,
    minOrderQty: 1,
    quantityIncrement: 1,
    unitPrice: 10,
  });
  assert.equal(retailMoq.ok, false);
});

test("seller new form requires depot first + packaging chips", () => {
  const src = read("app/wholesale/seller/new.tsx");
  assert.match(src, /wholesale_formVerifiedDepot/);
  assert.match(read("locales/wholesaleEn.ts"), /wholesale_formVerifiedDepot: "1 · Verified depot \(required first\)"/);
  assert.match(src, /WHOLESALE_PACKAGING_TYPES/);
  assert.match(src, /itemsPerPackage/);
  assert.match(src, /quantityIncrement/);
  assert.match(src, /validateWholesalePublishFields/);
  assert.doesNotMatch(src, /wholesaleUnitType: "unit"/);
});

test("product detail enforces MOQ / increment / quote and supplier CTAs", () => {
  const src = read("app/wholesale/products/[id].tsx");
  assert.match(src, /clampWholesaleQty/);
  assert.match(src, /totalItemsForQty/);
  assert.match(src, /Estimated quote/);
  assert.ok(src.includes('${totalItems} ${copy("pieces")}'));
  assert.match(src, /wholesale-qty-minus/);
  assert.match(src, /wholesale_requestQuote/);
  assert.match(src, /wholesale_messageSupplier/);
  assert.match(src, /wholesale-quote-form/);
  assert.match(src, /wholesale_quoteRequestTitle/);
  assert.match(src, /wholesale_deliveryLocationHint/);
  assert.match(src, /placeholderTextColor=\{C\.secondaryText\}/);
  assert.doesNotMatch(src, /Buy now|Add to cart/i);
});

test("Admin access remains staff-gated in seller center", () => {
  const seller = read("app/wholesale/seller/index.tsx");
  const access = read("lib/wholesaleAccess.ts");
  assert.match(seller, /canAccessWholesaleAdmin/);
  assert.match(access, /canAccessWholesaleAdmin/);
  assert.match(access, /isSuperAdmin \|\| user\.isAdmin/);
});
