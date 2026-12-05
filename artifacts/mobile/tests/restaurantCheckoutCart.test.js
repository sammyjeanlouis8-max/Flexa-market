"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("restaurant checkout uses presentRestaurantPayment and clears cart only after payment success", () => {
  const checkout = read("app/restaurant/checkout.tsx");
  const pay = read("lib/restaurantStripePay.ts");

  assert.match(checkout, /presentRestaurantPayment/);
  assert.match(checkout, /from ["']@\/lib\/restaurantStripePay["']/);
  assert.match(checkout, /clearRestaurantCart/);
  assert.match(checkout, /deliveryMethod|fulfillment/);
  assert.match(checkout, /merchant|pickup/);

  // Payment presenter must exist with PaymentSheet + hosted fallback.
  assert.match(pay, /export async function presentRestaurantPayment/);
  assert.match(pay, /@stripe\/stripe-react-native/);
  assert.match(pay, /PaymentSheet|initPaymentSheet|presentPaymentSheet/);
  assert.match(pay, /restaurant\/my-orders\?payOrder=/);
  assert.match(pay, /completed/);
  assert.match(pay, /canceled/);
  assert.match(pay, /failed/);
  assert.match(pay, /unavailable/);

  // Cart must not be cleared immediately after placeRestaurantOrder.
  const placeIdx = checkout.indexOf("placeRestaurantOrder(");
  const clearIdx = checkout.indexOf("await clearRestaurantCart(");
  assert.ok(placeIdx >= 0, "placeRestaurantOrder must be called");
  assert.ok(clearIdx >= 0, "clearRestaurantCart must appear");
  assert.ok(clearIdx > placeIdx, "clearRestaurantCart must come after placeRestaurantOrder");

  // clearRestaurantCart only after payment completed path.
  const payCallIdx = checkout.indexOf("presentRestaurantPayment(");
  assert.ok(payCallIdx >= 0);
  assert.ok(clearIdx > payCallIdx, "clearRestaurantCart must come after presentRestaurantPayment");

  const completedBlock = checkout.slice(checkout.lastIndexOf("status === \"completed\"") >= 0
    ? checkout.indexOf('payResult.status === "canceled"')
    : payCallIdx);
  assert.match(completedBlock, /clearRestaurantCart/);
  assert.match(checkout, /payResult\.status === "canceled"/);
  assert.match(checkout, /payResult\.status === "failed"/);

  // Must not treat order placement alone as success that clears cart.
  assert.equal(
    /await placeRestaurantOrder[\s\S]{0,400}?await clearRestaurantCart/.test(checkout),
    false,
    "must not clear cart immediately after placeRestaurantOrder without payment",
  );

  // Old PaymentSheet-blocked done note removed.
  assert.equal(checkout.includes("Native PaymentSheet requires"), false);
  assert.equal(checkout.includes("restaurant_paymentSheetNote"), false);
});

test("restaurantStripePay mirrors beauty payment result statuses", () => {
  const pay = read("lib/restaurantStripePay.ts");
  for (const status of ["completed", "canceled", "failed", "unavailable"]) {
    assert.match(pay, new RegExp(`status: "${status}"`));
  }
  assert.match(pay, /EXPO_PUBLIC_WEB_ORIGIN/);
  assert.match(pay, /flexamarket\.com/);
});
