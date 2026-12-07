"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("tab bar applies bottom safe-area inset once (no hardcoded Android padding)", () => {
  const src = read("app/(tabs)/_layout.tsx");
  assert.match(src, /useBottomSafeInset/);
  assert.match(src, /safeAreaInsets=\{\{\s*bottom:\s*0\s*\}\}/);
  assert.doesNotMatch(src, /paddingBottom:\s*Platform\.OS\s*===\s*"ios"\s*\?\s*28\s*:\s*10/);
  assert.doesNotMatch(src, /height:\s*Platform\.OS\s*===\s*"ios"\s*\?\s*88\s*:\s*64/);
});

test("bottom nav matches WebView: Home · Categories · Messages · Music · My Account", () => {
  const src = read("app/(tabs)/_layout.tsx");
  assert.match(src, /t\("tabHome"\)/);
  assert.match(src, /t\("tabCategories"\)/);
  assert.match(src, /t\("tabMessages"\)/);
  assert.match(src, /t\("tabMusic"\)/);
  assert.match(src, /t\("tabAccount"\)/);
  assert.match(src, /name="music"/);
  assert.match(src, /Feather name="music"/);
  assert.match(src, /name="cart"[\s\S]*href:\s*null/);
  assert.match(src, /name="sell"[\s\S]*href:\s*null/);
});

test("green AppHeader + drawer shell are wired", () => {
  const header = read("components/shell/AppHeader.tsx");
  const drawer = read("components/shell/AppDrawer.tsx");
  const root = read("app/_layout.tsx");
  const home = read("app/(tabs)/index.tsx");
  assert.match(header, /flexaGreen/);
  assert.match(header, /nav-hamburger/);
  assert.match(header, /openDrawer/);
  assert.match(drawer, /premium-side-menu/);
  assert.match(root, /NavigationProvider/);
  assert.match(root, /<AppDrawer\s*\/>/);
  assert.match(home, /<AppHeader\s*\/>/);
});

test("AppHeader Android top inset uses safe-area dp without PixelRatio divide", () => {
  const header = read("components/shell/AppHeader.tsx");
  const helper = read("lib/androidHeaderInset.ts");
  assert.match(header, /resolveAndroidHeaderTopInset/);
  assert.doesNotMatch(header, /PixelRatio\.get\(/);
  assert.doesNotMatch(header, /statusPx\s*\/\s*PixelRatio/);
  assert.doesNotMatch(header, /StatusBar\.currentHeight[^;\n]*\/\s*PixelRatio/);
  assert.match(helper, /StatusBar\.currentHeight[\s\S]*density-independent/);
  assert.match(helper, /ANDROID_STATUS_BAR_FLOOR_DP/);
  assert.match(helper, /export function resolveAndroidHeaderTopInset/);
});

test("native home no longer requires Deliver to chrome (removed)", () => {
  // Keep suite green after home "Deliver to" removal; live data hooks remain.
  const home = read("app/(tabs)/index.tsx");
  assert.match(home, /Shop by Category/);
  assert.match(home, /fetchHomeStats/);
  assert.match(home, /useTabContentPaddingBottom/);
});

test("native home mirrors WebView sections with live data hooks", () => {
  const home = read("app/(tabs)/index.tsx");
  const drawer = read("components/shell/AppDrawer.tsx");
  const header = read("components/shell/AppHeader.tsx");
  assert.match(home, /Shop by Category/);
  assert.match(home, /Today/);
  // Admin View moved off Home into Flexa Control drawer (RBAC unchanged).
  assert.doesNotMatch(home, /home-admin-view/);
  assert.doesNotMatch(home, /mayAccessFlexaControl/);
  assert.match(drawer, /Flexa Control|drawer-admin/);
  assert.match(drawer, /mayAccessFlexaControl|isSuperAdmin|isAdmin/);
  // Premium compact chrome: no Profile in header; Sell chip + country chip on Home.
  assert.match(header, /showProfile\s*=\s*false/);
  assert.match(home, /home-country-chip/);
  assert.match(home, /home-sell-chip/);
  assert.doesNotMatch(home, /quickEntryRow/);
  // No secondary product rail under Sponsored; categories are classic compact chips.
  assert.doesNotMatch(home, /heroStrip|stripCard/);
  assert.match(home, /home-category-grid/);
  assert.match(home, /catTileIconWrap/);
  assert.match(home, /fetchHomeStats/);
  assert.match(home, /fetchCategories/);
  assert.match(home, /useTabContentPaddingBottom/);
  assert.match(home, /home-promo-banner/);
  assert.match(home, /Promotional Videos|home-promo-videos/);
});

test("tab content inset helper keeps last row above the tab bar", () => {
  const src = read("hooks/useTabContentInsets.ts");
  assert.match(src, /TAB_BAR_CONTENT_HEIGHT/);
  assert.match(src, /useTabContentPaddingBottom/);
  assert.match(src, /useBottomSafeInset/);
  assert.match(src, /initialWindowMetrics/);
});

test("config plugin enables adaptive Android launcher layout", () => {
  const plugin = read("plugins/withAndroidAdaptiveLayout.js");
  assert.match(plugin, /applyAdaptiveLayout|ensureEdgeToEdgeMainActivity/);
  assert.match(plugin, /withAndroidManifest|withDangerousMod/);
  assert.match(plugin, /resizeableActivity|setDecorFitsSystemWindows/);
});
