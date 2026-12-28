"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const CRITICAL_KEYS = [
  "beauty_region",
  "beauty_streetAddress",
  "beauty_email",
  "beauty_professionalName",
  "beauty_useCurrentLocation",
  "beauty_latitude",
  "beauty_longitude",
  "beauty_gallery",
  "beauty_geoDenied",
  "beauty_stepBusiness",
  "beauty_stepLocation",
  "beauty_stepMedia",
  "beauty_stepReview",
  "beauty_continue",
  "beauty_deliveryMode",
  "beauty_deliveryAtBusiness",
  "beauty_deliveryAtCustomer",
  "beauty_deliveryBoth",
  "beauty_typeSalon",
  "beauty_typeBarbershop",
  "beauty_typeIndependent",
  "beauty_logoRequired",
  "beauty_coverRequired",
  "beauty_categoryLocked",
  "beauty_categoryLockedHint",
  "beauty_mobileCategoryLockedHint",
];

const LOCALE_FILES = [
  "locales/extraEn.ts",
  "locales/extraFr.ts",
  "locales/extraHt.ts",
  "locales/extraEs.ts",
];

test("critical Beauty onboarding keys exist in En/Fr/Ht/Es with real copy", () => {
  for (const file of LOCALE_FILES) {
    const src = read(file);
    for (const key of CRITICAL_KEYS) {
      assert.match(src, new RegExp(`${key}:\\s*"[^"]+"`), `${file} missing ${key}`);
      assert.doesNotMatch(
        src,
        new RegExp(`${key}:\\s*"${key}"`),
        `${file} leaves raw key for ${key}`,
      );
    }
  }
});

test("nativeScreens packs include critical Beauty onboarding keys", () => {
  const src = read("i18n/nativeScreens.ts");
  for (const key of CRITICAL_KEYS) {
    const matches = src.match(new RegExp(`${key}:\\s*"[^"]+"`, "g")) || [];
    assert.ok(matches.length >= 4, `nativeScreens missing ${key} in all langs (found ${matches.length})`);
    assert.doesNotMatch(src, new RegExp(`${key}:\\s*"${key}"`), `nativeScreens raw key ${key}`);
  }
});

test("native onboarding is a 4-step wizard without lat/lng inputs or mobile business types", () => {
  const src = read("app/beauty/onboarding.tsx");
  assert.match(src, /TOTAL_STEPS = 4/);
  assert.match(src, /hideTabs/);
  assert.match(src, /deliveryMode/);
  assert.match(src, /BUSINESS_TYPES/);
  assert.match(src, /beauty_typeSalon/);
  assert.match(src, /at_customer/);
  assert.doesNotMatch(src, /id: "mobile_beauty"/);
  assert.doesNotMatch(src, /id: "mobile_barber"/);
  assert.doesNotMatch(src, /id: "independent_barber"/);
  // No customer-facing coordinate TextInputs
  assert.doesNotMatch(src, /placeholder="e\.g\. 40\.712800"/);
  assert.doesNotMatch(src, /placeholder="e\.g\. -74\.006000"/);
  assert.doesNotMatch(src, /onChangeText=\{\(latitude\)/);
  assert.doesNotMatch(src, /onChangeText=\{\(longitude\)/);
  assert.match(src, /reverseGeocodeAsync|getCurrentPositionAsync/);
  assert.match(src, /requestForegroundPermissionsAsync/);
});

test("category deep-link locks category (no multi-select) and maps business type", () => {
  const src = read("app/beauty/onboarding.tsx");
  const catalog = read("lib/beautyCategoriesCatalog.ts");
  assert.match(src, /applyCategorySeed/);
  assert.match(src, /isBeautyOnboardingCategoryLock/);
  assert.match(src, /beauty-onboarding-category-locked/);
  assert.match(src, /beauty_categoryLockedHint/);
  assert.match(src, /if \(categoryLocked\) return/);
  assert.match(catalog, /beautyDefaultBusinessTypeForCategory/);
  assert.match(catalog, /beautyBusinessTypesForLockedCategory/);
  assert.match(catalog, /slug === "barbershop".*return \["barbershop"\]|return \["barbershop"\]/);
});

test("BeautyShell supports hideTabs for onboarding", () => {
  const shell = read("components/beauty/BeautyShell.tsx");
  assert.match(shell, /hideTabs/);
  assert.match(shell, /!hideTabs \?/);
});

test("onboarding uses tx() for previously missing keys (no raw-key-only t())", () => {
  const src = read("app/beauty/onboarding.tsx");
  for (const key of [
    "beauty_region",
    "beauty_streetAddress",
    "beauty_email",
    "beauty_professionalName",
    "beauty_useCurrentLocation",
    "beauty_gallery",
  ]) {
    assert.match(src, new RegExp(`tx\\("${key}"`), `onboarding should use tx("${key}")`);
  }
});
