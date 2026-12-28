"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("restaurant identity reuses cross-module eligibility from KYC status", () => {
  const src = read("app/restaurant/owner/identity.tsx");
  assert.match(src, /identityEligible|canReuseAcrossModules/);
  assert.match(src, /Reuse verified Flexa identity/);
});

test("seller verification accepts priorIdentity canReuse", () => {
  const src = read("components/seller/SellerNativeVerification.tsx");
  assert.match(src, /priorIdentity/);
  assert.match(src, /Reuse verified Flexa identity/);
});

test("beauty settings can reuse prior verified identity", () => {
  const settings = read("app/beauty/center-settings.tsx");
  const api = read("lib/beautyApi.ts");
  assert.match(settings, /reuseBeautyPriorIdentity/);
  assert.match(settings, /canReuseIdentity/);
  assert.match(api, /reuseBeautyPriorIdentity/);
  assert.match(api, /reuseMarketKyc:\s*true/);
});
