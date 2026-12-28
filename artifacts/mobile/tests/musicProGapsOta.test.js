"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const apiRoot = path.join(root, "..", "api-server");
const readApi = (rel) => fs.readFileSync(path.join(apiRoot, rel), "utf8");

test("music register INSERT persists duration_seconds", () => {
  const src = readApi("src/routes/music.ts");
  assert.match(src, /duration_seconds, type, monetization_type/);
  assert.match(src, /durSql/);
});

test("native upload probes audio duration before register", () => {
  const src = read("app/music/upload.tsx");
  assert.match(src, /probeAudioDurationSeconds/);
  assert.match(src, /duration_seconds:\s*durationSeconds/);
  assert.match(src, /Audio\.Sound\.createAsync/);
});

test("musicPlayer reports impressions after ≥31s listen", () => {
  const src = read("lib/musicPlayer.ts");
  assert.match(src, /reportMusicImpression/);
  assert.match(src, /31_000/);
  assert.match(src, /setMusicSleepTimer/);
  assert.match(src, /sleepEndsAt/);
});

test("playlist detail supports owner reorder / remove / public toggle", () => {
  const src = read("app/music/playlist/[id].tsx");
  assert.match(src, /removeTrackFromMyPlaylist/);
  assert.match(src, /reorderMyPlaylistTracks/);
  assert.match(src, /playlist-owner-controls/);
  assert.match(src, /updateMyPlaylist/);
});

test("earnings uses artist/stats and profile links to it", () => {
  const earnings = read("app/music/earnings.tsx");
  const profile = read("app/music/profile.tsx");
  assert.match(earnings, /fetchArtistStats/);
  assert.doesNotMatch(earnings, /music\/activity/);
  assert.match(profile, /music-profile-earnings/);
  assert.match(profile, /\/music\/earnings/);
});

test("Now Playing exposes sleep timer and add-to-playlist", () => {
  const np = read("app/music/now-playing.tsx");
  assert.match(np, /music-sleep-timer/);
  assert.match(np, /music-add-to-playlist/);
  assert.match(np, /setMusicSleepTimer/);
  assert.match(np, /addTrackToMyPlaylist/);
});
