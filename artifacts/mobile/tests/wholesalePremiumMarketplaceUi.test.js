"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("search receives q and category params from homepage", () => {
  const home = read("app/wholesale/index.tsx");
  const search = read("app/wholesale/search.tsx");
  assert.match(home, /pathname: "\/wholesale\/search"/);
  assert.match(home, /params:\s*\{[\s\S]*q:\s*q\.trim\(\)/);
  assert.match(search, /useLocalSearchParams/);
  assert.match(search, /params\.q/);
  assert.match(search, /params\.category/);
});

test("mode tabs are Produits / Fournisseurs / Pays only", () => {
  const home = read("app/wholesale/index.tsx");
  assert.match(home, /key: "products"/);
  assert.match(home, /key: "suppliers"/);
  assert.match(home, /key: "countries"/);
  assert.doesNotMatch(home, /aiMode|AI Mode|Mode IA/);
});

test("theme and UI tokens match Flexa green premium system", () => {
  const theme = read("lib/wholesaleTheme.ts");
  const layout = read("lib/wholesaleHomeLayout.ts");
  assert.match(theme, /WHOLESALE_COLORS/);
  assert.match(theme, /primary: "#005C40"/);
  assert.match(theme, /softBackground: "#F5F7F8"/);
  assert.match(layout, /bottomNavigationHeight: 64/);
  assert.match(layout, /cardRadius: 14/);
  assert.match(layout, /width >= 1200\) return 5/);
});

test("bottom nav destinations preserved", () => {
  const shell = read("components/wholesale/WholesaleShell.tsx");
  assert.match(shell, /href: "\/wholesale"/);
  assert.match(shell, /href: "\/\(tabs\)"/);
  assert.match(shell, /href: "\/wholesale\/inquiries"/);
  assert.match(shell, /href: "\/wholesale\/orders"/);
  assert.match(shell, /href: "\/wholesale\/seller"/);
});
