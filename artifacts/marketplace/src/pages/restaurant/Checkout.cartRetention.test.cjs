"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const checkoutPath = path.join(__dirname, "Checkout.tsx");
const source = fs.readFileSync(checkoutPath, "utf8");

function fail(msg) {
  console.error("FAIL:", msg);
  process.exitCode = 1;
}

function ok(msg) {
  console.log("ok -", msg);
}

// Locate setClientSecret assignment after order create / payment secret.
const setSecretIdx = source.indexOf("setClientSecret(result.payment.clientSecret)");
if (setSecretIdx < 0) {
  fail("expected setClientSecret(result.payment.clientSecret) in Checkout.tsx");
} else {
  ok("found setClientSecret(result.payment.clientSecret)");
  // Inspect a window around the call: cart must NOT be cleared here.
  const windowStart = Math.max(0, setSecretIdx - 120);
  const windowEnd = Math.min(source.length, setSecretIdx + 420);
  const nearSecret = source.slice(windowStart, windowEnd);
  if (/\bclearRestaurantCart\s*\(/.test(nearSecret)) {
    fail("clearRestaurantCart must not appear near setClientSecret(result.payment.clientSecret)");
  } else {
    ok("cart not cleared near setClientSecret");
  }
  if (/\bsetCart\s*\(\s*null\s*\)/.test(nearSecret)) {
    fail("setCart(null) must not appear near setClientSecret(result.payment.clientSecret)");
  } else {
    ok("setCart(null) not near setClientSecret");
  }
}

// Cart clear belongs inside onPaid handler only for the Stripe path.
const onPaidIdx = source.indexOf("onPaid={() => {");
if (onPaidIdx < 0) {
  fail("expected onPaid={() => { in Checkout.tsx");
} else {
  ok("found onPaid handler");
  const onPaidSlice = source.slice(onPaidIdx, onPaidIdx + 500);
  if (!/\bclearRestaurantCart\s*\(/.test(onPaidSlice)) {
    fail("clearRestaurantCart must be called inside onPaid");
  } else {
    ok("clearRestaurantCart called inside onPaid");
  }
}

if (process.exitCode) {
  process.exit(process.exitCode);
}
console.log("All cart retention assertions passed.");
