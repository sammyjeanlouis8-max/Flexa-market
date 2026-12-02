"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("cart and checkout screens are native (no WebView)", () => {
  for (const rel of [
    "app/(tabs)/cart.tsx",
    "app/checkout.tsx",
    "app/checkout-success.tsx",
    "context/CartContext.tsx",
    "lib/checkoutApi.ts",
  ]) {
    const source = read(rel);
    assert.equal(source.includes("SafeWebView"), false, rel);
    assert.equal(source.includes("react-native-webview"), false, rel);
    assert.equal(source.includes("<WebView"), false, rel);
  }
});

test("cart context persists with website storage key", () => {
  const ctx = read("context/CartContext.tsx");
  assert.match(ctx, /flexamarket_cart/);
  assert.match(ctx, /AsyncStorage/);
  assert.match(ctx, /addItem/);
  assert.match(ctx, /removeItem/);
  assert.match(ctx, /updateQuantity/);
  assert.match(ctx, /itemsForCountry/);
});

test("checkout API and screens are Stripe-only (no wallet payment)", () => {
  const api = read("lib/checkoutApi.ts");
  assert.match(api, /\/delivery\/calculate-price/);
  assert.match(api, /\/me\/addresses/);
  assert.match(api, /DOMINICAN|isDominicanListingCountry/);
  assert.equal(api.includes('paymentMethod: "wallet"'), false);
  assert.equal(api.includes("/wallet/balance"), false);
  assert.equal(api.includes("/cart/checkout"), false);

  const checkout = read("app/checkout.tsx");
  assert.match(checkout, /createStripeCheckoutSession|stripeCheckoutApi/);
  assert.match(checkout, /Pay with card \(Stripe\)|Pay with Stripe/);
  assert.equal(checkout.includes("Flexa Wallet"), false);
  assert.equal(checkout.includes('paymentMethod: "wallet"'), false);
  assert.equal(checkout.includes("fetchWalletBalance"), false);

  const stripeApi = read("lib/stripeCheckoutApi.ts");
  assert.match(stripeApi, /\/stripe\/checkout/);
});

test("root layout wires CartProvider and checkout routes", () => {
  const layout = read("app/_layout.tsx");
  assert.match(layout, /CartProvider/);
  assert.match(layout, /name="checkout"/);
  assert.match(layout, /name="checkout-success"/);
  const tabs = read("app/(tabs)/_layout.tsx");
  assert.match(tabs, /name="cart"/);
  assert.match(tabs, /href:\s*null/);
  const header = read("components/shell/AppHeader.tsx");
  assert.match(header, /nav-cart/);
  assert.match(header, /shopping-cart/);
});

test("listing detail supports Add to Cart", () => {
  const listing = read("app/listing/[id].tsx");
  assert.match(listing, /useCart/);
  assert.match(listing, /addItem/);
  assert.match(listing, /Add to Cart/);
  assert.equal(listing.includes("NativePlaceholder"), false);
});

test("cart screen is no longer a placeholder", () => {
  const cart = read("app/(tabs)/cart.tsx");
  assert.equal(cart.includes("NativePlaceholder"), false);
  assert.match(cart, /Checkout/);
  assert.match(cart, /updateQuantity|Qty/);
});

test("drawer and wallet do not reintroduce native wallet checkout", () => {
  const drawer = read("components/shell/AppDrawer.tsx");
  assert.equal(drawer.includes('href: "/wallet"'), false);
  assert.equal(drawer.includes("drawer-wallet"), false);
  assert.equal(drawer.includes("fetchWalletBalance"), false);

  const wallet = read("app/wallet.tsx");
  assert.match(wallet, /Wallet unavailable in app|unavailable/);
  assert.equal(wallet.includes("fetchWalletBalance"), false);
  assert.equal(wallet.includes("Pay with Flexa Wallet"), false);

  const profile = read("app/(tabs)/profile.tsx");
  assert.equal(profile.includes('href: "/wallet"'), false);
  assert.equal(profile.includes('label: "Wallet"'), false);

  const driverDash = read("app/driver-dashboard.tsx");
  assert.equal(driverDash.includes('href: "/wallet"'), false);

  const notifApi = read("lib/notificationsApi.ts");
  assert.equal(notifApi.includes('return "/wallet"'), false);
});
