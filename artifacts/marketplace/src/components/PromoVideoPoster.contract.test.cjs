"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const src = fs.readFileSync(path.join(__dirname, "PromoVideoPoster.tsx"), "utf8");

test("PromoVideoPoster plays muted looping video while in view", () => {
  assert.match(src, /data-testid="home-promo-video-player"/);
  assert.match(src, /data-promo-autoplay/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /video\.muted = true/);
  assert.match(src, /\.play\(\)/);
  assert.match(src, /\bloop\b/);
  assert.match(src, /playsInline/);
});

test("PromoVideoPoster pauses when hidden or off-screen", () => {
  assert.match(src, /visibilitychange/);
  assert.match(src, /document\.hidden/);
  assert.match(src, /video\.pause\(\)/);
});
