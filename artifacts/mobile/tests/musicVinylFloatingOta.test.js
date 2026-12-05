"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("VinylDisc uses native-driven linear spin (~20s) and respects reduce motion", () => {
  const vinyl = read("components/music/VinylDisc.tsx");
  assert.match(vinyl, /VINYL_REV_MS\s*=\s*20_?000/);
  assert.match(vinyl, /useNativeDriver:\s*true/);
  assert.match(vinyl, /Easing\.linear/);
  assert.match(vinyl, /isReduceMotionEnabled/);
  assert.match(vinyl, /FLOATING_VINYL_SIZE\s*=\s*60/);
  assert.match(vinyl, /spindle/);
});

test("Full now-playing renders VinylDisc instead of rectangular artwork", () => {
  const np = read("app/music/now-playing.tsx");
  assert.match(np, /VinylDisc/);
  assert.match(np, /music-full-vinyl/);
  assert.doesNotMatch(np, /styles\.art\b/);
});

test("GlobalMiniPlayer has circular vinyl, minimize, expand, close — hides when floating", () => {
  const mini = read("components/music/GlobalMiniPlayer.tsx");
  assert.match(mini, /VinylDisc/);
  assert.match(mini, /music-mini-vinyl/);
  assert.match(mini, /music-mini-minimize/);
  assert.match(mini, /setMusicUiMode\("floating"\)/);
  assert.match(mini, /uiMode === "floating"/);
  assert.match(mini, /stopPlayer/);
  assert.match(mini, /music-mini-close/);
});

test("Floating vinyl snaps to edges, restores mini on tap, never owns audio", () => {
  const float = read("components/music/MusicMiniPlayer.tsx");
  assert.match(float, /music-floating-vinyl/);
  assert.match(float, /music-floating-player/);
  assert.match(float, /setMusicUiMode\("mini"\)/);
  assert.match(float, /snapToEdge|FAB_CLEARANCE/);
  assert.match(float, /keyboardDidShow/);
  assert.doesNotMatch(float, /createAsync|Audio\.Sound/);
});

test("Singleton musicPlayer still owns FULL/MINI/FLOATING modes without second engine", () => {
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /MusicUiMode\s*=\s*"full"\s*\|\s*"mini"\s*\|\s*"floating"/);
  assert.match(eng, /export function setMusicUiMode/);
  assert.match(eng, /export function setMusicFloatPosition/);
  assert.match(eng, /One Audio\.Sound only|single expo-av|Singleton Expo AV/i);
});

test("OTA: no new animation/media native packages introduced", () => {
  const pkg = read("package.json");
  assert.doesNotMatch(pkg, /react-native-track-player/);
  assert.doesNotMatch(pkg, /"lottie-react-native"/);
  assert.doesNotMatch(pkg, /"react-native-skia"/);
});
