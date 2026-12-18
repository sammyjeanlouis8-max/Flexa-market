"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("AuthShell uses keyboard-aware scroll so Android CTAs clear the keyboard", () => {
  const src = read("components/auth/AuthShell.tsx");
  assert.match(src, /KeyboardAwareScrollViewCompat/);
  assert.match(src, /auth-shell-scroll/);
  assert.match(src, /bottomOffset=\{48\}/);
  assert.match(src, /keyboardDidShow|keyboardWillShow/);
});

test("WarehouseForm lifts Save above Android keyboard", () => {
  const form = read("components/wholesale/WarehouseForm.tsx");
  assert.match(form, /KeyboardAwareScrollViewCompat/);
  assert.match(form, /ensureFocusedInputVisible/);
  assert.match(form, /wholesale-save-warehouse/);
  assert.match(form, /onFocus=\{\(\) => \{/);
  assert.match(form, /returnKeyType/);

  const screen = read("app/wholesale/seller/warehouse.tsx");
  assert.match(screen, /scroll=\{mode === "list"\}/);
  assert.match(screen, /wholesale_warehouseVerifiedBody/);
});
