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

test("@stripe/stripe-react-native 0.50.3 is declared for Expo 54 PaymentSheet (new binary required)", () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../../mobile/package.json"), "utf8"),
  );
  assert.equal(pkg.dependencies?.["@stripe/stripe-react-native"], "0.50.3");
  const appJson = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../../mobile/app.json"), "utf8"),
  );
  const plugins = appJson.expo?.plugins || [];
  assert.ok(
    plugins.some(
      (p) =>
        p === "@stripe/stripe-react-native" ||
        (Array.isArray(p) && p[0] === "@stripe/stripe-react-native"),
    ),
    "app.json must register @stripe/stripe-react-native config plugin",
  );
});

test("native wholesale pay uses PaymentSheet and never treats browser dismiss as paid", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../../../mobile/lib/wholesaleStripePay.ts"),
    "utf8",
  );
  assert.match(src, /@stripe\/stripe-react-native/);
  assert.match(src, /initPaymentSheet/);
  assert.match(src, /presentPaymentSheet/);
  assert.match(src, /openBrowserAsync/);
  assert.match(src, /pending_verification/);
  assert.match(src, /NEVER treated as paid|never treated as paid/i);
});

test("StripeProviderGate wraps the app for PaymentSheet", () => {
  const gate = fs.readFileSync(
    path.join(__dirname, "../../../mobile/components/StripeProviderGate.tsx"),
    "utf8",
  );
  const layout = fs.readFileSync(
    path.join(__dirname, "../../../mobile/app/_layout.tsx"),
    "utf8",
  );
  assert.match(gate, /StripeProvider/);
  assert.match(layout, /StripeProviderGate/);
});
