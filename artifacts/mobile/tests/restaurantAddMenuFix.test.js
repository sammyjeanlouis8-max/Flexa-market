"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native daily menu add sends availableFrom/availableUntil", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.match(menu, /availableFrom:\s*from/);
  assert.match(menu, /availableUntil:\s*until/);
  assert.match(menu, /restaurant-menu-available-from/);
});

test("restaurant page owner empty state links to add menu", () => {
  const page = read("app/restaurant/[id].tsx");
  assert.match(page, /restaurant-empty-add-menu/);
  assert.match(page, /restaurant\/owner\/menu\?rid=/);
  assert.match(page, /common_all/);
  assert.match(page, /label === "common_all"/);
});

test("restaurant locales define common_all", () => {
  for (const file of ["restaurantEn.ts", "restaurantFr.ts", "restaurantHt.ts", "restaurantEs.ts"]) {
    const src = read(path.join("locales", file));
    assert.match(src, /common_all:\s*"/);
  }
});
