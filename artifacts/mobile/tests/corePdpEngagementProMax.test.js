"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CoreCommentsSheet matches premium reference capabilities", () => {
  const sheet = read("components/listing/CoreCommentsSheet.tsx");
  assert.match(sheet, /QUICK_EMOJIS/);
  assert.match(sheet, /❤️/);
  assert.match(sheet, /Verified Buyer/);
  assert.match(sheet, /Write a comment/);
  assert.match(sheet, /patchListingComment/);
  assert.match(sheet, /likeListingComment/);
  assert.match(sheet, /Show more comments/);
  assert.match(sheet, /more-horizontal/);
  assert.match(sheet, /sendingLock/);
  assert.doesNotMatch(sheet, /style=\{\[styles\.delete/);
});

test("ProductEngagementBar uses CoreCommentsSheet", () => {
  const bar = read("components/listing/ProductEngagementBar.tsx");
  assert.match(bar, /CoreCommentsSheet/);
  assert.doesNotMatch(bar, /PromoVideoCommentsSheet/);
  assert.match(bar, /setListingReaction/);
});

test("videosApi maps isLikedByMe and supports edit/like/paging", () => {
  const api = read("lib/videosApi.ts");
  assert.match(api, /isLikedByMe/);
  assert.match(api, /fetchListingCommentsPage/);
  assert.match(api, /patchListingComment/);
  assert.match(api, /likeListingComment/);
  assert.match(api, /c\.isLikedByMe \?\? c\.isLiked/);
});

test("PremiumListingDetail has reference PDP structure", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(pdp, /pdp-buyer-protection/);
  assert.match(pdp, /pdp-info-rows/);
  assert.match(pdp, /View profile/);
  assert.match(pdp, /pdp-shipping-accordion/);
  assert.match(pdp, /pdp-returns-accordion/);
  assert.match(pdp, /ProductEngagementBar/);
  assert.match(pdp, /Add to cart|addToCart|onAddToCart/i);
});

test("Core-only scope — wholesale paths untouched by CoreCommentsSheet import graph", () => {
  const sheet = read("components/listing/CoreCommentsSheet.tsx");
  assert.doesNotMatch(sheet, /wholesale/);
  assert.doesNotMatch(sheet, /music\//);
});
