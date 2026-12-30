"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("purchase step previews a product photo or a playable promotional video", () => {
  const src = read("app/boost-video.tsx");
  const start = src.indexOf('step === "purchase" ?');
  const purchaseBlock = src.slice(start, src.indexOf("promoDraftTitle", start));
  assert.match(purchaseBlock, /boost-purchase-preview/);
  assert.match(purchaseBlock, /boost-purchase-video/);
  assert.match(purchaseBlock, /useNativeControls/);
  assert.match(purchaseBlock, /boost-purchase-photo/);
  assert.match(purchaseBlock, /previewVideo \?/);
  assert.match(purchaseBlock, /previewPhoto \?/);
  assert.match(src, /resolveMediaUrl\(r\.images\?\.\[0\]\)/);
  assert.match(src, /boost-configure-video/);
  assert.match(src, /boost-configure-photo/);
  assert.match(src, /listingThumb/);
  assert.match(src, /includeListingVideo: true/);
  assert.match(src, /listingVideo \|\| await uploadLocalVideo\(\)/);
  assert.match(src, /reuseListingVideo: true/);
  assert.match(src, /playPreview = previewFocused && appActive/);
  assert.match(purchaseBlock, /shouldPlay=\{playPreview\}/);
});

test("purchase preview labels exist in every boost language", () => {
  for (const language of ["En", "Fr", "Ht", "Es"]) {
    const source = read("locales/boost" + language + ".ts");
    assert.match(source, /videoDraft_photoPreview:/);
    assert.match(source, /videoDraft_videoPreview:/);
  }
});
