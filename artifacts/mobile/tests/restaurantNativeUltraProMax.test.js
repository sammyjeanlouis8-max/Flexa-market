"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native restaurant home: search-first, no onboarding creation promo, responsive cards", () => {
  const hub = read("app/restaurant/index.tsx");
  assert.doesNotMatch(hub, /restaurant-onboarding-card/);
  assert.doesNotMatch(hub, /restaurant-start-listing/);
  assert.doesNotMatch(hub, /RestaurantHeroBanner/);
  assert.match(hub, /browseCategories/);
  assert.match(hub, /fetchRestaurantBrowseCategories/);
  assert.match(hub, /RestaurantFeaturedCard/);
  // Premium Accueil: nearby + daily menu rails (no duplicate featured/open grids)
  assert.match(hub, /restaurant-nearby-rail/);
  assert.match(hub, /restaurant-daily-menu-rail/);
  assert.doesNotMatch(hub, /restaurant-featured-grid/);
  assert.doesNotMatch(hub, /restaurant-open-rail/);
  assert.match(hub, /fetchRestaurantHomeFeed/);
  assert.match(hub, /restaurantCanonicalId|dishCanonicalId/);
  assert.match(hub, /useWindowDimensions/);
  assert.match(hub, /debouncedQuery/);
  assert.match(hub, /setTimeout/);
  assert.match(hub, /requestVersion/);
  assert.match(hub, /AbortController/);
  assert.match(hub, /fetchRestaurantLaunch/);
  assert.match(hub, /showHeaderAdd=\{false\}/);
  assert.match(hub, /restaurant-home-owner-link|restaurant\/owner/);
  assert.doesNotMatch(hub, /CATEGORY_CHIPS/);
});

test("restaurant shell: brand header, Market exit, profile tab, cart badge, no default add CTA", () => {
  const shell = read("components/restaurant/RestaurantShell.tsx");
  assert.match(shell, /restaurant-native-shell/);
  assert.match(shell, /restaurant-exit-to-market/);
  assert.match(shell, /restaurant-bottom-nav/);
  assert.match(shell, /key: "profile"|restaurant-tab-\$\{tab\.key\}/);
  assert.match(shell, /restaurant-cart-badge/);
  assert.match(shell, /showHeaderAdd = false/);
  assert.match(shell, /RESTAURANT_COLORS\.primary/);
  // Add CTA only when explicitly enabled
  assert.match(shell, /restaurant-add-cta/);
  assert.match(shell, /showHeaderAdd \?/);
});

test("restaurant creation remains on owner profile", () => {
  const owner = read("app/restaurant/owner.tsx");
  assert.match(owner, /restaurant-owner-add-restaurant/);
  assert.match(owner, /\/restaurant\/add/);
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
      "restaurant_tabProfile",
      "restaurant_paymentCanceled",
      "restaurant_deliveryFeeUnknown",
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

test("featured card shows real rating/fee/prep when present and favorite heart", () => {
  const card = read("components/restaurant/RestaurantFeaturedCard.tsx");
  assert.match(card, /avgRating/);
  assert.match(card, /estimatedPrepMinutes/);
  assert.match(card, /deliveryFee/);
  assert.match(card, /restaurant-favorite-/);
  assert.match(card, /compact/);
});

test("home restaurant card has a fixed height and its image does not use height 100%", () => {
  const card = read("components/restaurant/RestaurantFeaturedCard.tsx");
  const homeStyles = card.slice(card.indexOf("homeCard:"));
  assert.match(homeStyles, /homeCard:\s*\{[\s\S]*?height:\s*140/);
  assert.match(card, /useWindowDimensions\(\)/);
  assert.match(card, /fontScale/);
  assert.match(card, /homeCoverImage:\s*\{\s*\.\.\.StyleSheet\.absoluteFillObject\s*\}/);
  const homeStart = card.indexOf("if (home)");
  const homeEnd = card.indexOf("style={[styles.card", homeStart);
  const homeVariant = card.slice(homeStart, homeEnd);
  assert.match(homeVariant, /styles\.homeCoverImage/);
  assert.match(homeVariant, /contentFit="cover"/);
  assert.match(homeVariant, /numberOfLines=\{1\}/);
  assert.doesNotMatch(homeVariant, /style=\{styles\.cover\}/);
  assert.doesNotMatch(homeVariant, /styles\.cover,/);
  assert.doesNotMatch(homeVariant, /height:\s*["']100%["']/);
  assert.match(card, /cover:\s*\{\s*width:\s*"100%",\s*height:\s*"100%"\s*\}/);
});
