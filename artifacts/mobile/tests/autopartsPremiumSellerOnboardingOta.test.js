"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("premium register wizard is 5 steps with progress, hideTabs, draft resume", () => {
  const register = read("app/autoparts/register.tsx");
  assert.match(register, /TOTAL_STEPS\s*=\s*5/);
  assert.match(register, /hideTabs/);
  assert.match(register, /hideCartActions/);
  assert.match(register, /progress=\{\{\s*step:\s*draft\.step,\s*total:\s*TOTAL_STEPS\s*\}\}/);
  assert.match(register, /DRAFT_KEY|flexa_autoparts_store_registration_draft/);
  assert.match(register, /AsyncStorage/);
  assert.match(register, /KeyboardAvoidingView/);
  assert.match(register, /NativePhotoField/);
  assert.match(register, /autoparts-register-cover/);
  assert.match(register, /autoparts-register-logo/);
  assert.match(register, /autoparts-register-gallery/);
  assert.match(register, /useCurrentLocation|expo-location/);
  assert.match(register, /updateMyAutopartsStore/);
  assert.match(register, /submitMyAutopartsStore/);
  assert.match(register, /SUPPORTED_COUNTRIES/);
  assert.doesNotMatch(register, /country:\s*"Haiti"/);
  assert.equal(/from\s+["']react-native-webview["']|<\s*WebView\b/.test(register), false);
});

test("wizard covers store info, location, specialization, verification, review", () => {
  const register = read("app/autoparts/register.tsx");
  assert.match(register, /autoparts_stepStoreInfo|Store information/);
  assert.match(register, /autoparts_stepLocation|Store location/);
  assert.match(register, /autoparts_stepSpecialization|Automotive specialization/);
  assert.match(register, /autoparts_stepVerification|Seller verification/);
  assert.match(register, /autoparts_stepReview|Review and submit/);
  assert.match(register, /AUTOPARTS_SPECIALTIES/);
  assert.match(register, /AUTOPARTS_VEHICLE_BRANDS/);
  assert.match(register, /AUTOPARTS_PARTS_CONDITIONS/);
  assert.match(register, /privacyConsent/);
  assert.match(register, /termsAccepted/);
  assert.match(register, /\/autoparts\/verification/);
});

test("seller catalog defines required specialty and business type slugs", () => {
  const catalog = read("lib/autopartsSellerCatalog.ts");
  for (const slug of [
    "engine",
    "transmission",
    "braking",
    "suspension",
    "electrical",
    "batteries",
    "tires-wheels",
    "body",
    "filters-lubricants",
    "accessories",
    "motorcycle",
    "heavy-duty",
  ]) {
    assert.match(catalog, new RegExp(`slug:\\s*"${slug}"`));
  }
  for (const id of [
    "individual_seller",
    "parts_shop",
    "distributor",
    "importer",
    "authorized_dealer",
  ]) {
    assert.match(catalog, new RegExp(`id:\\s*"${id}"`));
  }
});

test("status screen documents registration lifecycle states", () => {
  const status = read("app/autoparts/status.tsx");
  for (const s of [
    "draft",
    "submitted",
    "under_review",
    "additional_info_required",
    "approved",
    "rejected",
  ]) {
    assert.match(status, new RegExp(s));
  }
});

test("seller center exposes Add Product prominently plus core merchant tools", () => {
  const center = read("app/autoparts/center.tsx");
  assert.match(center, /autoparts_addProduct|Add Product/);
  assert.match(center, /tilePrimary/);
  assert.match(center, /autoparts\/add-product/);
  assert.match(center, /inventory/);
  assert.match(center, /messages|Customer Messages/);
  assert.match(center, /subscription|Subscription/);
  assert.match(center, /Barcode|QR|AI-assisted|photo search/i);
});

test("mobile API client supports update + submit + launch subscription note", () => {
  const api = read("lib/autopartsApi.ts");
  assert.match(api, /export async function updateMyAutopartsStore/);
  assert.match(api, /export async function submitMyAutopartsStore/);
  assert.match(api, /export async function fetchAutopartsLaunch/);
  assert.match(api, /specialties\?:/);
  assert.match(api, /subscriptionTrialStartedAt\?:/);
});

test("OTA: no new native modules required for onboarding wizard", () => {
  const pkg = read("package.json");
  assert.match(pkg, /"expo-image-picker"/);
  assert.match(pkg, /"expo-location"/);
  assert.match(pkg, /"expo-camera"/);
  assert.doesNotMatch(pkg, /react-native-maps/);
  assert.doesNotMatch(pkg, /react-native-document-picker/);
});

test("Home exposes a single accessible store registration CTA directly after search", () => {
  const home = read("app/autoparts/index.tsx");
  const search = home.indexOf("{/* Search */}");
  const register = home.indexOf('testID="auto-index-d848e8cf"');
  const scan = home.indexOf("{/* Photo + unified Scan Code */}");
  const vehicle = home.indexOf("{/* Shop by Vehicle */}");
  const nearby = home.indexOf("{/* Nearby stores */}");
  assert.ok(search >= 0 && search < register && register < scan && scan < vehicle && vehicle < nearby);
  assert.equal((home.match(/testID="auto-index-d848e8cf"/g) || []).length, 1);
  const cta = home.slice(register, home.indexOf("</Pressable>", register));
  assert.match(cta, /accessibilityRole="button"/);
  assert.ok(cta.includes('router.push("/autoparts/register" as any)'));
});
