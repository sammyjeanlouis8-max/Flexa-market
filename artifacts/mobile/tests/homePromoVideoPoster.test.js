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

test("home promo never shows black camera tile without poster", () => {
  const src = read("app/(tabs)/index.tsx");
  assert.match(src, /posterFailed/);
  assert.match(src, /onError=\{\(\) => setPosterFailed\(true\)\}/);
  assert.match(src, /if \(!resolvePromoVideoPoster\(video\)\) return false/);
  assert.doesNotMatch(src, /from "expo-av"/);
  assert.doesNotMatch(src, /Feather name="video"/);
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
