"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("music ad break uses SONGS_PER_AD = 10 and AsyncStorage counter", () => {
  const src = read("lib/musicAdBreak.ts");
  assert.match(src, /SONGS_PER_AD\s*=\s*10/);
  assert.match(src, /MUSIC_AD_COUNTER_KEY/);
  assert.match(src, /AsyncStorage/);
  assert.match(src, /recordNaturalSongCompletion/);
});

test("music ad break fetches boost random video with requireAudio", () => {
  const src = read("lib/musicAdBreak.ts");
  assert.match(src, /\/boost\/random-video\?requireAudio=1/);
  assert.match(src, /\/music\/sponsored-ad/);
  assert.match(src, /MUSIC_AD_FETCH_TIMEOUT_MS\s*=\s*2500/);
});

test("sponsored break UI is native (no WebView)", () => {
  for (const rel of [
    "components/music/MusicSponsoredBreak.tsx",
    "app/music/sponsored-ads.tsx",
  ]) {
    const source = read(rel);
    assert.equal(source.includes("react-native-webview"), false, rel);
    assert.equal(source.includes("<WebView"), false, rel);
    assert.equal(source.includes("SafeWebView"), false, rel);
  }
});

test("music player wires natural finish to ad break helper", () => {
  const src = read("lib/musicPlayer.ts");
  assert.match(src, /didJustFinish/);
  assert.match(src, /recordNaturalSongCompletion/);
  assert.match(src, /setMusicAdBreakHandler/);
  assert.match(src, /resetAdCounter/);
  // Count always; silence only when there is no next AND no playback intent.
  const countIdx = src.indexOf("recordNaturalSongCompletion");
  const silenceIdx = src.indexOf("if (!hasNext || !intendsPlay)");
  assert.ok(countIdx > 0 && silenceIdx > countIdx, "count before silence gate");
  // Silence gate: unload + return before any adBreakHandler branch.
  const silenceReturnIdx = src.indexOf("return;", silenceIdx);
  assert.ok(silenceReturnIdx > silenceIdx, "silence gate must return");
  const silenceBlock = src.slice(silenceIdx, silenceReturnIdx + "return;".length);
  assert.match(silenceBlock, /await unload\(\)/);
  assert.doesNotMatch(silenceBlock, /adBreakHandler/);
  // Continuous listening advances with wrap when intent remains.
  assert.match(src, /nextInternal\(true,\s*\{\s*wrap:\s*true/);
  assert.doesNotMatch(src, /export async function next\(\)[\s\S]*recordNaturalSongCompletion/);
});

test("natural completion increments without resetting; reset is caller-owned", () => {
  const src = read("lib/musicAdBreak.ts");
  const fn = src.slice(src.indexOf("export async function recordNaturalSongCompletion"));
  const body = fn.slice(0, fn.indexOf("export async function resetAdCounter"));
  assert.match(body, /writeCompletedSongCounter\(next\)/);
  assert.doesNotMatch(body, /writeCompletedSongCounter\(0\)/);
});

test("Watch replay pauses music and does not touch ad counter", () => {
  const src = read("app/music/sponsored-ads.tsx");
  assert.match(src, /resumeRef/);
  assert.match(src, /pause\(\)/);
  assert.match(src, /seek\(resume\.ms\)/);
  assert.match(src, /t\("music_sponsoredReplayNote"\)/);
  for (const lang of ["En", "Ht", "Fr", "Es"]) {
    assert.match(read(`locales/music${lang}.ts`), /music_sponsoredReplayNote:\s*"[^"]+"/);
  }
  assert.match(read("locales/musicEn.ts"), /Manual replays do not affect/);
  assert.doesNotMatch(src, /recordNaturalSongCompletion/);
  assert.doesNotMatch(src, /appendSponsoredAdHistory/);
});

test("foreground break shows Sponsored badge, View product CTA, Music paused", () => {
  const src = read("components/music/MusicSponsoredBreak.tsx");
  assert.match(src, /Sponsored/);
  assert.match(src, /View product/);
  assert.match(src, /Music paused/);
  assert.match(src, /music-sponsored-break/);
});

test("history helpers exposed for library screen", () => {
  const src = read("lib/musicAdBreak.ts");
  assert.match(src, /loadSponsoredAdHistory/);
  assert.match(src, /clearSponsoredAdHistory/);
  assert.match(src, /readUnseenSponsoredAdCount/);
  assert.match(src, /MUSIC_AD_HISTORY_KEY/);
});