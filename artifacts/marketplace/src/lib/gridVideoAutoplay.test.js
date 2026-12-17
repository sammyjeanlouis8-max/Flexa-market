import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, rel), "utf8");

describe("grid product video autoplay (marketplace)", () => {
  it("caps concurrent muted players and respects prefs", () => {
    const src = read("gridVideoAutoplay.ts");
    assert.match(src, /GRID_VIDEO_MAX_CONCURRENT = 3/);
    assert.match(src, /fm_video_autoplay/);
    assert.match(src, /fm_data_saver/);
    assert.match(src, /prefers-reduced-motion/);
    assert.match(src, /requestGridVideoPlay/);
    assert.match(src, /releaseGridVideo/);
  });

  it("HomeProductCard uses IntersectionObserver + listing video only helpers", () => {
    const card = read("../components/HomeProductCard.tsx");
    const home = read("../pages/Home.tsx");
    const videoLib = read("boostedDealVideo.ts");
    assert.match(card, /IntersectionObserver/);
    assert.match(card, /requestGridVideoPlay/);
    assert.match(card, /toPlayableProductVideoUrl/);
    assert.match(home, /resolveListingProductVideoUrl/);
    assert.match(home, /videoUrl=\{resolveListingProductVideoUrl/);
    assert.match(home, /data-home-grid-cols="3"/);
    assert.match(videoLib, /resolveListingProductVideoUrl/);
    assert.match(videoLib, /toPlayableProductVideoUrl/);
    assert.match(videoLib, /Boost promo clips stay on the Boost/);
    assert.doesNotMatch(card, /boostVideoUrl/);
  });

  it("exposes a local QA preview route for in-grid autoplay", () => {
    const app = read("../App.tsx");
    const preview = read("../pages/dev/HomeGridVideoPreview.tsx");
    assert.match(app, /\/dev\/home-grid-video-preview/);
    assert.match(preview, /HomeProductCard/);
    assert.match(preview, /data-home-grid-cols="3"/);
    assert.match(preview, /videoUrl=\{tile\.video\}/);
  });
});
