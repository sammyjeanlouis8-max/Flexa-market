"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const mobile = path.resolve(__dirname, "..");
const web = path.resolve(mobile, "../marketplace/src");
const read = (root, file) => fs.readFileSync(path.join(root, file), "utf8");

test("native home card and menu open the dish page", () => {
  const card = read(mobile, "components/restaurant/RestaurantDishCard.tsx");
  assert.match(card, /restaurant\/dish\/\$\{dishId\}\?restaurantId=\$\{restaurantId\}/);
  const screen = read(mobile, "app/restaurant/[id].tsx");
  assert.match(screen, /restaurant\/dish\/\$\{item\.id\}\?restaurantId=\$\{restaurantId\}/);
  assert.match(screen, /items\.find\(\(entry\) => entry\.id === Number\(dishId\)\)/);
  assert.match(screen, /fetchDailyMenu\(restaurantId, undefined, \{ token, country: browseCountry \}\)/);
  const page = read(mobile, "app/restaurant/dish/[id].tsx");
  assert.match(page, /restaurant-dish-page/);
  assert.match(page, /restaurant-dish-buy/);
  assert.match(page, /restaurant-dish-add/);
  assert.match(page, /restaurant-dish-like/);
  assert.match(page, /restaurant-dish-comment-input/);
  assert.match(page, /restaurant_quantity/);
  assert.match(page, /cartBadge/);
  assert.match(page, /onChat/);
  assert.match(page, /restaurant-dish-reserve/);
  assert.match(page, /toggleDishLike/);
  assert.match(page, /postDishComment/);
});

test("native dish page renders description, ingredients, allergens, photos and order actions", () => {
  const page = read(mobile, "app/restaurant/dish/[id].tsx");
  assert.match(page, /item\.photos/);
  assert.match(page, /photos\.map/);
  assert.match(page, /horizontal/);
  assert.match(page, /pagingEnabled/);
  assert.match(page, /item\.description/);
  assert.match(page, /item\.ingredients/);
  assert.match(page, /item\.allergens/);
  assert.match(page, /disabled=\{!available \|\| pending\}/);
});

test("web home and menu open the dish page with buy, cart, likes and comments", () => {
  const home = read(web, "pages/FlexaRestaurant.tsx");
  const screen = read(web, "pages/restaurant/RestaurantDetail.tsx");
  const page = read(web, "pages/restaurant/DishDetail.tsx");
  const app = read(web, "App.tsx");
  assert.match(home, /restaurant\/\$\{dish\.restaurantId\}\/dish\/\$\{dish\.id\}/);
  assert.match(screen, /items\.find\(entry => entry\.id === Number\(requestedDishId\)\)/);
  assert.match(screen, /\/restaurant\/\$\{id\}\/dish\/\$\{item\.id\}/);
  assert.match(screen, /openCustomize\(item, "order"\)/);
  assert.match(app, /\/restaurant\/:restaurantId\/dish\/:dishId/);
  assert.match(page, /restaurant-dish-page/);
  assert.match(page, /restaurant-dish-buy/);
  assert.match(page, /restaurant-dish-add/);
  assert.match(page, /restaurant-dish-like/);
  assert.match(page, /postDishComment/);
  assert.match(page, /item\.description/);
  assert.match(page, /item\.ingredients/);
  assert.match(page, /item\.allergens/);
  assert.match(page, /restaurant-dish-comment-input/);
  assert.match(page, /restaurant\.quantity/);
  assert.match(page, /onChat/);
  assert.match(page, /ShoppingCart/);
  assert.match(page, /RestaurantShell detail/);
  assert.match(page, /restaurant-dish-reserve/);
  assert.match(page, /paymentMode/);
});

test("web cart line shows dish hours instead of the place-order label", () => {
  const cart = read(web, "pages/restaurant/Cart.tsx");
  assert.match(cart, /restaurant\.todayMenu/);
  assert.match(cart, /line\.availableFrom/);
  assert.doesNotMatch(cart, /restaurant\.placeOrder/);
  const locales = read(web, "i18n/restaurantLocales.ts");
  for (const key of ["moreCuisines", "menuOfTheDay", "viewAll", "listCardTitle", "brandLineDesktop", "searchPlaceholderDesktop"]) {
    assert.match(locales, new RegExp(`${key}:`));
  }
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

test("dish page API exposes likes and dish comments", () => {
  const routes = read(path.resolve(mobile, "../api-server/src"), "routes/restaurants.ts");
  assert.match(routes, /router\.get\("\/restaurants\/:id\/menu-items\/:itemId"/);
  assert.match(routes, /router\.post\("\/restaurants\/:id\/menu-items\/:itemId\/like"/);
  assert.match(routes, /restaurantDishLikesTable/);
  assert.match(routes, /dailyMenuItemId/);
});
