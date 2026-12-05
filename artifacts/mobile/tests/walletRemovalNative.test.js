/**
 * Regression: native Wallet screens are fully removed (not merely gated).
 * Legacy deep links remap to Orders via nativePath + not-found. No wallet UI.
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));

const removed = [
  "app/wallet.tsx",
  "app/wallet-transfer.tsx",
  "app/wallet-history.tsx",
  "app/wallet-card.tsx",
  "app/wallet-cashout.tsx",
  "components/NativeWalletUnavailable.tsx",
  "components/WalletUnavailable.tsx",
];
for (const file of removed) {
  assert.equal(exists(file), false, `${file} must be deleted from native app`);
}

const layout = read("app/_layout.tsx");
for (const name of ["wallet", "wallet-transfer", "wallet-history", "wallet-card", "wallet-cashout"]) {
  assert.equal(layout.includes(`name="${name}"`), false, `_layout still registers ${name}`);
}

const drawer = read("components/shell/AppDrawer.tsx");
assert.equal(drawer.includes('href: "/wallet"'), false);
assert.equal(drawer.includes("drawer-wallet"), false);
assert.equal(drawer.includes("fetchWalletBalance"), false);

const profile = read("app/(tabs)/profile.tsx");
assert.equal(profile.includes('href: "/wallet"'), false);

const payments = read("app/settings/payments.tsx");
assert.equal(payments.includes("fetchWalletBalance"), false);
assert.equal(payments.includes('href: "/wallet-transfer"'), false);

const notFound = read("app/+not-found.tsx");
assert.match(notFound, /Redirect/);
assert.match(notFound, /\/orders/);
assert.match(notFound, /\/wallet/);

const pathMap = read("lib/nativePath.ts");
assert.match(pathMap, /"\/wallet": "\/orders"/);
assert.match(pathMap, /"\/wallet\/transfer": "\/orders"/);

const notif = read("lib/notificationsApi.ts");
assert.equal(notif.includes('return "/wallet"'), false);
assert.match(notif, /wallet_recharged[\s\S]*return "\/orders"/);

const checkout = read("app/checkout.tsx");
assert.equal(checkout.includes("cartCheckout"), false);
assert.equal(checkout.includes('paymentMethod: "wallet"'), false);

console.log("walletRemovalNative.test.js OK");
