/**
 * Wholesale P0/P1 corrections — static surface checks (no OTA / no build).
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const apiRoot = path.join(__dirname, "..", "..", "api-server", "src");
const webRoot = path.join(__dirname, "..", "..", "marketplace", "src");
const read = (abs) => fs.readFileSync(abs, "utf8");

test("P0 web admin depots can verify/reject", () => {
  const page = read(path.join(webRoot, "pages/wholesale/WholesaleAdminWarehouses.tsx"));
  assert.match(page, /patchWarehouse/);
  assert.match(page, /verificationStatus/);
  assert.match(page, /admin-warehouse-verify/);
  assert.match(page, /admin-warehouse-reject/);
  assert.match(page, /\/wholesale\/stores\/\$\{w\.sellerId\}/);
});

test("P0 web favorites call real favorites API", () => {
  const page = read(path.join(webRoot, "pages/wholesale/WholesaleFavorites.tsx"));
  const api = read(path.join(webRoot, "lib/wholesaleApi.ts"));
  assert.match(page, /fetchWholesaleFavorites/);
  assert.match(page, /removeWholesaleFavorite/);
  assert.match(api, /\/api\/wholesale\/favorites/);
  assert.doesNotMatch(page, /Demo favorites/);
});

test("P0 native settings uses /seller/settings", () => {
  const page = read(path.join(root, "app/wholesale/seller/settings.tsx"));
  const api = read(path.join(root, "lib/wholesaleApi.ts"));
  assert.match(page, /fetchSellerSettings|putSellerSettings/);
  assert.match(api, /\/wholesale\/seller\/settings/);
  assert.doesNotMatch(page, /\/wholesale\/seller\/profile/);
});

test("P1 web inventory/inquiry/store/edit wired", () => {
  const inv = read(path.join(webRoot, "pages/wholesale/WholesaleSellerInventory.tsx"));
  const inq = read(path.join(webRoot, "pages/wholesale/WholesaleInquiryDetail.tsx"));
  const store = read(path.join(webRoot, "pages/wholesale/WholesaleStore.tsx"));
  const edit = read(path.join(webRoot, "pages/wholesale/WholesaleSellerEdit.tsx"));
  assert.match(inv, /fetchWholesaleInventory|patchWholesaleInventoryStock/);
  assert.match(inq, /fetchWholesaleInquiry|patchWholesaleInquiry/);
  assert.match(store, /fetchWholesaleStore/);
  assert.match(edit, /WHOLESALE_PACKAGING_TYPES|wholesaleUnitType|minOrderQty/);
  assert.doesNotMatch(inq, /WholesaleLiveProductsPage/);
});

test("P1 native search has category + price/MOQ filters", () => {
  const search = read(path.join(root, "app/wholesale/search.tsx"));
  assert.match(search, /WHOLESALE_CATEGORIES/);
  assert.match(search, /wholesale-search-min-price/);
  assert.match(search, /wholesale-search-max-moq/);
  assert.match(search, /wholesale-search-in-stock/);
});

test("P1 KYC unified on native verification/documents", () => {
  const ver = read(path.join(root, "app/wholesale/verification.tsx"));
  const docs = read(path.join(root, "app/wholesale/seller/documents.tsx"));
  assert.match(ver, /SellerNativeVerification/);
  assert.match(ver, /module=\"wholesale\"/);
  assert.match(docs, /SellerNativeVerification/);
});

test("API adds derived seller/admin routes + chat-only preserved", () => {
  const routes = read(path.join(apiRoot, "routes/wholesale.ts"));
  assert.match(routes, /\/wholesale\/seller\/analytics/);
  assert.match(routes, /\/wholesale\/seller\/customers/);
  assert.match(routes, /\/wholesale\/seller\/earnings/);
  assert.match(routes, /\/wholesale\/admin\/sellers/);
  assert.match(routes, /contactOnly:\s*true/);
  assert.doesNotMatch(routes, /Buy now|Add to cart/);
});
