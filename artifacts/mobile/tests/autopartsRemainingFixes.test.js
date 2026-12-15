"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const api = fs.readFileSync(path.join(root, "../api-server/src/routes/autoparts.ts"), "utf8");
const web = (rel) => fs.readFileSync(path.join(root, "../marketplace/src", rel), "utf8");

test("vehicle search does not return unrelated parts when fitment is missing", () => {
  const filter = api.slice(api.indexOf("if (vehicleFilter)"), api.indexOf("if (barcode)", api.indexOf("if (vehicleFilter)")));
  assert.match(filter, /eq\(autopartsFitmentTable.status, "verified"\)/);
  assert.match(filter, /autopartsFitmentTable.catalogProductId.*=.*autopartsListingsTable.catalogProductId/);
  assert.match(filter, /listingConds.push\(\s*sql`exists/);
  assert.match(filter, /where\(and\(\.\.\.fitConds\)\)/);
  assert.doesNotMatch(filter, /\.limit\(/);
  assert.match(api, /where\(and\(\.\.\.listingConds\)\)/);
});

test("barcode identifiers persist and barcode search stays exact", () => {
  assert.match(api, /rememberListingIdentifiers/);
  assert.match(api, /if \(barcode\)/);
});

test("part requests accept web field names", () => {
  assert.match(api, /body\.make \?\? body\.vehicleMake/);
  assert.match(api, /body\.oem \?\? body\.oemNumber/);
  assert.match(api, /vehicleMake: row\.make/);
});

test("offers without a listing can still checkout", () => {
  assert.doesNotMatch(api, /Offer must reference a listing to checkout/);
  assert.match(api, /request\.title/);
});

test("mobile seller center opens store orders and incoming requests", () => {
  const center = read("app/autoparts/center.tsx");
  assert.match(center, /\/autoparts\/orders\?scope=store/);
  assert.match(center, /\/autoparts\/seller-requests/);
  assert.match(read("app/autoparts/orders.tsx"), /fetchStoreAutopartsOrders/);
  assert.match(read("app/autoparts/seller-requests.tsx"), /fetchOpenAutopartsRequests/);
});

test("fitment save errors are shown and category search sends country", () => {
  assert.match(read("app/autoparts/add-product.tsx"), /fitmentSaveFailed/);
  assert.doesNotMatch(read("app/autoparts/add-product.tsx"), /status: "verified",[\s\S]{0,80}catch\(\(\) => undefined\)/);
  assert.match(read("app/autoparts/categories.tsx"), /country: browseCountry/);
  assert.match(read("app/autoparts/product\/\[id\]\.tsx"), /autoparts-add-cart/);
  assert.match(read("components/autoparts/AutopartsShell.tsx"), /\/autoparts\/cart/);
});

test("web store products come from the public store detail", () => {
  const store = web("pages/autoparts/StoreDetail.tsx");
  assert.match(store, /fetchAutopartsStoreDetail/);
  assert.doesNotMatch(store, /fetchAutopartsListings/);
  assert.match(web("pages/autoparts/Map.tsx"), /No map location/);
  assert.match(web("components/autoparts/AutoPartsDesktopHome.tsx"), /\/autoparts\/cart/);
  assert.match(web("pages/autoparts/AddProduct.tsx"), /createAutopartsListingFitment/);
});
