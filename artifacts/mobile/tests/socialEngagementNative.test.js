"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("engagementApi covers product + music endpoints", () => {
  const api = read("lib/engagementApi.ts");
  assert.match(api, /fetchListingEngagement/);
  assert.match(api, /setListingReaction/);
  assert.match(api, /submitListingRating/);
  assert.match(api, /reportMusicPlayProgress/);
  assert.match(api, /fetchMusicEngagement/);
  assert.match(api, /postMusicComment/);
  assert.match(api, /timestampMs/);
  assert.match(api, /toggleArtistFollow/);
  assert.match(api, /reportContent/);
});

test("ProductEngagementBar wired for native PDP", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(bar, /product-engagement-bar/);
  assert.match(bar, /thumbs-up/);
  assert.match(bar, /Verified purchase/);
  assert.match(bar, /rating-distribution/);
  assert.match(bar, /KeyboardAvoidingView/);
  assert.match(pdp, /ProductEngagementBar/);
});

test("now-playing shows Plays and timestamped comments without stopping audio", () => {
  const np = read("app/music/now-playing.tsx");
  assert.match(np, /music-engagement-stats/);
  assert.match(np, /Plays/);
  assert.match(np, /music-comments-open/);
  assert.match(np, /timestamp_ms/);
  assert.match(np, /seek\(c\.timestamp_ms\)/);
  assert.match(np, /music-follow-artist/);
  assert.match(np, /Follow Artist/);
  assert.match(np, /KeyboardAvoidingView/);
});

test("musicPlayer reports play progress for valid listens", () => {
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /notePlayProgress/);
  assert.match(eng, /reportMusicPlayProgress/);
  assert.match(eng, /playSessionId/);
});

test("native build required marker — not OTA-only (schema + API)", () => {
  // This feature set depends on DB migrations; shipping is native-compatible
  // once API migrates, but user marked "pase pa OTA".
  const api = read("lib/engagementApi.ts");
  assert.match(api, /play-progress/);
});
