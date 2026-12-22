"use strict";

/**
 * Market Core Pro Max wiring smoke (node:test — no vitest required in mobile).
 * Run: node --test artifacts/mobile/tests/marketCoreProMax.smoke.test.js
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const mobileRoot = path.join(__dirname, "..");
const repoArtifacts = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(mobileRoot, rel), "utf8");
const readArt = (rel) => fs.readFileSync(path.join(repoArtifacts, rel), "utf8");

test("native ship carrier + Haiti FM", () => {
  const api = read("lib/ordersApi.ts");
  const order = read("app/orders/[id].tsx");
  assert.match(api, /registerOrderTracking/);
  assert.match(api, /fetchCarriers/);
  assert.match(order, /market-carrier-input/);
  assert.match(order, /market-tracking-input/);
  assert.match(order, /order-ship-haiti/);
  assert.match(order, /registerOrderTracking/);
});

test("native createOffer + Make offer UI", () => {
  const offers = read("lib/offersApi.ts");
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(offers, /export async function createOffer/);
  assert.match(pdp, /createOffer/);
  assert.match(pdp, /testID="pdp-make-offer"/);
  assert.match(pdp, /testID="pdp-offer-submit"/);
});

test("PaymentSheet + market PI (not Checkout Session secret)", () => {
  const pay = read("lib/marketStripePay.ts");
  const checkout = read("app/stripe-checkout.tsx");
  const marketStripe = readArt("api-server/src/lib/marketStripe.ts");
  const stripeRoutes = readArt("api-server/src/routes/stripeCheckout.ts");
  assert.match(marketStripe, /flexaModule: "market"/);
  assert.match(marketStripe, /markMarketOrderPaidFromStripe/);
  assert.match(stripeRoutes, /"\/stripe\/payment-intent"/);
  assert.match(pay, /presentPaymentSheet/);
  assert.match(pay, /paymentIntentClientSecret/);
  assert.match(pay, /Checkout Session client_secret cannot be used/);
  assert.match(checkout, /createMarketPaymentIntent/);
  assert.match(checkout, /presentMarketPayment/);
});

test("reviews, Connect, global search, sequential cart Stripe", () => {
  const reviews = read("lib/reviewsApi.ts");
  const order = read("app/orders/[id].tsx");
  const payments = read("app/settings/payments.tsx");
  const search = read("app/(tabs)/search.tsx");
  const checkout = read("app/checkout.tsx");
  const cart = readArt("marketplace/src/pages/Cart.tsx");
  const connect = read("lib/stripeConnectApi.ts");
  assert.match(reviews, /\/reviews/);
  assert.match(order, /createReview/);
  assert.match(order, /order-leave-review/);
  assert.match(connect, /\/stripe\/connect\/status/);
  assert.match(payments, /payments-stripe-connect/);
  assert.match(search, /fetchGlobalSearch/);
  assert.match(search, /q\.length >= 2/);
  assert.match(checkout, /checkout-multi-item-hint/);
  assert.match(cart, /cart-pay-stripe/);
  assert.match(cart, /\/api\/stripe\/checkout/);
});

test("admin suspend and boost days with store-only purchases", () => {
  const admin = read("components/admin/AdminActionList.tsx");
  const boostVideo = read("app/boost-video.tsx");
  const boost = read("app/boost.tsx");
  assert.match(admin, /\/admin\/moderation\//);
  assert.match(admin, /suspend/);
  assert.match(admin, /days: 7/);
  assert.match(boostVideo, /purchaseVideoBoostProduct|loadVideoBoostProducts/);
  assert.equal(/Pay with App Store \/ Google Play/.test(boostVideo), false);
  assert.match(boost, /BoostVideoScreen productFirst/);
  assert.doesNotMatch(boost + boostVideo, /initiateBoostWallet|openBrowserAsync|verify-stripe/);
  assert.match(boostVideo, /boost-manage-in-app/);
});
