"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("menu-create screen publishes with availableFrom/Until and gates submit", () => {
  const create = read("app/restaurant/owner/menu-create.tsx");
  assert.match(create, /availableFrom:\s*availableFrom\.trim\(\)/);
  assert.match(create, /availableUntil:\s*availableUntil\.trim\(\)/);
  assert.match(create, /restaurant-menu-available-from/);
  assert.match(create, /canPublish/);
  assert.match(create, /disabled=\{!canPublish\}/);
  assert.match(create, /restaurant_publishNeedsNamePricePhoto/);
  assert.match(create, /validFormPhotos\.length >= 1/);
  assert.match(create, /formPriceAmount != null/);
  assert.match(create, /createDishModel/);
  assert.match(create, /addDailyMenuItem/);
  assert.match(create, /NativeTimeField/);
  assert.match(create, /DUPLICATE_DAILY_MENU_ITEM/);
});

test("owner menu is compact two-section UI without expanded create form", () => {
  const menu = read("app/restaurant/owner/menu.tsx");
  assert.match(menu, /restaurant_myTemplates/);
  assert.match(menu, /restaurant_todaysMenu/);
  assert.match(menu, /restaurant-menu-create-cta/);
  assert.match(menu, /menu-create\?rid=/);
  assert.match(menu, /SectionList/);
  assert.match(menu, /patchDailyMenuItem/);
  assert.match(menu, /restaurant-menu-edit-/);
  assert.match(menu, /restaurant-menu-remove-/);
  assert.match(menu, /restaurant_duplicateOnMenu/);
  assert.match(menu, /deleteDishModel/);
  assert.doesNotMatch(menu, /testID="restaurant-menu-create-form"/);
  assert.doesNotMatch(menu, /selectedDish/);
  assert.doesNotMatch(menu, /auto-menu-568b8361/);
  assert.doesNotMatch(menu, /CurrencyPriceField/);
  assert.doesNotMatch(menu, /NativePhotoField/);
});

test("NativeTimeField uses modal hour/minute lists without datetimepicker module", () => {
  const field = read("components/restaurant/NativeTimeField.tsx");
  assert.match(field, /Modal/);
  assert.match(field, /HOURS/);
  assert.match(field, /MINUTES/);
  assert.doesNotMatch(field, /from ["']@react-native-community\/datetimepicker["']/);
});

test("customer menu hides add for unavailable dishes", () => {
  const page = read("app/restaurant/[id].tsx");
  assert.match(page, /restaurant-menu-unavailable-/);
  assert.match(page, /: available \? \(\s*<IconButton/);
  assert.match(page, /if \(!item\.orderableNow \|\| item\.soldOut \|\| !isOpen \|\| !published\)/);
  assert.match(page, /restaurant\/dish\/\$\{item\.id\}\?restaurantId=\$\{restaurantId\}/);
  const detail = read("app/restaurant/dish/[id].tsx");
  assert.match(detail, /disabled=\{!available \|\| pending\}/);
});

test("restaurant page owner empty state links to add menu", () => {
  const page = read("app/restaurant/[id].tsx");
  assert.match(page, /restaurant-empty-add-menu/);
  assert.match(page, /restaurant\/owner\/menu\?rid=/);
  assert.match(page, /common_all/);
  assert.match(page, /label === "common_all"/);
});

test("restaurant locales define compact daily-menu copy", () => {
  for (const file of ["restaurantEn.ts", "restaurantFr.ts", "restaurantHt.ts", "restaurantEs.ts"]) {
    const src = read(path.join("locales", file));
    assert.match(src, /common_all:\s*"/);
    assert.match(src, /restaurant_publishNeedsNamePricePhoto:/);
    assert.match(src, /common_edit:/);
    assert.match(src, /restaurant_myTemplates:/);
    assert.match(src, /restaurant_onMenuToday:/);
    assert.match(src, /restaurant_addTemplateConfirm:/);
    assert.match(src, /restaurant_publishSuccess:/);
    assert.match(src, /restaurant_duplicateOnMenu:/);
    assert.match(src, /restaurant_modifyPrice:/);
    assert.match(src, /restaurant_modifyAvailability:/);
    assert.match(src, /restaurant_markUnavailable:/);
    assert.match(src, /restaurant_restoreAvailability:/);
    assert.match(src, /restaurant_removeFromDailyMenu:/);
    assert.match(src, /restaurant_createMenuItem:/);
  }
});

test("mobile restaurantApi exposes patchDailyMenuItem and surfaces error codes", () => {
  const api = read("lib/restaurantApi.ts");
  assert.match(api, /export async function patchDailyMenuItem/);
  assert.match(api, /daily-menu\/items\/\$\{itemId\}/);
  assert.match(api, /err\.code = code/);
  assert.match(api, /body\.message \|\| body\.error/);
});
