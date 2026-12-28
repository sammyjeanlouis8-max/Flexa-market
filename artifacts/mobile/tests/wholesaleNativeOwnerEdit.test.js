"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native wholesale PDP shows Edit for owner, not Message/Quote", () => {
  const pdp = read("app/wholesale/products/[id].tsx");
  assert.ok(pdp.includes("viewerId = Number(user?.id ?? 0)"));
  assert.ok(pdp.includes("productSellerId = Number(product?.sellerId ?? 0)"));
  assert.ok(pdp.includes("viewerId === productSellerId"));
  assert.ok(pdp.includes("product.viewerIsOwner === true"));
  assert.ok(pdp.includes("managedSellerId === productSellerId"));
  assert.match(pdp, /wholesale-pdp-edit/);
  assert.match(pdp, /wholesale-pdp-my-store/);
  assert.match(pdp, /isOwner \? \(/);
  assert.match(pdp, /\/wholesale\/seller\/products\/\$\{product\.id\}\/edit/);
});

test("native seller hub lists mine products with Edit", () => {
  const seller = read("app/wholesale/seller/index.tsx");
  assert.match(seller, /sellerListings\(\(params\) => fetchWholesaleProducts/);
  assert.match(read("../../lib/wholesale/catalog.ts"), /fetchPage\(\{ mine: true, limit, offset \}\)/);
  assert.match(seller, /wholesale-seller-my-products/);
  assert.match(seller, /wholesale-seller-edit-/);
});

test("native store owner skips country and uses Number id compare", () => {
  const store = read("app/wholesale/stores/[id].tsx");
  assert.match(store, /Number\(user!\.id\) === Number\(sellerId\)/);
  assert.match(store, /isOwner \? undefined/);
  const card = read("components/wholesale/WholesaleProductCard.tsx");
  assert.match(card, /Number\(user\.id\) === Number\(product\.sellerId\)/);
});
