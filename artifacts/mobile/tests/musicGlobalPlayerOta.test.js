"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("GlobalMiniPlayer restores mini when leaving full and can close/stop", () => {
  const mini = read("components/music/GlobalMiniPlayer.tsx");
  assert.match(mini, /setMusicUiMode\("mini"\)/);
  assert.match(mini, /stopPlayer/);
  assert.match(mini, /music-mini-close/);
  assert.match(mini, /uiMode === "full"/);
});

test("Now Playing unmount restores mini chrome without stopping audio", () => {
  const np = read("app/music/now-playing.tsx");
  assert.match(np, /getMusicUiMode/);
  assert.match(np, /setMusicUiMode\("mini"\)/);
  assert.match(np, /Leaving the full player/);
});

test("musicPlayer can re-apply audio session after conflicts", () => {
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /export async function applyMusicAudioSession/);
  assert.match(eng, /export async function yieldToExternalAudio/);
  assert.match(eng, /staysActiveInBackground:\s*true/);
  assert.match(eng, /audioModeReady = false/);
});

test("promo videos and voice yield/restore music session", () => {
  const videos = read("app/videos.tsx");
  const watch = read("app/videos/watch.tsx");
  const voice = read("lib/voiceRecorder.ts");
  assert.match(videos, /yieldToExternalAudio/);
  assert.match(videos, /applyMusicAudioSession/);
  assert.match(videos, /resumeAfterInterruption/);
  assert.match(watch, /yieldToExternalAudio/);
  assert.match(watch, /resumeAfterInterruption/);
  assert.match(voice, /applyMusicAudioSession/);
  assert.match(voice, /pauseForInterruption/);
  assert.match(voice, /resumeAfterInterruption/);
});

test("OTA scope: no new native media packages or media FGS in this change set markers", () => {
  const pkg = read("package.json");
  assert.doesNotMatch(pkg, /react-native-track-player/);
  assert.doesNotMatch(pkg, /"expo-audio"/);
  const app = read("app.json");
  // Existing UIBackgroundModes audio is fine; Continuity FGS is a native rebuild task.
  assert.match(app, /"audio"/);
});
