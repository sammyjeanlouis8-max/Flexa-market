"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Pro Max PDP uses emerald palette tokens", () => {
  const colors = read("constants/colors.ts");
  assert.match(colors, /#065F46/);
  assert.match(colors, /flexaEmerald/);
  assert.match(colors, /#064E3B/);
  assert.match(colors, /#ECFDF5/);
});

test("EmeraldBenefitsStrip is policy-backed (no fabricated free shipping)", () => {
  const strip = read("components/listing/EmeraldBenefitsStrip.tsx");
  assert.match(strip, /pdp-emerald-benefits-strip/);
  assert.match(strip, /Secure checkout/);
  assert.match(strip, /Buyer protection/);
  const titles = [...strip.matchAll(/title:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(titles.length >= 2);
  assert.ok(!titles.some((t) => /free shipping|duty|customs/i.test(t)));
});

test("PremiumListingDetail wires emerald strip + Message in purchase bar", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(pdp, /EmeraldBenefitsStrip/);
  assert.match(pdp, /pdp-message-seller/);
  assert.match(pdp, /pdp-purchase-bar/);
  assert.match(pdp, /flexaEmeraldDark/);
  assert.doesNotMatch(pdp, /#2F1B68/);
  assert.doesNotMatch(pdp, /WhatsApp/);
  assert.match(pdp, /createConversation/);
});

test("OTA: Pro Max PDP redesign uses existing RN / Expo modules only", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.doesNotMatch(pdp, /react-native-maps|expo-barcode|expo-camera/);
  assert.match(pdp, /expo-linear-gradient/);
});
