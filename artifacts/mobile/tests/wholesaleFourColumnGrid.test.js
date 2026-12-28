"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

test("wholesale depot and catalog grids use two columns on phones", () => {
  const storefront = fs.readFileSync(path.join(root, "components/wholesale/WarehouseStorefront.tsx"), "utf8");
  const home = fs.readFileSync(path.join(root, "app/wholesale/index.tsx"), "utf8");
  const list = fs.readFileSync(path.join(root, "components/wholesale/WholesaleProductList.tsx"), "utf8");
  assert.match(storefront, /wholesaleStoreColumns\(available, products.length, fontScale\)/);
  assert.match(home, /wholesaleHomeColumns/);
  assert.match(home, /getWholesaleCardWidth/);
  assert.match(list, /available >= 900 \? 4 : available >= 600 \? 3 : 2/);
});
