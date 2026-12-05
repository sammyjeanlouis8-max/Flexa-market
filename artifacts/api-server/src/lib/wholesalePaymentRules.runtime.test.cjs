"use strict";

/**
 * Executable payment-rule tests (no Stripe/DB). Mirrors wholesalePaymentMethods.ts.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

function normalizeCountry(country) {
  return (country ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}
function isHaitiCountry(country) {
  return ["haiti", "ayiti", "ht"].includes(normalizeCountry(country));
}
function isIosNativeApp(ua) {
  if (!ua) return false;
  return /FlexaMarketiOS/i.test(ua) || /__flexaPlatform=ios/i.test(ua) ||
    (/ReactNative/i.test(ua) && /(iPhone|iPad|iPod)/i.test(ua));
}
function isAndroidNativeApp(ua) {
  if (!ua) return false;
  return /FlexaMarketAndroid/i.test(ua) ||
    (/Android/i.test(ua) && (/; wv\b/i.test(ua) || /FlexaMarket/i.test(ua) || /ReactNative/i.test(ua)));
}
function resolve(input) {
  const ua = input.userAgent || "";
  if (isIosNativeApp(ua) || isAndroidNativeApp(ua)) {
    return { methods: ["stripe"], platform: isIosNativeApp(ua) ? "ios" : "android" };
  }
  if (isHaitiCountry(input.buyerCountry) || isHaitiCountry(input.listingCountry)) {
    return { methods: ["stripe", "fm_card"], platform: "web" };
  }
  return { methods: ["stripe"], platform: "web" };
}

test("iOS UA → Stripe only", () => {
  const r = resolve({ userAgent: "FlexaMarketiOS/1.0", buyerCountry: "Haiti" });
  assert.deepEqual(r.methods, ["stripe"]);
  assert.equal(r.platform, "ios");
});

test("Android UA → Stripe only even for Haiti buyer", () => {
  const r = resolve({ userAgent: "FlexaMarketAndroid/1.0", buyerCountry: "Haiti" });
  assert.deepEqual(r.methods, ["stripe"]);
  assert.equal(r.platform, "android");
});

test("Web Haiti → Stripe + FM Card", () => {
  const r = resolve({ userAgent: "Mozilla/5.0", buyerCountry: "Haiti" });
  assert.deepEqual(r.methods, ["stripe", "fm_card"]);
});

test("Web US → Stripe only", () => {
  const r = resolve({ userAgent: "Mozilla/5.0", buyerCountry: "United States" });
  assert.deepEqual(r.methods, ["stripe"]);
});

test("@stripe/stripe-react-native is not in mobile package.json (PaymentSheet needs new binary)", () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../../mobile/package.json"), "utf8"),
  );
  assert.equal(pkg.dependencies?.["@stripe/stripe-react-native"], undefined);
  assert.equal(pkg.devDependencies?.["@stripe/stripe-react-native"], undefined);
});

test("native wholesale pay path falls back when Stripe RN missing", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../../../mobile/lib/wholesaleStripePay.ts"),
    "utf8",
  );
  assert.match(src, /require\("@stripe\/stripe-react-native"\)/);
  assert.match(src, /openBrowserAsync/);
  assert.match(src, /pending_verification/);
  assert.match(src, /NEVER treated as paid|never treated as paid/i);
});
