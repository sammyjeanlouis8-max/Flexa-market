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

test("daily menu publish requires name price and photo before enabling", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.match(menu, /canPublishNew/);
  assert.match(menu, /disabled=\{!canPublishNew \|\| creating\}/);
  assert.match(menu, /restaurant_publishNeedsNamePricePhoto/);
  assert.match(menu, /validFormPhotos\.length >= 1/);
  assert.match(menu, /formPriceAmount != null/);
});

test("daily menu has single add path and edit/remove on today's items", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.match(menu, /dishesNotOnMenu/);
  assert.match(menu, /restaurant-menu-edit-/);
  assert.match(menu, /restaurant-menu-remove-/);
  assert.match(menu, /patchDailyMenuItem/);
  assert.doesNotMatch(menu, /selectedDish/);
  assert.doesNotMatch(menu, /auto-menu-568b8361/);
});

test("customer menu hides add for unavailable dishes", () => {
  const page = read("app/restaurant/[id].tsx");
  assert.match(page, /restaurant-menu-unavailable-/);
  assert.match(page, /if \(available\) void openCustomize\(item\)/);
});

test("restaurant page owner empty state links to add menu", () => {
  const page = read("app/restaurant/[id].tsx");
  assert.match(page, /restaurant-empty-add-menu/);
  assert.match(page, /restaurant\/owner\/menu\?rid=/);
  assert.match(page, /common_all/);
  assert.match(page, /label === "common_all"/);
});

test("restaurant locales define common_all and publish gate copy", () => {
  for (const file of ["restaurantEn.ts", "restaurantFr.ts", "restaurantHt.ts", "restaurantEs.ts"]) {
    const src = read(path.join("locales", file));
    assert.match(src, /common_all:\s*"/);
    assert.match(src, /restaurant_publishNeedsNamePricePhoto:/);
    assert.match(src, /common_edit:/);
  }
});

test("mobile restaurantApi exposes patchDailyMenuItem", () => {
  const api = read("lib/restaurantApi.ts");
  assert.match(api, /export async function patchDailyMenuItem/);
  assert.match(api, /daily-menu\/items\/\$\{itemId\}/);
});
