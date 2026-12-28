"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("wholesale bottom tabs have Local + Orders i18n in all locales", () => {
  const shell = read("components/wholesale/WholesaleShell.tsx");
  assert.match(shell, /wholesale_tabLocal/);
  assert.match(shell, /wholesale_tabOrders/);

  for (const rel of [
    "locales/wholesaleEn.ts",
    "locales/wholesaleHt.ts",
    "locales/wholesaleFr.ts",
    "locales/wholesaleEs.ts",
  ]) {
    const src = read(rel);
    assert.match(src, /wholesale_tabLocal:/);
    assert.match(src, /wholesale_tabOrders:/);
    assert.match(src, /wholesale_tabHome:/);
    assert.match(src, /wholesale_tabChat:/);
    assert.match(src, /wholesale_tabAccount:/);
  }
});
