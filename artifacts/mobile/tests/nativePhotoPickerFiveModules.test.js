"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("shared picker is camera/gallery aware and skips Android library permission", () => {
  const picker = read("lib/nativePhotoPicker.ts");
  assert.match(picker, /cameraOnly/);
  assert.match(picker, /Choose from Photos/);
  assert.match(picker, /Platform\.OS === ["']ios["']/);
  assert.match(picker, /needsVideoAccess/);
  assert.equal(/input\s+type=["']file["']|<input\b/.test(picker), false);
  assert.match(picker, /presentPhotoSourceMenu/);
  assert.match(picker, /preparePhotoForUpload/);
});

test("NativePhotoField supports cover/logo labels and change action", () => {
  const field = read("components/media/NativePhotoField.tsx");
  assert.match(field, /nativePhoto_addCover|Add Cover Photo/);
  assert.match(field, /nativePhoto_addLogo|Add Logo/);
  assert.match(field, /nativePhoto_change|Change/);
  assert.match(field, /cameraOnly/);
});

test("Wholesale product forms and warehouse uploads use native pickers", () => {
  const neu = read("app/wholesale/seller/new.tsx");
  const edit = read("app/wholesale/seller/products/[id]/edit.tsx");
  const warehouse = read("app/wholesale/seller/warehouse.tsx");
  const settings = read("app/wholesale/seller/settings.tsx");
  for (const src of [neu, edit, settings]) {
    assert.match(src, /NativePhotoField/);
    assert.equal(/from\s+["']expo-image-picker["']/.test(src), false);
    assert.equal(/input\s+type=["']file["']|<input\b/.test(src), false);
  }
  assert.match(neu, /wholesale-product-photos/);
  assert.match(warehouse, /uploadWarehouseMedia\(token, type\)/);
  const picker = read("lib/warehouseImagePicker.ts");
  assert.match(picker, /launchImageLibraryAsync/);
  assert.match(picker, /uploadPickedPhoto\(/);
  assert.doesNotMatch(picker, /requestMediaLibraryPermissionsAsync/);
  assert.match(settings, /wholesale-settings-cover|wholesale-settings-logo/);
  assert.match(edit, /wholesale-edit-photos/);
});

test("Auto Parts forms use shared upload and scan pickers", () => {
  const add = read("app/autoparts/add-product.tsx");
  const request = read("app/autoparts/request.tsx");
  const register = read("app/autoparts/register.tsx");
  const scan = read("app/smart-scan.tsx");
  for (const src of [request, register]) {
    assert.match(src, /NativePhotoField/);
    assert.equal(/from\s+["']expo-image-picker["']/.test(src), false);
  }
  for (const src of [add, scan]) {
    assert.match(src, /pickAutoPartsPhotos\(/);
    assert.match(src, /captureAutoPartsPhoto\(/);
    assert.doesNotMatch(src, /ImagePicker\.launch/);
  }
  assert.match(request, /createAutopartsRequest\([\s\S]*?photos,/);
  assert.match(request, /disabled=\{busy \|\| photosBlocked\}/);
});

test("Restaurant + Beauty + Services owner media still use NativePhotoField", () => {
  for (const rel of [
    "app/restaurant/add.tsx",
    "app/restaurant/owner/dishes.tsx",
    "app/restaurant/owner/settings.tsx",
    "app/beauty/onboarding.tsx",
    "app/beauty/center-portfolio.tsx",
    "app/beauty/center-services.tsx",
    "app/beauty/center-staff.tsx",
    "app/services/onboarding.tsx",
    "app/services/center-portfolio.tsx",
    "app/services/center-services.tsx",
    "app/services/center-staff.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /NativePhotoField/, rel);
  }
});

test("KYC selfie is camera-only; restaurant identity uses multipart + camera selfie", () => {
  const kyc = read("app/kyc.tsx");
  const identity = read("app/restaurant/owner/identity.tsx");
  assert.match(kyc, /cameraOnly:\s*kind === ["']selfie["']/);
  assert.match(kyc, /presentPhotoSourceMenu/);
  const form = read("components/restaurant/RestaurantIdentityForm.tsx");
  assert.match(identity, /<RestaurantIdentityForm/);
  assert.match(form, /pickPhoto\(setSelfie, \{ cameraOnly: true, frontCamera: true/);
  assert.match(read("lib/nativePhotoPicker.ts"), /if \(options.cameraOnly\) \{\s*return captureFromCamera/);
  assert.match(identity, /FormData/);
  assert.match(identity, /documentFront/);
  assert.match(identity, /selfie/);
  assert.equal(/documentFrontKey|selfieKey/.test(identity) && /TextInput[\s\S]*selfieKey/.test(identity), false);
});

test("Android blocks broad storage permissions including MANAGE_EXTERNAL_STORAGE", () => {
  const app = JSON.parse(read("app.json"));
  const blocked = new Set(app.expo.android.blockedPermissions || []);
  for (const permission of [
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_MEDIA_VIDEO",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.MANAGE_EXTERNAL_STORAGE",
  ]) {
    assert.equal(blocked.has(permission), true, permission);
    assert.equal((app.expo.android.permissions || []).includes(permission), false);
  }
  const ios = app.expo.ios.infoPlist;
  assert.match(ios.NSCameraUsageDescription, /Wholesale|Services|Beauty|Restaurant|Autoparts/i);
  assert.match(ios.NSPhotoLibraryUsageDescription, /PHPicker|system photo picker/i);
});

test("i18n includes cover/logo/change keys in en/ht/fr/es", () => {
  const source = read("i18n/nativeScreens.ts");
  for (const key of ["nativePhoto_addCover", "nativePhoto_addLogo", "nativePhoto_change", "nativePhoto_addMany"]) {
    const matches = source.match(new RegExp(`${key}\\s*:`, "g")) || [];
    assert.ok(matches.length >= 4, `${key} should appear in en/ht/fr/es (found ${matches.length})`);
  }
});
