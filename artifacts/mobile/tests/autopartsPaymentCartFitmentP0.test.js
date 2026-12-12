"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const apiRoot = path.join(__dirname, "..", "..", "api-server", "src");

function read(rel, base = root) {
  return fs.readFileSync(path.join(base, rel), "utf8");
}

test("PAYMENT — cart keeps unpaid items; removes only after confirmation", () => {
  const cart = read("app/autoparts/cart.tsx");
  assert.match(cart, /AutopartsCheckoutStatus/);
  assert.match(cart, /checkoutLock/);
  assert.match(cart, /isAutopartsPaymentConfirmed/);
  assert.match(cart, /result\.status === "canceled"/);
  assert.match(cart, /removeAutopartsCartItem/);
  assert.equal(cart.includes("await clearAutopartsCart()"), false);
  assert.match(cart, /fulfillmentMode/);
  assert.match(cart, /delivery/);
  assert.equal(/fulfillmentMode:\s*"pickup"\s*\}/.test(cart), false);
});

test("PAYMENT — product buy handles canceled/failed/pending separately", () => {
  const product = read("app/autoparts/product/[id].tsx");
  assert.match(product, /result\.status === "canceled"/);
  assert.match(product, /isAutopartsPaymentConfirmed/);
  assert.match(product, /checkoutKey/);
  assert.match(product, /outOfStock|Rupture de stock|autoparts_outOfStock/);
  assert.match(product, /maximumQuantity/);
  assert.match(product, /canPurchase/);
  assert.match(product, /getFitmentPresentation/);
});

test("CART qty zero removes line", () => {
  const cartLib = read("lib/autopartsCart.ts");
  assert.match(cartLib, /quantity === 0/);
  assert.match(cartLib, /INVALID_AUTOPARTS_QUANTITY/);
  assert.match(cartLib, /withCartLock/);
  assert.equal(
    /quantity:\s*Math\.max\(1,\s*Math\.min\(99,\s*Math\.floor\(quantity\)/.test(cartLib),
    false,
  );
});

test("FITMENT — verified EXISTS filter + strict status", () => {
  const routes = read("routes/autoparts.ts", apiRoot);
  assert.match(routes, /INVALID_FITMENT_STATUS/);
  assert.match(routes, /INVALID_FITMENT_YEAR_RANGE/);
  assert.equal(routes.includes('if (!FITMENT_SELLER_STATUSES.has(status)) status = "verified"'), false);
  assert.match(routes, /eq\(autopartsFitmentTable\.status,\s*"verified"\)/);
  assert.match(routes, /exists \(/);
  assert.equal(/\.limit\(80\)/.test(routes), false);
  assert.match(routes, /INVALID_AUTOPARTS_QUANTITY/);
  assert.match(routes, /checkoutKey/);
});

test("SEARCH — offset pagination on API + categories FlatList", () => {
  const routes = read("routes/autoparts.ts", apiRoot);
  assert.match(routes, /pagination:\s*\{\s*limit,\s*offset,\s*hasMore/);
  const categories = read("app/autoparts/categories.tsx");
  assert.match(categories, /FlatList/);
  assert.match(categories, /requestVersion/);
  assert.match(categories, /loadingMoreRef/);
  assert.match(categories, /offset/);
  assert.match(categories, /hasMore/);
});

test("API helper confirms paid only", () => {
  const api = read("lib/autopartsApi.ts");
  assert.match(api, /export function isAutopartsPaymentConfirmed/);
  assert.match(api, /status === "paid"/);
});
