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
});

test("restaurantStripePay mirrors payment result statuses", () => {
  const pay = read("lib/restaurantStripePay.ts");
  for (const status of ["completed", "canceled", "failed", "unavailable"]) {
    assert.match(pay, new RegExp(`status: "${status}"`));
  }
  assert.match(pay, /EXPO_PUBLIC_WEB_ORIGIN/);
  assert.match(pay, /flexamarket\.com/);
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

// Exercise the actual queue and cart functions with an in-memory AsyncStorage adapter.
async function loadCart() {
  const { stripTypeScriptTypes } = require("node:module");
  const source = read("lib/restaurantCart.ts").replace(
    'import AsyncStorage from "@react-native-async-storage/async-storage";',
    `const storage = new Map();
     const AsyncStorage = {
       getItem: async key => storage.get(key) ?? null,
       setItem: async (key, value) => storage.set(key, value),
       removeItem: async key => storage.delete(key)
     };`,
  );
  const js = stripTypeScriptTypes(source);
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}

test("cart separates instructions and excludes reservations from delivery fees", async () => {
  const api = await loadCart();
  await api.clearRestaurantCart();
  const r = {id:8,name:"Kitchen"};
  const line = {dailyMenuItemId:1, quantity:1, price:10, currency:"USD", mode:"order", optionIds:[5,3], notes:"No salt"};
  await api.upsertCartLine(r, line);
  await api.upsertCartLine(r, {...line, notes:"Extra sauce"}, "add");
  const c = await api.upsertCartLine(r, {...line, optionIds:[3,5]}, "add");
  assert.deepEqual(c.lines.map(l => [l.notes,l.quantity]), [["No salt",2],["Extra sauce",1]]);
  const delivery = {...c, fulfillment:"delivery"};
  assert.equal(api.cartTotals(delivery,4,31).total,34);
  assert.equal(api.cartTotals(delivery,4,30).total,30);
  assert.equal(api.cartTotals({...delivery,lines:[{...line,mode:"reserve"}]},4).total,0);
});

test("payment completion only removes the matching customer's unchanged basket", async () => {
  const api = await loadCart();
  await api.clearRestaurantCart();
  const original = await api.upsertCartLine({id:4,name:"Kitchen"}, {dailyMenuItemId:1,quantity:1,mode:"order",price:7});
  const pending = {customerId:8,orderId:15,restaurantId:4,idempotencyKey:"attempt",cartVersion:original.updatedAt};
  await api.savePendingCheckout(pending);
  await api.finishPaidCheckout(9,15);
  await api.finishPaidCheckout(8,16);
  assert.equal((await api.getPendingCheckout()).orderId,15);
  const change = api.setCartMeta({specialInstructions:"Changed"});
  await api.finishPaidCheckout(8,15);
  const updated = await change;
  assert.equal((await api.getRestaurantCart()).specialInstructions,"Changed");
  assert.equal(await api.getPendingCheckout(),null);
  await api.savePendingCheckout({...pending, orderId:17, cartVersion:updated.updatedAt});
  await api.finishPaidCheckout(8,15);
  assert.equal((await api.getPendingCheckout()).orderId,17);
  await api.finishPaidCheckout(8,17);
  assert.equal(await api.getRestaurantCart(),null);
  assert.equal(await api.getPendingCheckout(),null);
});
