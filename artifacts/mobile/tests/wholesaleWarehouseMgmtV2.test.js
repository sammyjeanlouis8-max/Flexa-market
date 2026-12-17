"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("ships WarehouseForm + WarehouseStorefront + image picker helpers", () => {
  assert.ok(fs.existsSync(path.join(root, "components/wholesale/WarehouseForm.tsx")));
  assert.ok(fs.existsSync(path.join(root, "components/wholesale/WarehouseStorefront.tsx")));
  assert.ok(fs.existsSync(path.join(root, "lib/warehouseImagePicker.ts")));
  assert.ok(fs.existsSync(path.join(root, "lib/wholesaleWarehouseValidation.ts")));
  assert.ok(fs.existsSync(path.join(root, "app/wholesale/warehouses/[id].tsx")));
});

test("seller warehouse screen supports create/edit params and orange branding", () => {
  const src = read("app/wholesale/seller/warehouse.tsx");
  assert.match(src, /useLocalSearchParams/);
  assert.match(src, /editId/);
  assert.match(src, /#FF7900/);
  assert.match(src, /WarehouseForm/);
  assert.match(src, /uploadWarehouseMedia/);
  assert.doesNotMatch(src, /#1677FF/);
});

test("Mes dépôts list cards render cover photo and logo", () => {
  const src = read("app/wholesale/seller/warehouse.tsx");
  assert.match(src, /w\.coverImageUrl/);
  assert.match(src, /w\.logoUrl/);
  assert.match(src, /wholesale-warehouse-cover-/);
  assert.match(src, /wholesale-warehouse-logo-/);
  assert.match(src, /from "expo-image"/);
});

test("validation source rejects missing address/email/invalid phone", () => {
  const src = read("lib/wholesaleWarehouseValidation.ts");
  assert.match(src, /INVALID_ADDRESS/);
  assert.match(src, /INVALID_EMAIL/);
  assert.match(src, /INVALID_PHONE/);
  assert.match(src, /\^\\\+\[1-9\]\\d\{7,14\}\$/);
});

test("i18n covers HT warehouse V2 keys", () => {
  const ht = read("locales/wholesaleHt.ts");
  for (const key of [
    "wholesale_addWarehouse",
    "wholesale_editWarehouse",
    "wholesale_myWarehouses",
    "wholesale_addLogo",
    "wholesale_addCover",
    "wholesale_underReview",
    "wholesale_address",
    "wholesale_email",
    "wholesale_phone",
    "wholesale_minimumOrder",
    "wholesale_saveFailed",
    "wholesale_uploadFailed",
  ]) {
    assert.ok(ht.includes(key), `missing ${key}`);
  }
  assert.match(ht, /Ajoute yon depo/);
  assert.match(ht, /Modifye depo/);
  assert.match(ht, /An verifikasyon/);
});

test("storefront uses virtualized FlatList and chat-only message CTA", () => {
  const src = read("components/wholesale/WarehouseStorefront.tsx");
  assert.match(src, /FlatList/);
  assert.match(src, /onMessage/);
  assert.doesNotMatch(src, /checkout/i);
});
