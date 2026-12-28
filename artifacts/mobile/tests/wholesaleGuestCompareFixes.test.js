"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const mobile = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(mobile, rel), "utf8");

test("guest wholesale product, store, and warehouse requests carry a browse country", () => {
  const product = read("app/wholesale/products/[id].tsx");
  const store = read("app/wholesale/stores/[id].tsx");
  const warehouse = read("app/wholesale/warehouses/[id].tsx");
  const api = read("lib/wholesaleApi.ts");
  const routes = fs.readFileSync(
    path.join(mobile, "../api-server/src/routes/wholesale.ts"),
    "utf8",
  );

  for (const page of [product, store]) {
    assert.ok(page.includes("resolveStaffBrowseCountry({ user, marketCountry: country })"));
    assert.ok(page.includes("browse.allCountries ? undefined : browse.country"));
  }
  assert.ok(product.includes("fetchWholesaleProduct(productId, { token, country: buyerCountry })"));
  assert.doesNotMatch(product, /if \(!token \|\| !Number\.isFinite\(productId\)\) return;/);
  assert.ok(store.includes("country: isOwner ? undefined : browseCountry"));
  assert.match(warehouse, /country: browseCountry/);
  assert.match(api, /wholesale\/warehouses\/\$\{id\}\$\{suffix\}/);
  assert.match(routes, /resolveBuyerCountry\(\{/);
  assert.match(routes, /queryCountry: String\(req\.query\.country/);
});

test("compare list is kept on the device after a product is added", () => {
  const api = read("lib/wholesaleApi.ts");
  assert.match(api, /flexa_wholesale_compare_v1/);
  assert.match(api, /writeCompareIds/);
  assert.match(api, /fetchWholesaleProduct\(id, opts\)/);
});

test("wholesale disputes, blocks, notifications, and team invites use stored records", () => {
  const routes = fs.readFileSync(
    path.join(mobile, "../api-server/src/routes/wholesale.ts"),
    "utf8",
  );
  assert.match(routes, /wholesaleDisputesTable/);
  assert.match(routes, /userBlocksTable/);
  assert.match(routes, /wholesale_team_invite/);
  assert.match(routes, /wholesaleInquiriesTable/);
  assert.doesNotMatch(routes, /Team invites are not enabled for Wholesale yet/);
  assert.doesNotMatch(routes, /wholesale disputes are not filed as online tickets/);
  const orders = read("app/wholesale/orders/[id].tsx");
  assert.match(orders, /wholesale-dispute-submit/);
});
