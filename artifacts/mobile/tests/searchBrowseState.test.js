"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("searchBrowseState API is exported", () => {
  const src = read("lib/searchBrowseState.ts");
  assert.match(src, /export function saveSearchBrowseState/);
  assert.match(src, /export function peekSearchBrowseState/);
  assert.match(src, /export function clearSearchBrowseState/);
  assert.match(src, /scrollOffset/);
  assert.match(src, /boostedOnly/);
});

test("i18n outOfStock + messageSeller present in ht/fr/es/en extras", () => {
  for (const [file, outOfStock, message] of [
    ["locales/extraEn.ts", "Out of stock", "Message Seller"],
    ["locales/extraHt.ts", "Pa gen nan stock", "Ekri vandè a"],
    ["locales/extraFr.ts", "Rupture de stock", "Écrire au vendeur"],
    ["locales/extraEs.ts", "Sin stock", "Escribir al vendedor"],
  ]) {
    const src = read(file);
    assert.match(src, new RegExp(`outOfStock:\\s*"${outOfStock.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
    assert.match(src, new RegExp(`messageSeller:\\s*"${message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
});
