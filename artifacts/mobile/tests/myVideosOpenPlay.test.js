"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("opening a campaign video from My Videos starts playback", () => {
  const screen = read("app/my-videos.tsx");
  const watch = read("app/videos/watch.tsx");
  assert.match(screen, /label: tr\("Open video"\)/);
  assert.match(screen, /autoplay: "1"/);
  assert.equal(screen.includes('autoplay: "0"'), false);
  assert.match(watch, /shouldPlay=\{playing\}/);
  assert.match(watch, /testID="promo-play-toggle"/);
  assert.match(watch, /playAsync/);
});
