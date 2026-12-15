"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("PDP opens the native listing thread and restores music controls on close", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  const sheet = read("components/listing/CoreCommentsSheet.tsx");
  assert.match(bar, /product-comments/);
  assert.match(bar, /setCommentsOpen\(true\)/);
  assert.match(bar, /<CoreCommentsSheet[\s\S]*visible=\{commentsOpen\}/);
  assert.match(sheet, /fetchListingCommentsPage\(listingId/);
  assert.match(sheet, /postListingComment\(listingId/);
  assert.match(sheet, /ListEmptyComponent/);
  assert.match(sheet, /setMusicChromeSuppressed\(true\)/);
  assert.match(sheet, /return \(\) => setMusicChromeSuppressed\(false\)/);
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
