"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const keys = ["wholesale_myStore", "wholesale_previewQuote", "wholesale_ownerPdpHint"];

for (const file of ["wholesaleEn.ts", "wholesaleFr.ts", "wholesaleHt.ts", "wholesaleEs.ts"]) {
  test(`${file} defines owner PDP i18n keys`, () => {
    const src = fs.readFileSync(path.join(root, "locales", file), "utf8");
    for (const key of keys) {
      assert.match(src, new RegExp(`${key}:\\s*"`));
    }
  });
}

test("PDP never shows raw wholesale keys when t() returns the key", () => {
  const pdp = fs.readFileSync(path.join(root, "app/wholesale/products/[id].tsx"), "utf8");
  assert.match(pdp, /const tx = /);
  assert.match(pdp, /tx\("wholesale_myStore"/);
  assert.match(pdp, /tx\("wholesale_estimatedQuote"/);
  assert.match(pdp, /tx\("wholesale_buyerInfoNote"/);
  assert.match(pdp, /tx\("wholesale_editProduct"/);
});
