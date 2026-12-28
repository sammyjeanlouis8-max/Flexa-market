"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const eng = fs.readFileSync(path.join(root, "lib/musicPlayer.ts"), "utf8");

test("user next/previous wrap the queue independently of repeat-all", () => {
  assert.match(eng, /wrap:\s*true/);
  assert.match(eng, /User \/ remote Next/);
  assert.match(eng, /User \/ remote Previous/);
  // Manual previous wraps to last track
  assert.match(eng, /if \(prev < 0\) prev = queue\.length - 1/);
  // Auto end still gated by repeat === "all" when wrap is false
  assert.match(eng, /if \(wrap \|\| repeat === "all"\)/);
});

test("full and mini players always call next/previous (not edge-disabled)", () => {
  const full = fs.readFileSync(path.join(root, "app/music/now-playing.tsx"), "utf8");
  const mini = fs.readFileSync(
    path.join(root, "components/music/GlobalMiniPlayer.tsx"),
    "utf8",
  );
  assert.match(full, /onPress=\{\(\) => void next\(\)\}/);
  assert.match(full, /onPress=\{\(\) => void previous\(\)\}/);
  assert.match(mini, /onPress=\{\(\) => void next\(\)\}/);
  assert.match(mini, /onPress=\{\(\) => void previous\(\)\}/);
  // Must not gate Next on being non-last in the UI
  assert.doesNotMatch(full, /disabled=\{[^}]*index/);
  assert.doesNotMatch(mini, /disabled=\{[^}]*index/);
});
