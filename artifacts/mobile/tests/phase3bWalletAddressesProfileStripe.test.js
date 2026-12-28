"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const PHASE3B_SCREENS = [
  "app/addresses.tsx",
  "app/edit-profile.tsx",
  "app/stripe-checkout.tsx",
  "app/language-picker.tsx",
  "app/esim.tsx",
];

test("Phase 3B screens are native (no WebView / no NativePlaceholder)", () => {
  for (const rel of PHASE3B_SCREENS) {
    const source = read(rel);
    assert.equal(source.includes("NativePlaceholder"), false, rel);
    assert.equal(
      /from\s+["']react-native-webview["']|<\s*WebView\b/.test(source),
      false,
      rel,
    );
  }
});

test("wallet screens removed from native; deep links remap to Orders", () => {
  const api = read("lib/walletApi.ts");
  const pathMap = read("lib/nativePath.ts");
  const notFound = read("app/+not-found.tsx");
  // CORE-014: customer wallet calls are quarantined (no live /wallet/balance from native)
  assert.match(api, /NATIVE_WALLET_DISABLED/);
  assert.match(api, /assertNativeWalletBlocked/);
  assert.doesNotMatch(api, /authed\("\/wallet\/balance"/);
  assert.equal(fs.existsSync(path.join(root, "app/wallet.tsx")), false);
  assert.equal(fs.existsSync(path.join(root, "app/wallet-transfer.tsx")), false);
  assert.match(pathMap, /"\/wallet": "\/orders"/);
  assert.match(notFound, /\/wallet/);
  assert.match(notFound, /\/orders/);
});

test("addresses CRUD hits /me/addresses", () => {
  const api = read("lib/addressesApi.ts");
  const screen = read("app/addresses.tsx");
  assert.match(api, /\/me\/addresses/);
  assert.match(api, /method:\s*"PATCH"/);
  assert.match(api, /method:\s*"DELETE"/);
  assert.match(api, /\/default/);
  assert.match(screen, /createAddress|updateAddress|deleteAddress|setDefaultAddress/);
  assert.match(screen, /Haiti|Dominican/);
});

test("edit profile uses users PUT, language, password, avatar upload", () => {
  const api = read("lib/profileApi.ts");
  const screen = read("app/edit-profile.tsx");
  assert.match(api, /\/users\/\$\{userId\}/);
  assert.match(api, /\/auth\/language/);
  assert.match(api, /\/auth\/change-password/);
  assert.match(api, /\/storage\/uploads\/request-url/);
  assert.match(screen, /updateUserProfile|uploadAvatarImage|changePassword/);
  assert.equal(screen.includes("NativePlaceholder"), false);
});

test("stripe checkout creates hosted session and opens system browser", () => {
  const api = read("lib/stripeCheckoutApi.ts");
  const screen = read("app/stripe-checkout.tsx");
  assert.match(api, /\/stripe\/checkout/);
  assert.match(api, /shippingName/);
  assert.match(screen, /expo-web-browser|WebBrowser\.openBrowserAsync/);
  assert.equal(
    /from\s+["']react-native-webview["']|<\s*WebView\b/.test(screen),
    false,
  );
  assert.match(screen, /createStripeCheckoutSession/);
});

test("eSIM screen is explicitly deferred without fake plans", () => {
  const esim = read("app/esim.tsx");
  assert.match(esim, /DEFERRED/);
  assert.match(esim, /not available|not ready/i);
  assert.match(esim, /will not show fake plans/i);
  assert.equal(/\$\d+\.\d+|Buy now|Subscribe/i.test(esim), false);
});

test("listing wires Stripe for Buy Now card path", () => {
  const listing = read("components/listing/PremiumListingDetail.tsx");
  assert.match(listing, /stripe-checkout/);
  assert.match(listing, /pdp-buy-now/);
});

test("inventory marks addresses/profile/stripe native; wallet BLOCKED in app", () => {
  const data = JSON.parse(read("docs/phase3-migration-inventory.json"));
  const byId = Object.fromEntries(data.features.map((f) => [f.id, f]));
  for (const id of ["addresses", "edit-profile", "stripe-single-item", "language-picker"]) {
    assert.equal(byId[id].status, "FULLY_NATIVE", id);
  }
  for (const id of ["wallet", "wallet-history", "wallet-transfer", "wallet-topup", "bnpl", "flex-card-repay", "esim"]) {
    assert.equal(byId[id].status, "BLOCKED", id);
  }
  assert.ok(data.summaryCounts.FULLY_NATIVE >= 20);
  assert.ok(data.summaryCounts.BLOCKED >= 10);
});

test("root layout registers Phase 3B routes and LanguageProvider", () => {
  const layout = read("app/_layout.tsx");
  assert.match(layout, /LanguageProvider/);
  for (const name of [
    "addresses",
    "edit-profile",
    "stripe-checkout",
    "language-picker",
    "esim",
  ]) {
    assert.match(layout, new RegExp(`name="${name}"`));
  }
  // Wallet screens fully removed from native — do not register Stack routes.
  assert.equal(layout.includes('name="wallet"'), false);
  assert.equal(layout.includes('name="wallet-transfer"'), false);
});

test("account settings Add Product opens the seller route with accessible controls on web and native", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const read = (relative) => fs.readFileSync(path.join(__dirname, "../..", relative), "utf8");
  const settings = read("marketplace/src/pages/Settings.tsx");
  const native = read("mobile/app/(tabs)/profile.tsx");
  assert.match(settings, /href="\/sell"[\s\S]*?focus-visible:ring-2[\s\S]*?aria-label=\{t\("settings.addProduct"\)\}[\s\S]*?button-settings-add-product/);
  assert.match(read("marketplace/src/App.tsx"), /<Route path="\/sell" component=\{Sell\}/);
  assert.match(native, /label: t\("tabSell"\)[^\n]*href: "\/sell"/);
  assert.match(native, /accessibilityRole="button"\s+accessibilityLabel=\{qa.label\}\s+onPress=\{\(\) => openLink\(qa.href\)\}/);
  assert.ok(fs.existsSync(path.join(__dirname, "../app/(tabs)/sell.tsx")));
});
