"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const home = fs.readFileSync(path.join(root, "app/restaurant/index.tsx"), "utf8");
const shell = fs.readFileSync(path.join(root, "components/restaurant/RestaurantShell.tsx"), "utf8");
const api = fs.readFileSync(path.join(root, "lib/restaurantApi.ts"), "utf8");

test("home uses home-feed + canonical keys (no open/featured duplicate rails)", () => {
  assert.match(home, /fetchRestaurantHomeFeed/);
  assert.match(home, /restaurantCanonicalId/);
  assert.match(home, /dishCanonicalId/);
  assert.match(home, /restaurant-nearby-rail/);
  assert.match(home, /restaurant-daily-menu-rail/);
  assert.doesNotMatch(home, /restaurant-open-rail/);
  assert.doesNotMatch(home, /restaurant-featured-grid/);
});

test("home embeds search in header and keeps nearby plus daily menu", () => {
  assert.match(home, /headerExtra=\{headerSearch\}/);
  assert.match(home, /restaurant-home-search/);
  assert.match(home, /restaurant-nearby-rail/);
  assert.match(home, /restaurant-daily-menu-rail/);
  assert.doesNotMatch(home, /restaurant-home-banner/);
});

test("shell shows notification badge + Accueil/Découvrir/Panier/Commandes/Profil tabs", () => {
  assert.match(shell, /restaurant-notif-badge/);
  assert.match(shell, /fetchUnreadCount/);
  assert.match(shell, /Accueil/);
  assert.match(shell, /Découvrir/);
  assert.match(shell, /Panier/);
  assert.match(shell, /Commandes/);
  assert.match(shell, /Profil/);
});

test("API client exposes home-feed helper", () => {
  assert.match(api, /\/restaurants\/home-feed/);
  assert.match(api, /fetchRestaurantHomeFeed/);
});

test("home cuisine row keeps its height and falls back when only dish categories remain", () => {
  assert.match(home, /restaurant-cuisine-grid/);
  assert.match(home, /flexGrow:\s*0/);
  assert.match(home, /flexShrink:\s*0/);
  assert.match(home, /minHeight:\s*70/);
  assert.match(home, /visible\.length \? visible : fallbackBrowseCategories/);
});

test("restaurant shell paints the status bar area with the header green", () => {
  assert.match(shell, /backgroundColor:\s*RESTAURANT_COLORS\.darkGreen/);
  assert.match(shell, /body:\s*\{\s*flex:\s*1,\s*backgroundColor:\s*"#F4F6F5"\s*\}/);
  assert.match(shell, /StatusBar style="light"/);
});
