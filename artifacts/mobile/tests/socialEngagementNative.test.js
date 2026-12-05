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
  assert.match(api, /emptyListingEngagement/);
  assert.match(api, /AbortController/);
  assert.match(api, /timeoutMs/);
});

test("ProductEngagementBar wired for native PDP", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  const sheet = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(bar, /product-engagement-bar/);
  assert.match(bar, /thumbs-up/);
  assert.match(bar, /Verified purchase/);
  assert.match(bar, /rating-distribution/);
  assert.match(bar, /PromoVideoCommentsSheet/);
  assert.match(sheet, /setMusicChromeSuppressed/);
  assert.match(pdp, /ProductEngagementBar/);
});

test("music chrome hides while comments sheet is open", () => {
  const player = read("lib/musicPlayer.ts");
  const mini = read("components/music/MusicMiniPlayer.tsx");
  const global = read("components/music/GlobalMiniPlayer.tsx");
  assert.match(player, /setMusicChromeSuppressed/);
  assert.match(player, /chromeSuppressed/);
  assert.match(mini, /chromeSuppressed/);
  assert.match(global, /chromeSuppressed/);
});

test("ProductEngagementBar never hangs on missing engagement API", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const api = read("lib/engagementApi.ts");
  // Root cause fix: do not gate the whole bar on eng === null.
  assert.doesNotMatch(bar, /if\s*\(\s*!eng\s*\)\s*\{[\s\S]*ActivityIndicator/);
  assert.match(bar, /emptyListingEngagement/);
  assert.match(bar, /setLoading\(false\)/);
  assert.match(bar, /AbortController/);
  assert.match(bar, /product-engagement-loading/);
  assert.match(api, /ENGAGEMENT_TIMEOUT_MS|timeoutMs:\s*8_?000|8_000/);
  assert.match(api, /ENGAGEMENT_MAX_ATTEMPTS|retries/);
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
