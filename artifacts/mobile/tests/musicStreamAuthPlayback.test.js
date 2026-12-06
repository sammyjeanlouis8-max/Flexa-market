"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("musicPlayer wires auth token + headers for same-origin stream URLs", () => {
  const src = read("lib/musicPlayer.ts");
  assert.match(src, /setMusicPlayerAuthToken/);
  assert.match(src, /streamAuthHeaders/);
  assert.match(src, /Authorization:\s*`Bearer/);
  assert.match(src, /fetchMusicStreamUrl\(track\.id,\s*\{\s*token:\s*authToken\s*\}\)/);
  assert.match(src, /lastErrorCode/);
  assert.match(src, /MUSIC_STREAM_AUTH_REQUIRED/);
  assert.match(src, /MUSIC_STREAM_PURCHASE_REQUIRED/);
});

test("MusicPlayerProvider syncs auth token into the singleton engine", () => {
  const ctx = read("context/MusicPlayerContext.tsx");
  assert.match(ctx, /useAuth/);
  assert.match(ctx, /setMusicPlayerAuthToken\(token\)/);
});

test("Now Playing surfaces stream gate errors with Sign in / Retry", () => {
  const np = read("app/music/now-playing.tsx");
  assert.match(np, /music-playback-error/);
  assert.match(np, /music-signin-to-play/);
  assert.match(np, /music-retry-play/);
  assert.match(np, /LinearGradient/);
  assert.match(np, /blurRadius/);
});

test("fetchMusicStreamUrl preserves API error codes", () => {
  const api = read("lib/musicApi.ts");
  assert.match(api, /data\.code/);
  assert.match(api, /Stream URL failed/);
});
