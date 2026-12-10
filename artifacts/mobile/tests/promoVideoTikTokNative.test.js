"use strict";

/**
 * Native promo feed must stay TikTok-compact (green accents only).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("promo videos feed is full-bleed TikTok layout", () => {
  const src = read("app/videos.tsx");
  assert.match(src, /ResizeMode\.COVER/);
  assert.match(src, /feedHeight = Math\.max\(480, winH\)/);
  assert.match(src, /styles\.chromeTop/);
  assert.match(src, /styles\.chromeBottom/);
  assert.match(src, /styles\.shopPill/);
  assert.match(src, /styles\.disc/);
  assert.match(src, /savePromoVideo|unsavePromoVideo/);
  assert.match(src, /promo-save-/);
  // No bulky dual CTA chrome
  assert.equal(/styles\.ctaRow/.test(src), false);
  assert.equal(/styles\.messageBtn/.test(src), false);
  assert.equal(/styles\.viewBtn/.test(src), false);
  assert.equal(/presentFullscreenPlayer/.test(src), false);
  assert.equal(/formatDuration\(position\)/.test(src), false);
});

test("promo bottom nav is dark TikTok bar with green accents", () => {
  const src = read("components/videos/PromoVideosBottomNav.tsx");
  assert.match(src, /rgba\(0,0,0,0\.72\)/);
  assert.match(src, /colors\.flexaGreen/);
  assert.equal(/backgroundColor:\s*"#FFFFFF"/.test(src), false);
});

test("videosApi exposes TikTok save endpoints", () => {
  const api = read("lib/videosApi.ts");
  assert.match(api, /\/video-saves\/\$\{listingId\}/);
  assert.match(api, /export async function savePromoVideo/);
  assert.match(api, /export async function unsavePromoVideo/);
});
