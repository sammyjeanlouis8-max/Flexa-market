"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const mobile = path.resolve(__dirname, "..");
const web = path.resolve(mobile, "../marketplace/src");
const read = (root, file) => fs.readFileSync(path.join(root, file), "utf8");

test("native home card links to the selected daily menu item", () => {
  const card = read(mobile, "components/restaurant/RestaurantDishCard.tsx");
  assert.match(card, /restaurant\/\$\{restaurantId\}\?dishId=\$\{dishId\}/);
  const screen = read(mobile, "app/restaurant/[id].tsx");
  assert.match(screen, /items\.find\(\(entry\) => entry\.id === Number\(dishId\)\)/);
  assert.match(screen, /fetchDailyMenu\(restaurantId, undefined, \{ token, country: browseCountry \}\)/);
  assert.match(screen, /onPress=\{\(\) => setDishDetail\(item\)\}/);
  assert.match(screen, /onAdd=\{\(\) => void openCustomize\(dishDetail\)\}/);
});
test("native dish detail renders description, ingredients, allergens, photos and an availability-gated action", () => {
  const detail = read(mobile, "components/restaurant/RestaurantDishDetails.tsx");
  assert.match(detail, /item\.photos/);
  assert.match(detail, /photos\.map/);
  assert.match(detail, /horizontal pagingEnabled/);
  assert.match(detail, /item\.description/);
  assert.match(detail, /item\.ingredients/);
  assert.match(detail, /item\.allergens/);
  assert.match(detail, /disabled=\{!available \|\| pending\}/);
});
test("web home and menu open the same scoped detail and preserve order customization", () => {
  const home = read(web, "pages/FlexaRestaurant.tsx");
  const screen = read(web, "pages/restaurant/RestaurantDetail.tsx");
  const detail = read(web, "components/restaurant/RestaurantDishDetails.tsx");
  assert.match(home, /restaurant\/\$\{dish\.restaurantId\}\?dishId=\$\{dish\.id\}/);
  assert.match(screen, /items\.find\(entry => entry\.id === Number\(requestedDishId\)\)/);
  assert.match(screen, /onClick=\{\(\) => setDishDetail\(item\)\}/);
  assert.match(screen, /openCustomize\(item, "order"\)/);
  assert.match(detail, /photos\.map/);
  assert.match(detail, /snap-mandatory/);
  assert.match(detail, /item\.description/);
  assert.match(detail, /item\.ingredients/);
  assert.match(detail, /item\.allergens/);
  assert.match(detail, /canOrder \?/);
});

test("daily menu enforces the same country gate as restaurant detail", () => {
  const routes = read(path.resolve(mobile, "../api-server/src"), "routes/restaurants.ts");
  const start = routes.indexOf('router.get("/restaurants/:id/daily-menu"');
  const end = routes.indexOf("/* ─── Create / update restaurant", start);
  assert.ok(start > 0 && end > start);
  const menu = routes.slice(start, end);
  assert.match(menu, /profileCountry \|\| queryCountry/);
  assert.match(menu, /!sameRestaurantCountry\(profileCountry, queryCountry\)/);
  assert.match(menu, /!sameRestaurantCountry\(String\(restaurant.country\), effective\)/);
  assert.match(menu, /assertCountryAllowsPublicOps\(countryRow\)/);
});
