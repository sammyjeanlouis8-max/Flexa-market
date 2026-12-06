"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("autoparts registration uses NativePhotoField (no WebView) for cover/logo/gallery", () => {
  const register = read("app/autoparts/register.tsx");
  assert.match(register, /NativePhotoField/);
  assert.match(register, /autoparts-register-cover/);
  assert.match(register, /autoparts-register-logo/);
  assert.match(register, /autoparts-register-gallery/);
  assert.match(register, /aspect=\{\[16,\s*9\]\}/);
  assert.match(register, /aspect=\{\[1,\s*1\]\}/);
  assert.match(register, /variant="wide"/);
  assert.match(register, /variant="circle"/);
  assert.match(register, /AsyncStorage/);
  assert.match(register, /DRAFT_KEY|flexa_autoparts_store_registration_draft/);
  assert.match(register, /useCurrentLocation|expo-location/);
  assert.match(register, /streetAddress|email|hours|docsPrivateKeys|termsAccepted/);
  assert.match(register, /updateMyAutopartsStore|submitMyAutopartsStore/);
  assert.equal(/from\s+["']react-native-webview["']|<\s*WebView\b/.test(register), false);
  assert.equal(/input\s+type=["']file["']|<input\b/.test(register), false);
});

test("autoparts public store screens display cover, logo, and gallery", () => {
  const detail = read("app/autoparts/[id].tsx");
  const stores = read("app/autoparts/stores.tsx");
  assert.match(detail, /coverUrl/);
  assert.match(detail, /logoUrl/);
  assert.match(detail, /photos/);
  assert.match(detail, /autoparts-store-cover/);
  assert.match(detail, /autoparts-store-logo/);
  assert.match(detail, /autoparts-store-gallery/);
  assert.match(stores, /logoUrl/);
  assert.match(stores, /borderRadius:\s*26|circular|logoWrap/);
});

test("NativePhotoField supports circle and wide variants for store branding", () => {
  const field = read("components/media/NativePhotoField.tsx");
  assert.match(field, /variant\?:\s*"default"\s*\|\s*"circle"\s*\|\s*"wide"/);
  assert.match(field, /thumbCircle|addCircle/);
  assert.match(field, /thumbWide|addWide|aspectRatio:\s*16\s*\/\s*9/);
});

test("i18n includes autoparts registration media keys in en/ht/fr/es", () => {
  const locales = ["locales/extraEn.ts", "locales/extraHt.ts", "locales/extraFr.ts", "locales/extraEs.ts"].map(read);
  for (const key of [
    "autoparts_coverPhoto",
    "autoparts_storeLogo",
    "autoparts_storeGallery",
    "autoparts_useCurrentLocation",
    "autoparts_businessLicenseOptional",
    "autoparts_editStore",
  ]) {
    const hits = locales.filter((src) => new RegExp(`${key}\\s*:`).test(src)).length;
    assert.ok(hits >= 4, `${key} should appear in en/ht/fr/es extras (found ${hits})`);
  }
});
