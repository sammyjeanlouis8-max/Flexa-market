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
  // Top chrome: transparent tabs over video (no white title block)
  assert.match(src, /<StatusBar barStyle="light-content"\s*\/>/);
  assert.doesNotMatch(src, /<StatusBar[^>]*(?:translucent|backgroundColor)/);
  assert.match(src, /styles\.chromeTop,\s*\{ paddingTop: insets\.top \}/);
  assert.match(src, /styles\.tabsCenter/);
  assert.match(src, /styles\.tabUnderline/);
  assert.equal(/styles\.brandTitle/.test(src), false);
  assert.equal(/styles\.brandRow/.test(src), false);
  assert.equal(/styles\.tabActive/.test(src), false);
  assert.match(src, /chromeTop:[\s\S]*?backgroundColor:\s*"transparent"/);
  // No bulky dual CTA chrome
  assert.equal(/styles\.ctaRow/.test(src), false);
  assert.equal(/styles\.messageBtn/.test(src), false);
  assert.equal(/styles\.viewBtn/.test(src), false);
  assert.equal(/presentFullscreenPlayer/.test(src), false);
  assert.equal(/formatDuration\(position\)/.test(src), false);
});

test("videos stack screen is edge-to-edge black (no default header)", () => {
  const layout = read("app/_layout.tsx");
  assert.match(layout, /name="videos"/);
  assert.match(layout, /headerShown:\s*false/);
  assert.match(layout, /contentStyle:\s*\{\s*backgroundColor:\s*"#000"\s*\}/);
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

test("promo feed stops audio when leaving the screen (back / blur)", () => {
  const src = read("app/videos.tsx");
  assert.match(src, /screenFocused/);
  assert.match(src, /setScreenFocused\(false\)/);
  assert.match(src, /active=\{screenFocused && index === activeIndex\}/);
  assert.match(src, /muted=\{muted \|\| !screenFocused\}/);
  assert.match(src, /unloadAsync/);
  assert.match(src, /useFocusEffect/);
  assert.match(src, /staysActiveInBackground:\s*false/);
});
