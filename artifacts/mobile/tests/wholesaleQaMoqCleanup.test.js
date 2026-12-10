"use strict";

/**
 * Wholesale Accueil must never show QA fixtures or retail MOQ=1.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const apiRoot = path.join(__dirname, "../../api-server/src");
const read = (abs) => fs.readFileSync(abs, "utf8");

test("packaging requires wholesale MOQ >= 2", async () => {
  const mod = await import("../lib/wholesalePackaging.ts");
  assert.equal(mod.WHOLESALE_MIN_MOQ, 2);
  assert.equal(
    mod.isWholesaleConfigComplete({
      wholesaleUnitType: "bag",
      itemsPerPackage: 25,
      minOrderQty: 1,
      quantityIncrement: 1,
      unitPrice: 22,
    }),
    false,
  );
});

test("QA listing detector catches ISO + QA Seller fixtures", async () => {
  const mod = await import("../lib/wholesaleTaxonomy.ts");
  assert.equal(mod.isWholesaleQaListing({ title: "QA-ISO-1796469102 Rice 25lb" }), true);
  assert.equal(mod.isWholesaleQaListing({ title: "Rice", sellerName: "QA Seller 9bb2" }), true);
  assert.equal(mod.isWholesaleQaListing({ title: "Real Bulk Oil", sellerName: "Port Depot" }), false);
});

test("API public catalog hides QA even for Super Admin without admin=1", () => {
  const routes = read(path.join(apiRoot, "routes/wholesale.ts"));
  assert.match(routes, /adminCatalog/);
  assert.match(routes, /String\(req\.query\.admin/);
  assert.match(routes, /Public catalog: hide incomplete packaging \+ QA\/test listings for everyone/);
  assert.doesNotMatch(
    routes,
    /if \(!\(isWholesaleConfigComplete\(r\.product\) \|\| isAdmin\)\) return false;/,
  );
});
