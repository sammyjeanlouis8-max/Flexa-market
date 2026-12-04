"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));

test("shared picker is camera/gallery aware and skips Android library permission", () => {
  const picker = read("lib/nativePhotoPicker.ts");
  assert.match(picker, /cameraOnly/);
  assert.match(picker, /Choose Photo/);
  assert.match(picker, /presentVideoSourceMenu/);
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

test("Wholesale product/new/edit/warehouse/settings use NativePhotoField", () => {
  const neu = read("app/wholesale/seller/new.tsx");
  const edit = read("app/wholesale/seller/products/[id]/edit.tsx");
  const warehouse = read("app/wholesale/seller/warehouse.tsx");
  const settings = read("app/wholesale/seller/settings.tsx");
  for (const src of [neu, edit, warehouse, settings]) {
    assert.match(src, /NativePhotoField/);
    assert.equal(/from\s+["']expo-image-picker["']/.test(src), false);
    assert.equal(/input\s+type=["']file["']|<input\b/.test(src), false);
  }
  assert.match(neu, /wholesale-product-photos/);
  assert.match(warehouse, /wholesale-warehouse-photos/);
  assert.match(settings, /wholesale-settings-cover|wholesale-settings-logo/);
  assert.match(edit, /wholesale-edit-photos/);
});

test("Autoparts add-product + request + register use NativePhotoField; smart-scan uses shared helpers", () => {
  const add = read("app/autoparts/add-product.tsx");
  const request = read("app/autoparts/request.tsx");
  const register = read("app/autoparts/register.tsx");
  const scan = read("app/smart-scan.tsx");
  for (const src of [add, request, register]) {
    assert.match(src, /NativePhotoField/);
    assert.equal(/from\s+["']expo-image-picker["']/.test(src), false);
  }
  assert.match(scan, /pickFromGallery|captureFromCamera/);
  assert.equal(/from\s+["']expo-image-picker["']/.test(scan), false);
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
  assert.match(identity, /captureFromCamera/);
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


test("Market sell/profile/support/driver/music/IDV use shared picker (no direct ImagePicker)", () => {
  const paths = [
    "app/(tabs)/sell.tsx",
    "app/edit-profile.tsx",
    "app/support/[id].tsx",
    "app/driver-apply.tsx",
    "app/music/upload.tsx",
    "components/seller/SellerNativeVerification.tsx",
  ];
  for (const rel of paths) {
    const src = read(rel);
    assert.equal(/from\s+["']expo-image-picker["']/.test(src), false, rel);
  }
  assert.match(read("components/seller/SellerNativeVerification.tsx"), /cameraOnly:\s*true/);
  assert.match(read("lib/nativePhotoPicker.ts"), /presentVideoSourceMenu/);
  assert.match(read("lib/nativePhotoPicker.ts"), /videoOnly/);
  assert.ok(exists("components/media/NativeVideoField.tsx"));
  assert.ok(exists("components/media/SecureDocumentPicker.tsx"));
});

test("Android Photo Picker path never requests library permission on Android", () => {
  const picker = read("lib/nativePhotoPicker.ts");
  assert.match(picker, /Platform\.OS === ["']android["']/);
  assert.match(picker, /System Photo Picker/);
  assert.match(picker, /READ_MEDIA_/);
});
