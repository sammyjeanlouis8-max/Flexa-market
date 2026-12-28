"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const app = require("../app.json").expo;

test("release builds enable R8 minify + resource shrinking for DEX coverage", () => {
  const plugin = app.plugins.find((entry) => Array.isArray(entry) && entry[0] === "expo-build-properties");
  assert.equal(plugin[1].android.enableMinifyInReleaseBuilds, true);
  assert.equal(plugin[1].android.enableShrinkResourcesInReleaseBuilds, true);
});

test("ProGuard keeps Stripe, RevenueCat, Expo AV/Media3 and crash mapping attributes", () => {
  const plugin = app.plugins.find((entry) => Array.isArray(entry) && entry[0] === "expo-build-properties");
  const rules = plugin[1].android.extraProguardRules;
  assert.match(rules, /com\.stripe\.android/);
  assert.match(rules, /com\.revenuecat\.purchases/);
  assert.match(rules, /expo\.modules\.av/);
  assert.match(rules, /androidx\.media3/);
  assert.match(rules, /SourceFile,LineNumberTable/);
  // Avoid blanket keep of all React Native classes (would defeat shrinking %).
  assert.doesNotMatch(rules, /-keep class com\.facebook\.react\.\*\* \{ \*; \}/);
});

test("music native module is gated and FOREGROUND_SERVICE_MEDIA_PLAYBACK is not static", () => {
  assert.ok(app.plugins.includes("./plugins/withConditionalMusicNative.js"));
  assert.ok(!app.plugins.includes("./modules/flexa-music-now-playing/app.plugin.js"));
  assert.ok(!app.android.permissions.includes("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"));
  const pluginSrc = read("plugins/withConditionalMusicNative.js");
  assert.match(pluginSrc, /FLEXA_MUSIC_NATIVE/);
});

test("root layout installs memory hygiene and lazy-loads music player", () => {
  const layout = read("app/_layout.tsx");
  assert.match(layout, /startMemoryHygiene/);
  assert.match(layout, /import\("@\/lib\/musicPlayer"\)/);
  assert.match(layout, /MusicChrome/);
  assert.doesNotMatch(layout, /import \{ GlobalMiniPlayer \}/);
});

test("memoryHygiene clears expo-image memory cache on background", () => {
  const src = read("lib/memoryHygiene.ts");
  assert.match(src, /clearMemoryCache/);
  assert.match(src, /AppState/);
  assert.match(src, /Anonymous RSS/);
});

test("catalog virtualization defaults target Android clipped subviews", () => {
  const src = read("lib/listVirtualization.ts");
  assert.match(src, /removeClippedSubviews/);
  assert.match(src, /windowSize: 7/);
  assert.match(src, /maxToRenderPerBatch: 8/);
});

test("verified seller copy avoids government-seal language", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(pdp, /VERIFIED SELLER/);
  assert.doesNotMatch(pdp, /OFFICIAL STORE/);
});

test("Android package identity preserved for Play Console", () => {
  assert.equal(app.android.package, "com.flexamarket.app");
  assert.ok(Number(app.android.versionCode) >= 83);
});
