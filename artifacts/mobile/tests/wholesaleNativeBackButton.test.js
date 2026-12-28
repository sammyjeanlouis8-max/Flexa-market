"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("WholesaleShell shows Back on nested routes with router.back fallback", () => {
  const shell = read("components/wholesale/WholesaleShell.tsx");
  assert.match(shell, /isWholesaleTabRoot/);
  assert.match(shell, /wholesaleBackFallback/);
  assert.match(shell, /testID="wholesale-back"/);
  assert.match(shell, /canGoBack/);
  assert.match(shell, /onBackPress/);
  assert.match(shell, /backHref/);
  assert.match(shell, /\/wholesale\/seller\//);
  // Explicit / fallback destinations replace — no push loops onto tab roots.
  assert.match(shell, /router\.replace\(backHref/);
  assert.match(shell, /router\.replace\(wholesaleBackFallback/);
});

test("seller warehouse / new / edit / settings pin Back to Seller Center", () => {
  const warehouse = read("app/wholesale/seller/warehouse.tsx");
  const neu = read("app/wholesale/seller/new.tsx");
  const edit = read("app/wholesale/seller/products/[id]/edit.tsx");
  const settings = read("app/wholesale/seller/settings.tsx");
  for (const src of [warehouse, neu, edit, settings]) {
    assert.match(src, /backHref="\/wholesale\/seller"/);
    assert.match(src, /showHeaderSell=\{false\}/);
  }
  assert.match(warehouse, /onBackPress/);
  assert.match(warehouse, /closeForm/);
  // First Back only closes the form — draft fields must stay for re-open.
  const onBackBlock = warehouse.match(/onBackPress=\{\(\) => \{[\s\S]*?\}\}/)?.[0] ?? "";
  assert.ok(onBackBlock.includes("closeForm()"));
  assert.equal(/emptyForm\(/.test(onBackBlock), false);
  // closeForm must not wipe the draft seed used when re-opening create.
  const closeFormBlock = warehouse.match(/const closeForm = \(\) => \{[\s\S]*?\};/)?.[0] ?? "";
  assert.ok(closeFormBlock.includes('setMode("list")'));
  assert.equal(/emptyForm\(/.test(closeFormBlock), false);
});
