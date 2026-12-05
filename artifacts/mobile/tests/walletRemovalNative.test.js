/**
 * Regression: native Wallet / FM Card / BNPL / agents must not show wallet UI.
 * Legacy routes redirect to Orders. Run: node artifacts/mobile/tests/walletRemovalNative.test.js
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Drawer must not link to wallet / promo wallet
const drawer = read("components/shell/AppDrawer.tsx");
assert(!drawer.includes('href: "/wallet"'), "drawer still links /wallet");
assert(!drawer.includes("drawer-wallet"), "drawer-wallet testID still present");
assert(!drawer.includes("fetchWalletBalance"), "drawer still fetches wallet balance");
assert(!drawer.includes("drawer-agents"), "drawer must not expose MonCash agents entry");

// Profile
const profile = read("app/(tabs)/profile.tsx");
assert(!profile.includes('href: "/wallet"'), "profile still links /wallet");

// Payments settings
const payments = read("app/settings/payments.tsx");
assert(!payments.includes("fetchWalletBalance"), "settings/payments still loads wallet balance");
assert(!payments.includes('href: "/wallet-transfer"'), "settings/payments still links transfer");

// Route shells must Redirect to Orders — no wallet copy, no balance fetch
for (const file of [
  "app/wallet.tsx",
  "app/wallet-transfer.tsx",
  "app/wallet-history.tsx",
  "app/wallet-card.tsx",
  "app/wallet-cashout.tsx",
  "app/flex-card-repay.tsx",
  "app/bnpl.tsx",
  "app/agents.tsx",
]) {
  const src = read(file);
  assert(src.includes('Redirect') && src.includes('"/orders"'), `${file} must Redirect to /orders`);
  assert(!src.includes("fetchWalletBalance"), `${file} must not fetch wallet balance`);
  assert(!/FM Wallet|wallet balance|recharge|MonCash|FM Card/i.test(src), `${file} still shows wallet content`);
}

// Checkout must not call cart wallet checkout
const checkout = read("app/checkout.tsx");
assert(!checkout.includes("cartCheckout"), "checkout still calls cartCheckout wallet API");
assert(!checkout.includes('paymentMethod: "wallet"'), "checkout still uses wallet paymentMethod");
assert(checkout.includes("stripe-checkout") || checkout.includes("Pay with card"), "checkout missing Stripe path");

const listing = read("app/listing/[id].tsx");
assert(listing.includes("/stripe-checkout"), "Buy Now must use stripe-checkout");

const pathMap = read("lib/nativePath.ts");
assert(pathMap.includes('"/wallet/transfer": "/orders"'), "nativePath must remap transfer to /orders");
assert(pathMap.includes('"/bnpl": "/orders"'), "nativePath must remap bnpl to /orders");

const notif = read("lib/notificationsApi.ts");
assert(!notif.includes('return "/wallet"'), "notificationsApi still deep-links to /wallet");
assert(
  /wallet_recharged[\s\S]*return "\/orders"/.test(notif),
  "wallet_recharged must deep-link to /orders",
);
assert(!/wallet_recharged[\s\S]*return "\/settings\/payments"/.test(notif), "wallet_recharged must not open settings/payments");

console.log("walletRemovalNative.test.js OK");
