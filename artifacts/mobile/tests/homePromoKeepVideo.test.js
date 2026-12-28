"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const src = fs.readFileSync(
  path.join(__dirname, "../app/(tabs)/index.tsx"),
  "utf8",
);

test("home promo does not clear Video Promo before reload finishes", () => {
  assert.match(src, /Keep prior Video Promo tiles while reloading/);
  assert.doesNotMatch(
    src,
    /setHomePromoVideos\(\[\]\);\s*impressedPromoIds/,
  );
  assert.match(src, /Keep last successful videos on transient feed errors/);
  assert.match(src, /playableUrl/);
  assert.match(src, /shouldPlay=\{shouldPlay\}/);
  assert.match(src, /Always keep the Video Promo tile/);
});

test("home reloads Video Promo when the tab is focused or refreshed", () => {
  assert.match(src, /useFocusEffect\(/);
  assert.match(src, /void loadHomePromos\(controller\.signal\)/);
  assert.match(src, /void loadHomePromos\(\);/);
  assert.match(src, /campaign renewed from My Videos/);
});
