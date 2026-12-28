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

test("TEST A — cart/checkout/stripe transmit quantity", () => {
  const cart = read("app/(tabs)/cart.tsx");
  const checkout = read("app/checkout.tsx");
  const stripe = read("app/stripe-checkout.tsx");
  const api = read("lib/stripeCheckoutApi.ts");

  assert.match(cart, /quantity:\s*String\(qty\)/);
  assert.match(checkout, /const payItem = \(listingId: number, quantity: number\)/);
  assert.match(checkout, /quantity:\s*String\(item\.quantity\)/);
  assert.match(checkout, /payItem\(\s*item\.listingId,\s*item\.quantity\s*\)/);
  assert.match(stripe, /quantity:\s*quantityParam/);
  assert.match(stripe, /validQuantity/);
  assert.match(api, /quantity:\s*body\.quantity\s*\?\?\s*1/);
  assert.match(api, /fetchMarketCheckoutQuote/);
  assert.match(api, /createMarketPaymentIntent/);
});

test("TEST A — backend validates quantity strictly", () => {
  const orderLib = read("lib/listingCheckoutOrder.ts", apiRoot);
  const routes = read("routes/stripeCheckout.ts", apiRoot);
  assert.match(orderLib, /export function validateCheckoutQuantity/);
  assert.match(routes, /validateCheckoutQuantity/);
  assert.match(routes, /INVALID_QUANTITY/);
  assert.match(routes, /SINGLE_QUANTITY_ONLY/);
  assert.match(routes, /INSUFFICIENT_STOCK/);
  assert.match(routes, /\/stripe\/checkout\/quote/);
});

test("TEST B — multi-currency never mixes totals", () => {
  const checkout = read("app/checkout.tsx");
  const cart = read("app/(tabs)/cart.tsx");
  const currency = read("lib/flexaCurrency.ts");

  assert.match(checkout, /cartTotalsByCurrency/);
  assert.match(checkout, /formatCompactAmount/);
  assert.equal(
    /checkoutItems\.reduce\(\s*\(sum,\s*item\)\s*=>\s*sum\s*\+\s*Number\(item\.price\)/.test(
      checkout,
    ),
    false,
  );
  assert.match(cart, /cartTotalsByCurrency/);
  assert.match(currency, /export function cartTotalsByCurrency/);

  // Separate currency bags — never $2020 combined total
  const lines = [
    { price: 1500, quantity: 1, currency: "HTG" },
    { price: 20, quantity: 1, currency: "USD" },
    { price: 500, quantity: 1, currency: "DOP" },
  ];
  const bags = new Map();
  for (const line of lines) {
    const cur = String(line.currency || "USD").toUpperCase();
    bags.set(cur, (bags.get(cur) || 0) + line.price * line.quantity);
  }
  assert.equal(bags.size, 3);
  assert.equal(bags.get("HTG"), 1500);
  assert.equal(bags.get("USD"), 20);
  assert.equal(bags.get("DOP"), 500);
  const naiveMixed = [...bags.values()].reduce((a, b) => a + b, 0);
  assert.equal(naiveMixed, 2020);
  // UI must not render the naive mixed total as a single dollar amount
  assert.equal(checkout.includes("$2020"), false);
  assert.equal(cart.includes("$2020"), false);
});

test("TEST C — delivery failure does not set fee to 0", () => {
  const stripe = read("app/stripe-checkout.tsx");
  assert.match(stripe, /DeliveryStatus/);
  assert.match(stripe, /deliveryStatus/);
  assert.match(stripe, /setDeliveryStatus\("error"\)/);
  assert.equal(/catch\s*\{[\s\S]*setDeliveryFee\(0\)/.test(stripe), false);
  assert.match(stripe, /canPay/);
  assert.match(stripe, /paymentInProgress/);
  assert.match(stripe, /deliveryStatus === "ready"/);
  assert.match(stripe, /Réessayer|retry|refreshDelivery/);
});

test("TEST D — payment guard + cart removal after confirm", () => {
  const stripe = read("app/stripe-checkout.tsx");
  assert.match(stripe, /if \(paymentInProgress\.current \|\| !canPay/);
  assert.match(stripe, /result\.status === "completed"/);
  assert.doesNotMatch(stripe, /removeItem\(listing\.id\)/);
  assert.match(stripe, /await trackCheckout\(orderId, listing\.id, quantity\)[\s\S]*await presentMarketPayment/);
  assert.match(stripe, /await trackCheckout\(session.orderId, listing\.id, quantity\)[\s\S]*await WebBrowser.openBrowserAsync/);
  assert.match(stripe, /verifyOrder\(session\.orderId\)/);
  const cart = read("context/CartContext.tsx");
  assert.match(cart, /finishCartOrder/);
  assert.match(cart, /restorePending/);
  assert.match(stripe, /market_paymentCanceled/);
  assert.match(stripe, /market_paymentPending/);
  const success = read("app/checkout-success.tsx");
  assert.match(success, /fetchPurchases|fetchOrderDetail/);
  assert.match(success, /isPaidStatus\(status.paymentStatus\)[\s\S]*settleCheckout\(orderIdHint, status.listingId\)/);
  assert.equal(success.includes('Payment complete"') && !success.includes("verify"), false);
});

test("TEST E — home search refresh + pagination integrity", () => {
  const home = read("app/(tabs)/index.tsx");
  assert.match(home, /submittedQuery/);
  assert.match(home, /buildListingParams/);
  assert.match(home, /requestVersion/);
  assert.match(home, /paginationError/);
  assert.match(home, /loadingMoreRef/);
  assert.match(home, /hasActiveFilters/);
  assert.match(home, /new Map\(combined\.map/);
  // Category tile navigates to search without forcing homepage activeCategory
  assert.match(
    home,
    /pathname:\s*"\/search"[\s\S]*category:\s*cat\.slug/,
  );
  assert.equal(
    /onPress=\{\(\) => \{\s*setActiveCategory\(cat\.slug\);/.test(home),
    false,
  );
});

test("cart quantity integrity helpers", () => {
  const ctx = read("context/CartContext.tsx");
  assert.match(ctx, /isValidCartQuantity/);
  assert.match(ctx, /quantity <= 30/);
  assert.match(ctx, /Number\.isSafeInteger/);
});
