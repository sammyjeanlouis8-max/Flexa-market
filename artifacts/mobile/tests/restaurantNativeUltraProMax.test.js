"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native restaurant home is Ultra Pro Max: hero, list card, cuisine rail, featured grid", () => {
  const hub = read("app/restaurant/index.tsx");
  const hero = read("components/restaurant/RestaurantHeroBanner.tsx");
  assert.match(hub, /RestaurantHeroBanner/);
  assert.match(hub, /restaurant-onboarding-card/);
  assert.match(hub, /RESTAURANT_HOME_CUISINES/);
  assert.match(hub, /RestaurantFeaturedCard/);
  assert.match(hub, /restaurant-featured-grid/);
  assert.match(hero, /restaurant_exploreRestaurants|Explore Restaurants/);
  assert.doesNotMatch(hub, /CATEGORY_CHIPS/);
});

test("restaurant shell has brand header, Market exit, yellow Add CTA, bottom tabs", () => {
  const shell = read("components/restaurant/RestaurantShell.tsx");
  assert.match(shell, /restaurant-native-shell/);
  assert.match(shell, /restaurant-exit-to-market/);
  assert.match(shell, /restaurant-add-cta/);
  assert.match(shell, /restaurant-bottom-nav/);
  assert.match(shell, /FFCC00|T\.yellow/);
});

test("home catalog cuisines match desktop slugs", () => {
  const cat = read("lib/restaurantHomeCatalog.ts");
  for (const slug of ["haitian", "pizza", "burgers", "chicken", "seafood", "sandwiches", "desserts", "beverages"]) {
    assert.match(cat, new RegExp(`slug: "${slug}"`));
  }
  assert.match(cat, /photo-1555939594-58d7cb561ad1/);
});

test("restaurant Ultra Pro Max i18n keys exist in en/ht/fr/es", () => {
  for (const rel of [
    "locales/restaurantEn.ts",
    "locales/restaurantHt.ts",
    "locales/restaurantFr.ts",
    "locales/restaurantEs.ts",
  ]) {
    const src = read(rel);
    for (const key of [
      "restaurant_brand",
      "restaurant_exploreRestaurants",
      "restaurant_listCardTitle",
      "restaurant_featured",
      "restaurant_cuisineHaitian",
    ]) {
      assert.match(src, new RegExp(`${key}:`));
    }
  }
  const lang = read("context/LanguageContext.tsx");
  assert.match(lang, /RESTAURANT_EN/);
  assert.match(lang, /RESTAURANT_HT/);
  assert.match(lang, /Object\.assign\(T\.en, RESTAURANT_EN\)/);
});

test("discover accepts cuisine + openNow query and API sends cuisine", () => {
  const discover = read("app/restaurant/discover.tsx");
  assert.match(discover, /useLocalSearchParams/);
  assert.match(discover, /cuisine/);
  const api = read("lib/restaurantApi.ts");
  assert.match(api, /if \(params\.cuisine\) qs\.set\("cuisine"/);
});
