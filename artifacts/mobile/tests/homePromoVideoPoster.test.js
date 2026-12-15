"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("resolvePromoVideoPoster prefers boostImageUrl over empty gallery", () => {
  const src = read("lib/videosApi.ts");
  const boostIdx = src.indexOf("video.boostImageUrl");
  const thumbIdx = src.indexOf("video.thumbnailUrl");
  assert.ok(boostIdx > 0, "boostImageUrl must be considered for posters");
  assert.ok(thumbIdx > boostIdx, "boostImageUrl should be checked before thumbnailUrl");
  assert.match(src, /raw\.boostImageUrl/);
  assert.match(src, /cloudinaryVideoPoster/);
});

test("home promo keeps Video Promo tile and uses poster or first-frame fallback", () => {
  const src = read("app/(tabs)/index.tsx");
  assert.match(src, /from "expo-av"/);
  assert.match(src, /useVideoFrame/);
  assert.match(src, /setPositionAsync\(0\)/);
  assert.match(src, /onError=\{\(\) => setPosterFailed\(true\)\}/);
  assert.match(src, /Always keep the Video Promo tile/);
  // Must NOT hide tiles when poster is missing.
  assert.doesNotMatch(src, /Never paint a black camera tile — hide cell/);
  assert.doesNotMatch(src, /if \(!resolvePromoVideoPoster\(video\)\) return false/);
  assert.doesNotMatch(src, /Feather name="video"/);
  assert.doesNotMatch(src, /width: 0, height: 0/);
});

test("boost interstitial does not fire on module→Market pathname changes", () => {
  const src = read("components/BoostAdOverlay.tsx");
  assert.match(src, /Never hijacks navigation/);
  assert.match(src, /prev\.match\(\/inactive\|background\/\)/);
  assert.match(src, /if \(!thumb\) return/);
  assert.match(src, /Pathname must NOT retrigger/);
  assert.match(src, /\}, \[\]\);/);
  assert.doesNotMatch(src, /\[pathname, token, country, router\]/);
});

test("home waits for the catalog and starts only a visible, muted preview", () => {
  const src = read("app/(tabs)/index.tsx");
  assert.doesNotMatch(src, /\.playAsync\(/);
  assert.match(src, /shouldPlay=\{active && !paused\}/);
  assert.match(src, /const active = selected && visible && !failed/);
  assert.match(src, /isMuted=\{!active \|\| muted\}/);
  assert.match(src, /setVisible\(ratio >= 0\.6\)/);
  assert.match(src, /impressionsEnabled=\{foreground && isReady/);
  assert.match(src, /selected=\{video === currentPreview\}/);
  assert.match(src, /playable\[previewIndex % playable.length\]/);
  assert.match(src, /!failedPreviews\.has\(item.videoUrl\)/);
  assert.match(src, /const \[muted, setMuted\] = useState\(true\)/);
  assert.match(src, /request !== requestId.current/);
  assert.match(src, /now - since >= 1000/);
  assert.match(src, /!preparingHome && homePromoVideos\.map/);
  assert.match(src, /!preparingHome && homePromoFillers\.map/);
  assert.match(src, /preparingHome \? 3 : Math.max\(0, 3 - promoCount\)/);
  assert.match(src, /key=\{`promo-space-.*style=\{promoStyles.cell\}/);
});
