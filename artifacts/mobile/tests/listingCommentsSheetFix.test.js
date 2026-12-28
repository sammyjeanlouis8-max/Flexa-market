"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("PDP comments use aligned listing sheet variant", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const sheet = read("components/listing/CoreCommentsSheet.tsx");
  assert.match(bar, /<CoreCommentsSheet/);
  assert.match(bar, /listingId=\{listingId\}/);
  assert.match(bar, /product-comments/);
  assert.match(sheet, /core-comment-send/);
  assert.match(sheet, /core-comments-close/);
  assert.match(sheet, /setMusicChromeSuppressed\(true\)/);
  assert.match(sheet, /setMusicChromeSuppressed\(false\)/);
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
