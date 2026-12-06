"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const pdp = fs.readFileSync(
  path.join(root, "components/listing/PremiumListingDetail.tsx"),
  "utf8",
);
const galleryNav = fs.readFileSync(path.join(root, "lib/galleryNav.ts"), "utf8");

test("galleryNav helpers clamp without wrap", () => {
  assert.match(galleryNav, /export function clampGalleryIndex/);
  assert.match(galleryNav, /export function stepGalleryIndex/);
  assert.match(galleryNav, /export function canStepGallery/);
});

test("PremiumListingDetail wires arrow presses above the pager", () => {
  assert.match(pdp, /from "@\/lib\/galleryNav"/);
  assert.match(pdp, /Pressable as GesturePressable/);
  assert.match(pdp, /styles\.mediaOverlay/);
  assert.match(pdp, /elevation:\s*20/);
  assert.match(pdp, /pointerEvents="box-none"/);
  assert.match(pdp, /testID="button-img-prev"/);
  assert.match(pdp, /testID="button-img-next"/);
  assert.match(pdp, /disabled=\{!canGoPrev\}/);
  assert.match(pdp, /disabled=\{!canGoNext\}/);
  assert.match(pdp, /thumbRailRef/);
  assert.match(pdp, /thumbScrollOffset/);
  assert.match(pdp, /pagerWidthRef/);
  assert.match(pdp, /scrollGalleryTo/);
  assert.match(pdp, /nestedScrollEnabled/);
  assert.match(pdp, /imageIndexRef/);
  // Must not wrap with modulo in stepGallery
  assert.doesNotMatch(
    pdp,
    /stepGallery[\s\S]{0,200}% media\.length/,
  );
});

test("PremiumListingDetail hides arrows when only one image via media.length > 1", () => {
  assert.match(pdp, /media\.length > 1 \? \(/);
});

test("gallery page width uses measured layout, not only winW", () => {
  assert.match(pdp, /onLayout/);
  assert.match(pdp, /pagerWidth \|\| winW/);
  assert.match(pdp, /nestedScrollEnabled/);
});
