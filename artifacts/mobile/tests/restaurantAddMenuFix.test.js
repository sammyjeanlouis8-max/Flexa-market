"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("daily menu list has no permanently expanded create form", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.doesNotMatch(menu, /restaurant-menu-create-form/);
  assert.doesNotMatch(menu, /from \"@\/components\/CurrencySelector\"/);
  assert.match(menu, /restaurant-menu-create-cta|restaurant-menu-header-add/);
  assert.match(menu, /menu-create\?rid=/);
  assert.match(menu, /restaurant_myTemplates|restaurant_todaysMenu/);
});

test("dedicated create screen requires name price photo and uses time field", () => {
  const create = read("app/restaurant/owner/menu-create.tsx");
  assert.match(create, /restaurant-menu-create-form|canPublish/);
  assert.match(create, /NativeTimeField/);
  assert.match(create, /NativePhotoField/);
  assert.match(create, /restaurant_publishNeedsNamePricePhoto|canPublish/);
  assert.match(create, /createDishModel/);
  assert.match(create, /addDailyMenuItem/);
});

test("compact rows use 72dp thumbs and three-dot actions", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.match(menu, /width:\s*72/);
  assert.match(menu, /height:\s*72/);
  assert.match(menu, /more-vertical/);
  assert.match(menu, /expo-image/);
});

test("template add uses confirmation modal and blocks duplicates", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.match(menu, /confirmDish|openAddConfirm|confirmAddTemplate/);
  assert.match(menu, /DUPLICATE/);
  assert.match(menu, /deleteDishModel/);
  assert.match(menu, /onMenu|alreadyOnMenu|onMenuByDishId/);
});

test("customer menu hides add for unavailable dishes", () => {
  const page = read("app/restaurant/[id].tsx");
  assert.match(page, /restaurant-menu-unavailable-/);
  assert.match(page, /if \(available\) void openCustomize\(item\)/);
});

test("restaurant locales define compact-menu keys", () => {
  for (const file of ["restaurantEn.ts", "restaurantFr.ts", "restaurantHt.ts", "restaurantEs.ts"]) {
    const src = read(path.join("locales", file));
    assert.match(src, /restaurant_myTemplates:/);
    assert.match(src, /restaurant_publishNeedsNamePricePhoto:/);
    assert.match(src, /restaurant_duplicateOnMenu:/);
    assert.match(src, /common_edit:/);
  }
});

test("mobile restaurantApi exposes patchDailyMenuItem", () => {
  const api = read("lib/restaurantApi.ts");
  assert.match(api, /export async function patchDailyMenuItem/);
  assert.match(api, /daily-menu\/items\/\$\{itemId\}/);
});

test("NativeTimeField is OTA-safe modal wheel", () => {
  const src = read("components/restaurant/NativeTimeField.tsx");
  assert.match(src, /Modal/);
  assert.doesNotMatch(src, /from ['\"]@react-native-community\/datetimepicker['\"]/);
});
