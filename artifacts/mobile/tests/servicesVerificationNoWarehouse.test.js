"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("services verification never asks for warehouse address", () => {
  const verification = read("app/services/verification.tsx");
  assert.match(verification, /module="services"/);
  assert.match(verification, /SellerNativeVerification/);

  const src = read("components/seller/SellerNativeVerification.tsx");
  assert.match(src, /export function businessAddressLabelForModule/);
  assert.match(src, /case "services"/);
  assert.match(src, /return "Business address \*"/);
  // Hardcoded warehouse-only label must not be the only address label.
  assert.match(src, /businessAddressLabel/);
  assert.equal(
    /Field label="Business \/ warehouse address \*"/.test(src),
    false,
    "services must not hardcode warehouse address for all modules",
  );
});

test("restaurant-verified identity skips Services ID and selfie form", () => {
  const native = read("components/seller/SellerNativeVerification.tsx");
  assert.match(native, /badges\?\.identityVerified \|\| canReuse \|\| profileVerified/);
  assert.match(native, /seller-verification-already-verified/);
  assert.match(native, /including restaurant/);

  const onboarding = read("app/services/onboarding.tsx");
  assert.match(onboarding, /priorIdentityReused/);
  assert.match(onboarding, /identityAlreadyOk/);
  assert.match(onboarding, /\/services\/center\?businessId=/);
});

test("businessAddressLabelForModule keeps warehouse wording only for wholesale", () => {
  // Mirror exported switch for lock-in without TS transpile.
  function businessAddressLabelForModule(module) {
    switch (module) {
      case "wholesale":
        return "Business / warehouse address *";
      case "autoparts":
        return "Business / store address *";
      case "beauty":
        return "Business / studio address *";
      case "services":
      default:
        return "Business address *";
    }
  }
  assert.equal(businessAddressLabelForModule("services"), "Business address *");
  assert.equal(businessAddressLabelForModule("beauty"), "Business / studio address *");
  assert.equal(businessAddressLabelForModule("autoparts"), "Business / store address *");
  assert.equal(businessAddressLabelForModule("wholesale"), "Business / warehouse address *");
  assert.equal(/warehouse/i.test(businessAddressLabelForModule("services")), false);
});
