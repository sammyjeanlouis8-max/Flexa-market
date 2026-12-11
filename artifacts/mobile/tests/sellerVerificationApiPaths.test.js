"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("sellerVerificationApi does not double-prefix /api (getApiBase already includes it)", () => {
  const src = read("lib/sellerVerificationApi.ts");
  assert.match(src, /\$\{getApiBase\(\)\}\/seller-verification\/status/);
  assert.match(src, /\$\{getApiBase\(\)\}\/seller-verification\/business-docs/);
  assert.match(src, /\$\{getApiBase\(\)\}\/seller-verification\/submit/);
  assert.equal(
    /\$\{getApiBase\(\)\}\/api\/seller-verification/.test(src),
    false,
    "must not call /api/api/seller-verification/*",
  );
});

test("missing field labels are human-readable for services", () => {
  const src = read("components/seller/SellerNativeVerification.tsx");
  assert.match(src, /export function missingFieldLabel/);
  assert.match(src, /missingFieldLabel\(k, module\)/);
  assert.match(src, /Verified phone \(confirm in account settings\)/);
});
