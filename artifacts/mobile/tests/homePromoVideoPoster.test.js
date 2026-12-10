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

test("home promo cell falls back to muted Video when poster missing/broken", () => {
  const src = read("app/(tabs)/index.tsx");
  assert.match(src, /posterFailed/);
  assert.match(src, /onError=\{\(\) => setPosterFailed\(true\)\}/);
  assert.match(src, /from "expo-av"/);
  assert.match(src, /shouldPlay=\{false\}/);
  assert.match(src, /isMuted/);
});
