"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("restaurant 100%: map entry points on home + discover", () => {
  const home = read("app/restaurant/index.tsx");
  const discover = read("app/restaurant/discover.tsx");
  assert.match(home, /restaurant-home-search/);
  assert.match(discover, /restaurant-discover-map/);
  assert.match(discover, /\/restaurant\/map/);
  assert.match(discover, /restaurant_viewMap/);
});

test("restaurant 100%: bakery + catering category redirects", () => {
  assert.match(read("app/restaurant/bakeries.tsx"), /category\/bakery/);
  assert.match(read("app/restaurant/catering.tsx"), /category\/catering/);
  const cat = read("app/restaurant/category/[type].tsx");
  assert.match(cat, /bakery:/);
  assert.match(cat, /catering:/);
  assert.match(cat, /restaurant_nearYouBakeries/);
  assert.match(cat, /restaurant_nearYouCatering/);
});

test("restaurant 100%: my-orders shows PIN, ETA, progress tracker", () => {
  const src = read("app/restaurant/my-orders.tsx");
  assert.match(src, /restaurantOrderProgressSteps/);
  assert.match(src, /confirmationPin/);
  assert.match(src, /restaurant-order-pin-/);
  assert.match(src, /restaurant-order-progress-/);
  assert.match(src, /estimatedDeliveryMinutes/);
});

test("restaurant 100%: PDP wires dish comments + reports + messaging", () => {
  const src = read("app/restaurant/[id].tsx");
  assert.match(src, /fetchDishComments/);
  assert.match(src, /reportRestaurant/);
  assert.match(src, /restaurant_dishComments/);
  assert.match(src, /\/restaurants\/\$\{.*\}\/conversations|conversations/);
});

test("restaurant 100%: locale keys present in en/ht/fr/es", () => {
  for (const rel of [
    "locales/restaurantEn.ts",
    "locales/restaurantHt.ts",
    "locales/restaurantFr.ts",
    "locales/restaurantEs.ts",
  ]) {
    const src = read(rel);
    for (const key of [
      "restaurant_viewMap",
      "restaurant_catBakery",
      "restaurant_catCatering",
      "restaurant_dishComments",
      "restaurant_deliveryPin",
      "restaurant_reportHygiene",
    ]) {
      assert.match(src, new RegExp(`${key}:`));
    }
  }
});

test("restaurantOrderProgressSteps helper is defined with pipeline statuses", () => {
  const api = read("lib/restaurantApi.ts");
  assert.match(api, /export function restaurantOrderProgressSteps/);
  assert.match(api, /ready_for_pickup/);
  assert.match(api, /out_for_delivery/);
  assert.match(api, /key: "preparing"/);
  assert.match(api, /key: "completed"/);
  assert.match(api, /canceled|cancelled|rejected/);
});

test("mobile restaurant chat card helper parses payload", () => {
  const src = read("lib/restaurantChatCard.ts");
  assert.match(src, /RESTAURANT_CARD_KIND/);
  assert.match(src, /parseRestaurantCard/);
  assert.match(src, /restaurant_product_card/);
});
