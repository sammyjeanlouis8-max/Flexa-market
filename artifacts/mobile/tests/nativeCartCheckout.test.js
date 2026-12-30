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
    "app/cart.tsx",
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

test("native checkout uses Stripe card path (wallet cart not used in UI)", () => {
  const api = read("lib/checkoutApi.ts");
  const checkout = read("app/checkout.tsx");
  const listing = read("components/listing/PremiumListingDetail.tsx");
  // Legacy wallet cart helpers may remain in checkoutApi for website parity;
  // native checkout UI must not call them.
  assert.match(api, /\/cart\/checkout/);
  assert.equal(checkout.includes("cartCheckout"), false);
  assert.equal(checkout.includes('paymentMethod: "wallet"'), false);
  assert.match(checkout, /stripe-checkout|Pay with card/);
  assert.match(listing, /stripe-checkout/);
});

test("root layout wires CartProvider and checkout routes", () => {
  const layout = read("app/_layout.tsx");
  assert.match(layout, /CartProvider/);
  assert.match(layout, /name="checkout"/);
  assert.match(layout, /name="checkout-success"/);
  assert.match(layout, /name="cart"/);
});

test("listing detail supports Add to Cart", () => {
  const listing = read("components/listing/PremiumListingDetail.tsx");
  assert.match(listing, /useCart/);
  assert.match(listing, /addItem/);
  assert.match(listing, /pdp-add-to-cart/);
  assert.equal(listing.includes("NativePlaceholder"), false);
});

test("cart screen is no longer a placeholder", () => {
  const alias = read("app/cart.tsx");
  const cart = read("app/(tabs)/cart.tsx");
  assert.match(alias, /Redirect/);
  assert.equal(cart.includes("NativePlaceholder"), false);
  assert.match(cart, /cart_checkoutCard|stripe-checkout|\/checkout/);
  assert.match(cart, /updateQuantity|cart_qty/);
});

test("recovery consumes only the verified buyer's paid quantity once", async () => {
  const { restorePending, finishCartOrder } = await import("../lib/cartSettlement.ts");
  const order = { buyerId: 7, orderId: 41, quantity: 1 };
  const raw = JSON.parse(JSON.stringify([{ listingId: 1, quantity: 3, pending: [order] }]));
  const restored = raw.map(item => ({ ...item, pending: restorePending(item.pending) }));
  assert.equal(finishCartOrder(restored, 8, 41, 1, true), restored);
  assert.equal(finishCartOrder(restored, 7, 41, 2, true), restored);
  const paid = finishCartOrder(restored, 7, 41, 1, true);
  assert.equal(paid[0].quantity, 2);
  assert.equal(finishCartOrder(paid, 7, 41, 1, true), paid);
  const canceled = finishCartOrder(restored, 7, 41, 1, false);
  assert.equal(canceled[0].quantity, 3);
  assert.deepEqual(canceled[0].pending, []);
});

test("an old receipt cannot change the same product added again", async () => {
  const { finishCartOrder, restorePending } = await import("../lib/cartSettlement.ts");
  const replacement = [{ listingId: 1, quantity: 1, pending: restorePending(undefined) }];
  assert.equal(finishCartOrder(replacement, 7, 41, 1, true), replacement);
});

test("native cart blocks buying own products and hides them without deleting pending payment records", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const cart = fs.readFileSync(path.join(__dirname, "../context/CartContext.tsx"), "utf8");
  assert.match(cart, /if \(buyerId != null && item.sellerId === buyerId\) return;/);
  assert.match(cart, /\.filter\(item => buyerId == null \|\| item.sellerId !== buyerId\)/);
  assert.match(cart, /cartTotalsByCurrency\(products\)/);
  assert.match(cart, /count: products.length/);
  assert.match(cart, /for \(const item of current.current\)/);
  assert.match(cart, /order.buyerId !== buyerId/);
});
