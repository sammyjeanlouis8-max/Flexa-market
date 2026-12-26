"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("restaurant checkout uses CheckoutStatus and never confirms canceled/failed payments", () => {
  const checkout = read("app/restaurant/checkout.tsx");
  const pay = read("lib/restaurantStripePay.ts");

  assert.match(checkout, /type CheckoutStatus/);
  assert.match(checkout, /payment_canceled/);
  assert.match(checkout, /payment_failed/);
  assert.match(checkout, /payment_pending/);
  assert.match(checkout, /confirmed/);
  assert.match(checkout, /submittingRef/);
  assert.match(checkout, /pendingOrderId/);
  assert.match(checkout, /presentRestaurantPayment/);
  assert.match(checkout, /fetchMyRestaurantOrder|isRestaurantOrderPaid/);
  assert.match(checkout, /restaurant-checkout-payment-canceled/);
  assert.match(checkout, /restaurant-checkout-payment-failed/);
  assert.match(checkout, /restaurant-checkout-payment-pending/);
  assert.match(checkout, /restaurant-checkout-confirmed/);

  // Canceled / failed must set status + error and must NOT set confirmed.
  const canceledIdx = checkout.indexOf('payResult.status === "canceled"');
  const failedIdx = checkout.indexOf('payResult.status === "failed"');
  assert.ok(canceledIdx > 0);
  assert.ok(failedIdx > canceledIdx);
  const canceledBlock = checkout.slice(canceledIdx, failedIdx);
  assert.match(canceledBlock, /setCheckoutStatus\("payment_canceled"\)/);
  assert.doesNotMatch(canceledBlock, /setCheckoutStatus\("confirmed"\)/);
  assert.doesNotMatch(canceledBlock, /clearRestaurantCart/);

  const afterFailed = checkout.slice(failedIdx, checkout.indexOf('payResult.status === "unavailable"'));
  assert.match(afterFailed, /setCheckoutStatus\("payment_failed"\)/);
  assert.doesNotMatch(afterFailed, /setCheckoutStatus\("confirmed"\)/);
  assert.doesNotMatch(afterFailed, /clearRestaurantCart/);

  // Hosted / unavailable stays pending — never paid locally.
  assert.match(checkout, /setCheckoutStatus\("payment_pending"\)/);

  assert.match(pay, /export async function presentRestaurantPayment/);
  assert.match(pay, /status: "unavailable"/);
  assert.match(pay, /restaurant\/my-orders\?payOrder=/);
  // Browser completion must not claim paid settlement.
  assert.doesNotMatch(
    pay.slice(pay.indexOf("openBrowserAsync")),
    /return \{ status: "completed" \}/,
  );
});

test("restaurant checkout fulfillment and delivery fee guards", () => {
  const checkout = read("app/restaurant/checkout.tsx");
  assert.match(checkout, /const canPickup = Boolean\(/);
  assert.match(checkout, /restaurant\.fulfillment === "pickup"/);
  assert.match(checkout, /restaurant\.pickupAvailable !== false/);
  assert.doesNotMatch(checkout, /!\s*restaurant\?\.fulfillment/);
  assert.match(checkout, /deliverySuspended/);
  assert.match(checkout, /validDeliveryFee/);
  assert.match(checkout, /restaurantLoading/);
  assert.match(checkout, /restaurantError/);
  assert.match(checkout, /Impossible de calculer les frais de livraison|restaurant_deliveryFeeUnknown/);
  assert.match(checkout, /const canSubmit = Boolean\(/);
  assert.match(checkout, /orderLines\.length > 0/);
  assert.match(checkout, /selectedFulfillmentAvailable/);
  assert.match(checkout, /hasValidAddress/);
  assert.match(checkout, /idempotencyKey: idem\.current/);
});

test("restaurant cart serializes writes and rejects invalid quantities", () => {
  const cart = read("lib/restaurantCart.ts");
  assert.match(cart, /enqueueWrite/);
  assert.match(cart, /sanitizeQuantity/);
  assert.match(cart, /cartConflictsWithRestaurant/);
  assert.match(cart, /savePendingCheckout/);
  assert.match(cart, /orderableLines/);
  assert.match(cart, /Math\.max\(0, Math\.floor/);
  assert.match(cart, /replaceQuantity/);
  assert.match(cart, /lines\[idx\]\.quantity \+ clean\.quantity/);
});

test("restaurantStripePay mirrors payment result statuses", () => {
  const pay = read("lib/restaurantStripePay.ts");
  for (const status of ["completed", "canceled", "failed", "unavailable"]) {
    assert.match(pay, new RegExp(`status: "${status}"`));
  }
  assert.match(pay, /getCheckoutWebOrigin\(\)/);
  assert.match(read("lib/apiBase.ts"), /EXPO_PUBLIC_WEB_ORIGIN/);
});

test("backend idempotent order resume returns payment for pending orders", () => {
  const routes = fs.readFileSync(
    path.join(root, "../api-server/src/routes/restaurants.ts"),
    "utf8",
  );
  assert.match(routes, /deduped: true/);
  assert.match(routes, /createRestaurantPaymentIntent/);
  assert.match(routes, /stillNeedsPay|requires_payment/);
});

test("restaurant recovery binds the customer and cart before making an order request", () => {
  const checkout = read("app/restaurant/checkout.tsx");
  const cart = read("lib/restaurantCart.ts");
  assert.ok(checkout.includes("pending.customerId === user?.id"));
  assert.ok(checkout.includes("pending.restaurantId === c.restaurantId"));
  assert.ok(checkout.includes("pending.cartVersion === c.updatedAt"));
  const save = checkout.indexOf("await savePendingCheckout(recovery)");
  assert.ok(save >= 0 && save < checkout.indexOf("await placeRestaurantOrder("));
  assert.doesNotMatch(cart, /clientSecret\??:/);
  assert.doesNotMatch(checkout, /isRestaurantOrderPaid\(result.order\) \|\|/);
});
