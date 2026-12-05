/**
 * OTA: native PDP Details tab must stay dense (no sparse empty vertical gaps).
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const pdp = fs.readFileSync(path.join(root, "components/listing/PremiumListingDetail.tsx"), "utf8");

test("title and price share a tight block", () => {
  assert.match(pdp, /titlePriceBlock/);
  assert.match(pdp, /titlePriceBlock:\s*\{\s*gap:\s*2\s*\}/);
});

test("Details panel uses compact gap/padding", () => {
  assert.match(pdp, /panel:\s*\{[^}]*gap:\s*8/);
  assert.match(pdp, /paddingTop:\s*8/);
  assert.match(pdp, /specRow:[\s\S]*?paddingVertical:\s*7/);
});

test("no filler checkout-only service card", () => {
  assert.doesNotMatch(pdp, /Details confirmed at checkout/);
  assert.match(pdp, /shippingOptions\.length > 0 \|\| !!shippingReturn\?\.returnPolicy/);
});

test("OTA-safe: no new native modules", () => {
  assert.doesNotMatch(pdp, /react-native-maps|expo-barcode|expo-camera/);
});
