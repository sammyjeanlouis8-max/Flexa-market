/**
 * OTA: native PDP Details — Pro Max 2027 density (Temu-tight, Flexa brand).
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const pdp = fs.readFileSync(path.join(root, "components/listing/PremiumListingDetail.tsx"), "utf8");

test("title/proof/price hero block stays dense", () => {
  assert.match(pdp, /titlePriceBlock/);
  assert.match(pdp, /pdp-title-price/);
  assert.match(pdp, /proofRow/);
  assert.match(pdp, /priceRow/);
  assert.match(pdp, /titlePriceBlock:\s*\{\s*gap:\s*4\s*\}/);
});

test("Details panel uses Pro Max compact gap/padding", () => {
  assert.match(pdp, /panel:\s*\{[^}]*gap:\s*6/);
  assert.match(pdp, /paddingTop:\s*6/);
});

test("compact detail rows and shipping and returns accordions", () => {
  assert.match(pdp, /pdp-info-rows/);
  assert.match(pdp, /setOpenShip.*pdp-shipping-accordion/);
  assert.match(pdp, /setOpenReturns.*pdp-returns-accordion/);
  assert.doesNotMatch(pdp, /Details confirmed at checkout/);
  assert.doesNotMatch(pdp, /free shipping|customs duties|before christmas/i);
});

test("dense seller strip + unchanged purchase bar CTAs", () => {
  assert.match(pdp, /pdp-view-seller/);
  assert.match(pdp, /pdp-seller-message/);
  assert.match(pdp, /pdp-seller-card/);
  assert.match(pdp, /pdp-purchase-bar/);
  assert.match(pdp, /pdp-add-to-cart/);
  assert.match(pdp, /pdp-buy-now/);
  assert.match(pdp, /pdp-message-seller/);
});

test("OTA-safe: no new native modules", () => {
  assert.doesNotMatch(pdp, /react-native-maps|expo-barcode|expo-camera/);
});
