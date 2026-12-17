/**
 * Home grid keeps 3 phone columns and autoplays listing product videos in-tile.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("home product video autoplay", () => {
  it("HomeProductCard mounts muted looping Video when videoUrl is set", () => {
    const src = read("components/HomeProductCard.tsx");
    assert.match(src, /videoUrl/);
    assert.match(src, /videoActive/);
    assert.match(src, /from "expo-av"/);
    assert.match(src, /isMuted/);
    assert.match(src, /isLooping/);
    assert.match(src, /shouldPlay=\{shouldPlay\}/);
  });

  it("Home tab wires listingVideoUrl + viewability into the 3-col grid", () => {
    const home = read("app/(tabs)/index.tsx");
    const metrics = read("lib/getGridMetrics.ts");
    assert.match(metrics, /columns/);
    assert.match(home, /numColumns=\{gridMetrics\.columns\}/);
    assert.match(home, /listingVideoUrl/);
    assert.match(home, /videoActive=\{visibleProductIds\.has\(item\.id\)\}/);
    assert.match(home, /onViewableItemsChanged=\{onViewableProductsChanged\}/);
    assert.match(home, /viewabilityConfig=\{productViewabilityConfig\}/);
  });

  it("does not substitute boostVideoUrl for product tiles", () => {
    const card = read("components/HomeProductCard.tsx");
    const home = read("app/(tabs)/index.tsx");
    assert.doesNotMatch(card, /boostVideoUrl/);
    assert.match(home, /resolveMediaUrl\(item\.listingVideoUrl\)/);
    assert.doesNotMatch(
      home,
      /boostVideoUrl\s*\|\|\s*.*listingVideoUrl/,
    );
  });
});
