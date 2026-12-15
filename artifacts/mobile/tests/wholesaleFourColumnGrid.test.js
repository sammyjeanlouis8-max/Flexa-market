"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

test("wholesale depot and catalog grids use three columns on phones", () => {
  const storefront = fs.readFileSync(path.join(root, "components/wholesale/WarehouseStorefront.tsx"), "utf8");
  const home = fs.readFileSync(path.join(root, "app/wholesale/index.tsx"), "utf8");
  const list = fs.readFileSync(path.join(root, "components/wholesale/WholesaleProductList.tsx"), "utf8");
  assert.match(storefront, /width >= 900 \? 4 : 3/);
  assert.match(home, /wholesaleHomeColumns/);
  assert.match(home, /getWholesaleCardWidth/);
  assert.match(list, /available >= 900 \? 4 : available >= 320 && fontScale <= 1.3 \? 3 : 2/);
});
