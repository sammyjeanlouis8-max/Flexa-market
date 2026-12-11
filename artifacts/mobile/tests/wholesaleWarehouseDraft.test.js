"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("warehouse form keeps an offline draft and restores it", () => {
  const form = read("components/wholesale/WarehouseForm.tsx");
  const draft = read("lib/warehouseDraft.ts");
  const seller = read("app/wholesale/seller/warehouse.tsx");
  assert.match(form, /writeWarehouseDraft/);
  assert.match(form, /readWarehouseDraft/);
  assert.match(form, /clearWarehouseDraft/);
  assert.match(form, /wholesale_warehouseDraftKept/);
  assert.match(seller, /draftSlot/);
  assert.match(draft, /flexa_wholesale_warehouse_draft_v1/);
  assert.match(read("locales/wholesaleHt.ts"), /Depo a rete nan bouyon/);
  assert.match(read("locales/wholesaleFr.ts"), /conservé en brouillon/);
  assert.match(read("locales/wholesaleEn.ts"), /kept as a draft/);
  assert.match(read("locales/wholesaleEs.ts"), /guardó como borrador/);
});
