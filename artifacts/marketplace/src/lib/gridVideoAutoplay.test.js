import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, beforeEach, afterEach } from "node:test";
import {
  requestGridVideoPlay, releaseGridVideo,
  resetGridVideoAutoplayForTests, getGridVideoPlayingCountForTests,
} from "./gridVideoAutoplay.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, rel), "utf8");

describe("grid product video autoplay (marketplace)", () => {
  it("allows one muted player at ≥60% visibility and respects prefs", () => {
    const src = read("gridVideoAutoplay.ts");
    assert.match(src, /GRID_VIDEO_MAX_CONCURRENT = 1/);
    assert.match(src, /GRID_VIDEO_VISIBILITY_THRESHOLD = 0\.6/);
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
    assert.match(card, /fm-home-video-mute/);
    assert.match(home, /resolveListingProductVideoUrl/);
    assert.match(home, /videoUrl=\{resolveListingProductVideoUrl/);
    assert.match(home, /data-home-grid-cols="3"/);
    assert.match(videoLib, /resolveListingProductVideoUrl/);
    assert.match(videoLib, /toPlayableProductVideoUrl/);
    assert.match(videoLib, /video-stream/);
    assert.match(videoLib, /Boost promo clips stay on the Boost/);
    assert.doesNotMatch(card, /boostVideoUrl/);
  });

  it("ListingDetail rewrites product video to a playable stream player", () => {
    const pdp = read("../pages/ListingDetail.tsx");
    assert.match(pdp, /toPlayableProductVideoUrl/);
    assert.match(pdp, /AdaptiveVideoPlayer/);
    assert.match(pdp, /listing-video/);
  });
});


describe("grid playback controller (simulated HTMLVideoElement)", () => {
  const globals = ["window", "document", "localStorage", "matchMedia"];
  const previous = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let storage;
  const setGlobal = (key, value) => Object.defineProperty(globalThis, key, {
    configurable: true, writable: true, value,
  });
  beforeEach(() => {
    resetGridVideoAutoplayForTests();
    storage = new Map();
    setGlobal("window", {});
    setGlobal("document", { hidden: false, documentElement: { dataset: {} } });
    setGlobal("localStorage", { getItem: key => storage.get(key) ?? null });
    setGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    resetGridVideoAutoplayForTests();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  function video() {
    const calls = [];
    return {
      calls, paused: true, muted: false, playsInline: false,
      pause() { this.paused = true; },
      play() {
        return new Promise((resolve, reject) => {
          calls.push({ resolve: () => { this.paused = false; resolve(); }, reject });
        });
      },
    };
  }

  it("keeps a newer claim when an older play promise rejects", async () => {
    const a = video(), b = video();
    const old = requestGridVideoPlay(a);
    const latest = requestGridVideoPlay(a);
    a.calls[1].resolve();
    await latest;
    a.calls[0].reject(new Error("old request interrupted"));
    await old;
    assert.equal(getGridVideoPlayingCountForTests(), 1);
    const next = requestGridVideoPlay(b);
    b.calls[0].resolve();
    await next;
    assert.equal(a.paused, true);
    assert.equal(b.paused, false);
    assert.equal(getGridVideoPlayingCountForTests(), 1);
  });
  it("does not let a late successful play revive a displaced tile", async () => {
    const a = video(), b = video();
    const first = requestGridVideoPlay(a);
    const second = requestGridVideoPlay(b);
    b.calls[0].resolve();
    await second;
    a.calls[0].resolve();
    await first;
    assert.equal(a.paused, true);
    assert.equal(b.paused, false);
    assert.equal(getGridVideoPlayingCountForTests(), 1);
  });
  it("respects explicit release, data saver and manual mute state", async () => {
    const a = video();
    const pending = requestGridVideoPlay(a, { preserveMuteState: true });
    assert.equal(a.muted, false);
    a.calls[0].resolve();
    await pending;
    storage.set("fm_data_saver", "1");
    await requestGridVideoPlay(a);
    assert.equal(a.paused, true);
    assert.equal(a.muted, true);
    assert.equal(getGridVideoPlayingCountForTests(), 0);
    assert.equal(a.calls.length, 1);
    storage.clear();
    const late = requestGridVideoPlay(a);
    releaseGridVideo(a);
    a.calls[1].resolve();
    await late;
    assert.equal(a.paused, true);
    assert.equal(getGridVideoPlayingCountForTests(), 0);
  });
});
