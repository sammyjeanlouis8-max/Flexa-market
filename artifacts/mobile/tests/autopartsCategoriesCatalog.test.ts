import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTOPARTS_BANNER_SLIDES,
  AUTOPARTS_CATEGORY_VISUALS,
  AUTOPARTS_HOME_CATEGORY_SLUGS,
  photoForAutopartsCategory,
} from "../lib/autopartsCategoriesCatalog.ts";

test("provides 20 unique category photos", () => {
  assert.equal(AUTOPARTS_CATEGORY_VISUALS.length, 20);
  const photos = AUTOPARTS_CATEGORY_VISUALS.map((c) => c.photo);
  assert.equal(new Set(photos).size, 20);
});

test("homes the first 10 popular categories in reference order", () => {
  assert.deepEqual(AUTOPARTS_HOME_CATEGORY_SLUGS, [
    "braking",
    "suspension",
    "batteries",
    "lubricants",
    "tires",
    "filters",
    "lighting",
    "electrical",
    "engine",
    "accessories",
  ]);
});

test("resolves photos for every visual slug", () => {
  for (const cat of AUTOPARTS_CATEGORY_VISUALS) {
    assert.equal(photoForAutopartsCategory(cat.slug), cat.photo);
    assert.match(cat.photo, /^https:\/\/images\.unsplash\.com\//);
  }
});

test("ships automotive banner photography (not gradient placeholders)", () => {
  assert.ok(AUTOPARTS_BANNER_SLIDES.length >= 1);
  for (const slide of AUTOPARTS_BANNER_SLIDES) {
    assert.match(slide.image, /^https:\/\/images\.unsplash\.com\//);
    assert.ok(slide.headlineFallback.length > 8);
  }
});
