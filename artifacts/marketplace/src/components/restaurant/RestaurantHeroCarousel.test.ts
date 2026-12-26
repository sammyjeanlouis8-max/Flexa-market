/**
 * Smoke checks for Flexa Restaurant hero carousel Pro Max behavior.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRestaurantHeroSlides } from "@/lib/restaurantHomepageCatalog";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const t = (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue || key;

describe("restaurant hero carousel", () => {
  it("autoplays every 7s with pause on hover/focus and reduced-motion respect", () => {
    const src = read("components/restaurant/RestaurantHeroCarousel.tsx");
    assert.match(src, /7000/);
    assert.match(src, /setHovered\(true\)/);
    assert.match(src, /setFocused\(true\)/);
    assert.match(src, /prefers-reduced-motion/);
    assert.match(src, /visibilitychange/);
    assert.match(src, /timerVersion/);
    assert.match(src, /new Image\(\)/);
  });

  it("CSS keeps 220–240px height and 600ms fade", () => {
    const css = read("components/restaurant/restaurant-hero-carousel.css");
    assert.match(css, /--fr-height:\s*230px/);
    assert.match(css, /min-height:\s*220px/);
    assert.match(css, /max-height:\s*240px/);
    assert.match(css, /opacity 600ms ease/);
    assert.match(css, /height:\s*32px/);
  });

  it("builds country-specific Haiti promo first", () => {
    const haiti = buildRestaurantHeroSlides(t, "Haiti");
    assert.equal(haiti[0]?.id, "haiti-taste");
    assert.match(haiti[0]?.title || "", /Taste Haiti/i);
    assert.ok(haiti.length >= 2);
    assert.ok(haiti.every((s) => s.primaryRoute && s.imageUrl));
  });

  it("builds generic slides for other countries", () => {
    const us = buildRestaurantHeroSlides(t, "United States");
    assert.equal(us[0]?.id, "na-local");
    const other = buildRestaurantHeroSlides(t, "France");
    assert.ok(other.some((s) => s.id === "discover" || s.id === "list"));
  });

  it("home page uses the customer catalog without the promo carousel", () => {
    const home = read("pages/FlexaRestaurant.tsx");
    assert.match(home, /restaurant-cuisine-grid/);
    assert.match(home, /restaurant-nearby-rail/);
    assert.match(home, /restaurant-daily-menu-rail/);
    assert.doesNotMatch(home, /<HeroCarousel country=\{country\}/);
  });
});
