"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("seller verification uses one photo picker for ID and commercial docs", () => {
  const src = read("components/seller/SellerNativeVerification.tsx");
  assert.match(src, /seller-verification-biz-photo/);
  assert.match(src, /seller-verification-id-photo/);
  assert.match(src, /Add photo/);
  // Commercial docs: single Add photo entry (no paired Choose/Take buttons).
  const bizBlock = src.slice(src.indexOf("Commercial documents"));
  assert.match(bizBlock, /testID="seller-verification-biz-photo"/);
  assert.equal(
    (bizBlock.match(/Choose Photo/g) || []).length,
    0,
    "commercial docs must not show separate Choose Photo",
  );
  assert.equal(
    (bizBlock.match(/Take Photo/g) || []).length,
    0,
    "commercial docs must not show separate Take Photo",
  );
  // Selfie stays camera-only.
  assert.match(src, /cameraOnly:\s*true,\s*title:\s*tr\("Live selfie"\)/);
});
