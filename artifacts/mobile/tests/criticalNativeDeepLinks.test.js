"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("delivery notification deep-links include delivery id", () => {
  const deep = read("lib/notificationDeepLink.ts");
  assert.match(deep, /\/delivery-tracking\?id=/);
  assert.match(deep, /deliveryId|referenceId|jobId/);
  assert.match(deep, /\/shop\/\$\{profileId\}/);
  assert.match(deep, /screen === "wallet".*\/orders/s);
});

test("delivery-tracking clears loading when id is missing", () => {
  const screen = read("app/delivery-tracking.tsx");
  // Professional empty state when deliveryId/id is absent (no dark technical error).
  assert.match(screen, /Live GPS tracking is not available yet|parseDeliveryId/);
  assert.match(screen, /setLoading\(false\)/);
  assert.match(screen, /params\.id|useLocalSearchParams|deliveryId/);
  assert.match(screen, /AppHeader/);
});

test("public seller profile screen + layout route exist for follow deep-links", () => {
  const screen = read("app/shop/[id].tsx");
  const layout = read("app/_layout.tsx");
  assert.match(screen, /shop|seller|listings|user/i);
  assert.match(layout, /name="shop\/\[id\]"/);
  assert.equal(screen.includes("NativePlaceholder"), false);
});

test("cart checkout offers Stripe hosted path (no wallet pay)", () => {
  const checkout = read("app/checkout.tsx");
  assert.match(checkout, /stripe-checkout/);
  assert.match(checkout, /Pay with card|Stripe/i);
  assert.equal(checkout.includes('paymentMethod: "wallet"'), false);
  assert.equal(checkout.includes("cartCheckout"), false);
  assert.match(checkout, /one listing at a time/);
});
