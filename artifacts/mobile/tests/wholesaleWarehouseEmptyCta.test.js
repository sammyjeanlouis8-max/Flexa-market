"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const src = fs.readFileSync(
  path.join(__dirname, "../app/wholesale/seller/warehouse.tsx"),
  "utf8",
);

test("warehouse empty state has Add warehouse CTA and Haiti-aware note", () => {
  assert.match(src, /wholesale-warehouses-empty-add/);
  assert.match(src, /wholesale_addWarehouse|Add warehouse/);
  assert.match(src, /openCreate/);
  assert.match(src, /haiti\/i\.test\(homeCountry\)/);
  assert.match(src, /wholesale_sellCountryHint/);
});
