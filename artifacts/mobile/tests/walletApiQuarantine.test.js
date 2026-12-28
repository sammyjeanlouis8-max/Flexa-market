/**
 * CORE-014: native customer wallet API must hard-fail (no live /api/wallet calls).
 */
const assert = require("assert");
const path = require("path");
const fs = require("fs");

const root = path.join(__dirname, "..");
const walletSrc = fs.readFileSync(path.join(root, "lib/walletApi.ts"), "utf8");
const checkoutSrc = fs.readFileSync(path.join(root, "lib/checkoutApi.ts"), "utf8");

assert.match(walletSrc, /NATIVE_WALLET_DISABLED/);
assert.match(walletSrc, /assertNativeWalletBlocked/);
for (const name of [
  "fetchWalletBalance",
  "fetchWalletHistory",
  "fetchWalletReferral",
  "unlockPromo",
  "convertPromo",
  "redeemWalletCard",
]) {
  assert.match(
    walletSrc,
    new RegExp(`export async function ${name}[\\s\\S]*?assertNativeWalletBlocked`),
    `${name} must call assertNativeWalletBlocked`,
  );
}

assert.match(checkoutSrc, /Wallet is not available in the native app/);
assert.doesNotMatch(
  checkoutSrc,
  /export async function fetchWalletBalance[\s\S]*authedFetch\("\/wallet\/balance"/,
);

console.log("walletApiQuarantine.test.js OK");
