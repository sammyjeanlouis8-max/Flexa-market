"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("BeautyCategoryTile uses fixed window width+height (no flex:1 collapse in ScrollView)", () => {
  const tile = read("components/beauty/BeautyCategoryTile.tsx");
  assert.match(tile, /useWindowDimensions/);
  assert.match(tile, /tileWidth|SHELL_H_PAD/);
  assert.match(tile, /tileHeight/);
  assert.match(tile, /minHeight:\s*tileHeight/);
  assert.doesNotMatch(tile, /flex:\s*1[,}]/);
  assert.doesNotMatch(tile, /minWidth:\s*["']46%/);
  assert.match(tile, /LinearGradient/);
  assert.match(tile, /beautyCategoryLocalPhoto/);
});

test("Beauty hub shows all primary categories with photo tiles", () => {
  const hub = read("app/beauty/index.tsx");
  assert.match(hub, /BEAUTY_PRIMARY_CATEGORIES/);
  assert.match(hub, /HOME_CATEGORIES/);
  assert.match(hub, /BeautyCategoryTile/);
  assert.match(hub, /beauty-home-categories-grid/);
  assert.match(hub, /style=\{\{\s*flex:\s*1\s*\}\}/);
  assert.match(hub, /BEAUTY_PRIMARY_CATEGORIES\.length/);
  assert.match(hub, /slug=\{c\.slug\}/);
});

test("All-categories screen keeps photo grid with flex ScrollView", () => {
  const cat = read("app/beauty/categories.tsx");
  assert.match(cat, /BEAUTY_PRIMARY_CATEGORIES/);
  assert.match(cat, /BeautyCategoryTile/);
  assert.match(cat, /beauty-all-categories-grid/);
  assert.match(cat, /style=\{\{\s*flex:\s*1\s*\}\}/);
});

test("Home catalog entries always carry Unsplash photo URLs", () => {
  const catalog = read("lib/beautyCategoriesCatalog.ts");
  assert.match(catalog, /featuredOnHome:\s*true/);
  assert.match(catalog, /images\.unsplash\.com/);
  const featured = (catalog.match(/featuredOnHome:\s*true/g) || []).length;
  assert.ok(featured >= 6, `expected ≥6 featured home categories, got ${featured}`);
});

test("Bundled local category JPEGs exist for all 12 primary slugs (OTA-safe)", () => {
  const local = read("lib/beautyCategoryLocalPhotos.ts");
  assert.match(local, /BEAUTY_CATEGORY_LOCAL_PHOTOS/);
  for (const slug of [
    "beauty-studio",
    "barbershop",
    "nail-studio",
    "makeup-studio",
    "braids-locs",
    "spa-massage",
    "lashes-brows",
    "skin-care",
    "wigs-extensions",
    "bridal-beauty",
    "waxing-studio",
    "mobile-beauty",
  ]) {
    assert.match(local, new RegExp(slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    const file = path.join(root, "assets/beauty/categories", `${slug}.jpg`);
    assert.ok(fs.existsSync(file), `missing local photo ${slug}.jpg`);
    assert.ok(fs.statSync(file).size > 5000, `${slug}.jpg too small`);
  }
});

test("OTA: no new native image packages required for category tiles", () => {
  const pkg = read("package.json");
  assert.match(pkg, /"expo-image"/);
  assert.match(pkg, /"expo-linear-gradient"/);
  assert.doesNotMatch(pkg, /react-native-fast-image/);
});
