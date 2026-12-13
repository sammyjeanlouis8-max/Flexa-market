"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Haiti deliveries screen is Pro Max list + detail offer UI", () => {
  const screen = read("app/delivery/deliveries.tsx");
  assert.equal(screen.includes("Redirect href=\"/driver-dashboard\""), false);
  assert.equal(/react-native-webview|<\s*WebView\b/.test(screen), false);
  assert.equal(/react-native-maps|<\s*MapView\b/.test(screen), false);
  assert.match(screen, /preview=satellite/);
  assert.match(screen, /deliveryCopy/);
  assert.match(screen, /driver-accept-/);
  assert.match(screen, /\/delivery\/.*\/decline|\/decline/);
  assert.match(screen, /\/delivery\/available/);
  assert.equal(screen.includes("feed.deliveries.slice(0, 1)"), false);
  assert.equal(/deliveries\.slice\(\s*0\s*,\s*1\s*\)/.test(screen), false);
  assert.match(screen, /mapHeight/);
  assert.match(screen, /attribution/);
  assert.match(screen, /workZones|pickZone|zoneOpen/);
  assert.match(screen, /MIN_TOUCH|minHeight/);
  assert.match(screen, /showCart=\{false\}/);
  assert.match(screen, /showBell=\{false\}/);
  assert.match(screen, /livrezon-available-pro/);
  assert.match(screen, /routeRail|dotPickup|dotDrop/);
  assert.match(screen, /adminBanner/);
  assert.match(screen, /mapFallbackCta/);
  assert.match(screen, /expo-image/);
  assert.match(screen, /contentFit="cover"/);
  assert.match(screen, /offersCount|offersLabel/);
  assert.match(screen, /filterBtn|t\.filter/);
  assert.match(screen, /swipeAccept|swipeTrack|PanResponder/);
  assert.match(screen, /OfferCard|openOffer/);
  assert.match(screen, /staticMapUri|mapsApiKey|directionsUrl/);
  assert.match(screen, /Glise|swipeAccept/);
  assert.match(screen, /showProfile=\{false\}/);
});

test("available deliveries Pro Max layout is not the satellite shell", () => {
  const screen = read("app/delivery/deliveries.tsx");
  assert.equal(screen.includes('maxWidth: "58%"'), false);
  assert.equal(screen.includes("Map unavailable"), false);
  assert.equal(/borderRadius:\s*999/.test(screen), false);
  assert.match(screen, /LinearGradient/);
  assert.match(screen, /adminRail/);
  assert.match(screen, /adminBannerText/);
  assert.equal(/adminBannerText:[\s\S]{0,240}numberOfLines/.test(screen), false);
  assert.match(screen, /tabIndicator/);
  assert.match(screen, /tabIconWellOn/);
  assert.match(screen, /stopCityDest/);
  assert.match(screen, /swipeFill/);
  assert.match(screen, /offerPrice/);
});

test("music mini players hide on Livrezon delivery routes", () => {
  const globalMini = read("components/music/GlobalMiniPlayer.tsx");
  const vinyl = read("components/music/MusicMiniPlayer.tsx");
  assert.match(globalMini, /isDeliveryOpsPath/);
  assert.match(vinyl, /isDeliveryOpsPath/);
  assert.match(globalMini, /pathname\.startsWith\("\/delivery\/"\)/);
});

test("deliveryCopy covers HT EN FR ES Pro Max keys without country in title", () => {
  const copy = read("lib/deliveryCopy.ts");
  assert.match(copy, /title:\s*"Livrezon disponib"/);
  assert.match(copy, /title:\s*"Available deliveries"/);
  assert.match(copy, /title:\s*"Livraisons disponibles"/);
  assert.match(copy, /title:\s*"Entregas disponibles"/);
  assert.match(copy, /offersCount:\s*"\{\{n\}\} òf"/);
  assert.match(copy, /filter:\s*"Filtre"/);
  assert.match(copy, /swipeAccept:\s*"Glise pou aksepte"/);
  assert.match(copy, /seeDetails:\s*"Gade detay yo"/);
  assert.match(copy, /badgeNew:\s*"Nouvo"/);
  assert.match(copy, /mapNote:\s*"Wout indikatif"/);
  assert.match(copy, /"Livrezon mwen"/);
  assert.match(copy, /"Istorik"/);
  assert.match(copy, /dropoff:\s*"Depoze"/);
  assert.match(copy, /adminPreview:\s*"Preview admin"/);
  assert.match(copy, /km:\s*"km"/);
  assert.match(copy, /minutes:\s*"min"/);
  assert.equal(/Haiti|Ayiti|Haïti/.test(copy), false);
  assert.match(copy, /if\s*\(!lang\)\s*return\s*copy\.ht/);
});

test("AppDrawer exposes one Haiti Livrezon link after Auto Parts", () => {
  const drawer = read("components/shell/AppDrawer.tsx");
  assert.match(drawer, /deliveryCopy\(lang\)\.title/);
  assert.match(drawer, /href:\s*"\/delivery\/deliveries"/);
  assert.match(drawer, /testID:\s*"drawer-deliveries"/);
  assert.match(drawer, /iconColor:\s*colors\.flexaGreen/);
  const autoIdx = drawer.indexOf("drawer-flexa-autoparts");
  const delivIdx = drawer.indexOf('testID: "drawer-deliveries"');
  const catIdx = drawer.indexOf("drawer-categories");
  assert.ok(autoIdx > 0 && delivIdx > autoIdx && catIdx > delivIdx);
  assert.equal(
    (drawer.match(/testID:\s*"drawer-deliveries"/g) || []).length,
    1,
    "exactly one drawer-deliveries entry",
  );
});

test("native deep link keeps /delivery/deliveries on native screen", () => {
  const map = read("lib/nativePath.ts");
  assert.match(map, /"\/delivery\/deliveries":\s*"\/delivery\/deliveries"/);
});

test("Haiti dashboard Available tab routes to satellite screen", () => {
  const dash = read("app/driver-dashboard.tsx");
  assert.match(dash, /country === "Haiti"/);
  assert.match(dash, /\/delivery\/deliveries/);
});

test("staff admins open Livrezon without driver application", () => {
  const screen = read("app/delivery/deliveries.tsx");
  assert.match(screen, /isStaffAdmin|isSuperAdmin/);
  assert.match(screen, /adminPreview|adminAcceptBlocked/);
  assert.match(screen, /activeDriver \|\| staff|staff/);
  const api = read("../api-server/src/routes/delivery.ts");
  assert.match(api, /isStaffAdmin/);
  assert.match(api, /Staff admins may preview Haiti satellite/);
});
