"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("PDP comments use aligned listing sheet variant", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const sheet = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(bar, /PromoVideoCommentsSheet/);
  assert.match(bar, /variant=\"listing\"/);
  assert.match(bar, /product-comments/);
  assert.match(sheet, /variant\?:\s*\"promo\"\s*\|\s*\"listing\"/);
  assert.match(sheet, /No comments yet\. Start the conversation\./);
  assert.match(sheet, /sendIcon/);
  assert.match(sheet, /listEmpty/);
  assert.match(sheet, /sheetListing/);
});

test("PromoVideoCommentsSheet suppresses music edge handle while visible", () => {
  const sheet = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(sheet, /setMusicChromeSuppressed\(true\)/);
  assert.match(sheet, /setMusicChromeSuppressed\(false\)/);
  assert.match(sheet, /music-edge|setMusicChromeSuppressed|visible/);
});

test("MusicMiniPlayer edge handle respects chromeSuppressed", () => {
  const mini = read("components/music/MusicMiniPlayer.tsx");
  assert.match(mini, /music-edge-handle/);
  assert.match(mini, /if \(state\.chromeSuppressed\) return null/);
});
