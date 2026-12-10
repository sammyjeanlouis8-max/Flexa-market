"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("react-native-purchases is >= 9 (Play Billing Library 8+)", () => {
  const pkg = JSON.parse(read("package.json"));
  const raw = String(pkg.dependencies["react-native-purchases"] || "");
  const m = raw.match(/(\d+)\.(\d+)\.(\d+)/);
  assert.ok(m, `expected semver in react-native-purchases, got ${raw}`);
  const major = Number(m[1]);
  assert.ok(
    major >= 9,
    `Play Console requires Billing 8+ which needs react-native-purchases >= 9 (got ${raw})`,
  );
});

test("Android package and versionCode stay store-ready", () => {
  const app = JSON.parse(read("app.json"));
  assert.equal(app.expo.android.package, "com.flexamarket.app");
  assert.ok(Number(app.expo.android.versionCode) >= 82);
  assert.equal(app.expo.version || app.expo.ios?.buildNumber || "1.0.1", app.expo.version);
});

test("RevenueCat bridge API surface unchanged for seller plans", () => {
  const src = read("lib/revenueCat.ts");
  assert.match(src, /purchasePackage/);
  assert.match(src, /restorePurchases/);
  assert.match(src, /getOfferings/);
  assert.match(src, /NATIVE_PLAN_STORE_PRODUCTS/);
  assert.doesNotMatch(src, /stripe\.com\/checkout/i);
});
