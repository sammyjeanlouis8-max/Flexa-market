"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const repoRoot = path.join(root, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Add Studio onboarding uses single createBeautyBusiness call, country quick-chips, KeyboardAvoidingView, and draft reset", () => {
  const src = read("app/beauty/onboarding.tsx");
  assert.match(src, /KeyboardAvoidingView/);
  assert.match(src, /STUDIO_COUNTRIES/);
  assert.match(src, /defaultCurrencyForCountry/);
  assert.match(src, /beauty-onboarding-reset-draft/);
  assert.match(src, /<Feather name="check"/);
  assert.doesNotMatch(src, /updateMyBeautyBusiness\(/);
  assert.doesNotMatch(src, /createBeautyProfessional\(/);
});

test("Add Model wizard guards missing businessId, supports multi-category styles, and avoids raw i18n keys", () => {
  const src = read("app/beauty/center-add-model.tsx");
  assert.match(src, /validBusinessId/);
  assert.match(src, /beauty-add-model-missing-business/);
  assert.match(src, /stylesForPrimaryCategories/);
  assert.match(src, /KeyboardAvoidingView/);
  assert.match(src, /validateStep/);
  assert.match(src, /tx\(barbershopCategoryLabelKey/);
  assert.match(src, /tx\(barbershopSubcategoryLabelKey/);
  assert.match(src, /formatBeautyStyleSlugLabel/);
  assert.doesNotMatch(src, /\{t\(barbershopCategoryLabelKey/);
  assert.doesNotMatch(src, /\{t\(barbershopSubcategoryLabelKey/);
});

test("All non-barbershop Beauty service style IDs have translations in en/fr/ht/es", () => {
  const catalogSrc = read("lib/beautyServiceStylesCatalog.ts");
  const ids = [...catalogSrc.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);
  const uniqueIds = [...new Set(ids)];
  assert.ok(uniqueIds.includes("salon-cuts"));
  assert.ok(uniqueIds.includes("manicure"));
  assert.ok(uniqueIds.includes("makeup-looks"));
  assert.ok(uniqueIds.includes("lash-extensions"));

  for (const localeFile of [
    "locales/beautyBarbershopEn.ts",
    "locales/beautyBarbershopFr.ts",
    "locales/beautyBarbershopHt.ts",
    "locales/beautyBarbershopEs.ts",
  ]) {
    const content = read(localeFile);
    for (const id of uniqueIds) {
      assert.match(content, new RegExp(`beauty_barberCat_${id}`), `${localeFile} missing beauty_barberCat_${id}`);
    }
    for (const reqKey of [
      "beauty_modelPhotoRequired",
      "beauty_modelNameRequired",
      "beauty_missingBusiness",
      "beauty_deleteStaffConfirm",
      "beauty_deletePortfolioConfirm",
    ]) {
      assert.match(content, new RegExp(reqKey), `${localeFile} missing ${reqKey}`);
    }
  }
});

test("Beauty locales contain zero placeholder strings in extra en/fr/ht/es", () => {
  const badValues = [
    "Onboarding Title",
    "Onboarding Titre",
    "Onboarding Tit",
    "Onboarding Título",
    "Center Subtitle",
    "Centre Subtitle",
    "Sant Subtitle",
    "Centro Subtitle",
    "Discover Title",
    "Découvrir Titre",
    "Dekouvri Tit",
    "Descubrir Título",
    "Supprimer model?",
    "Efase model?",
    "Eliminar model?",
    "Tounen to Séduire Beauty",
    "Non Personnel",
    "Non Anplwaye",
  ];
  for (const localeFile of [
    "locales/extraEn.ts",
    "locales/extraFr.ts",
    "locales/extraHt.ts",
    "locales/extraEs.ts",
  ]) {
    const content = read(localeFile);
    for (const bad of badValues) {
      const escaped = bad.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`beauty_[a-zA-Z0-9_]+:\\s*"${escaped}"`);
      assert.doesNotMatch(content, rx, `${localeFile} still contains placeholder beauty value "${bad}"`);
    }
  }
});

test("center-staff edits existing pro via PATCH instead of duplicating, and all management screens wrap forms in KeyboardAvoidingView", () => {
  const staff = read("app/beauty/center-staff.tsx");
  assert.match(staff, /editingProId/);
  assert.match(staff, /updateBeautyProfessional/);
  assert.match(staff, /beauty_deleteStaffConfirm/);
  assert.match(staff, /KeyboardAvoidingView/);

  for (const rel of [
    "app/beauty/center-services.tsx",
    "app/beauty/center-portfolio.tsx",
    "app/beauty/center-settings.tsx",
    "app/beauty/center-reviews.tsx",
  ]) {
    assert.match(read(rel), /KeyboardAvoidingView/, `${rel} should use KeyboardAvoidingView`);
  }
  assert.match(read("app/beauty/center-portfolio.tsx"), /Alert\.alert/);
});

test("Beauty browse screens read search params and load owner categories from backend", () => {
  const discover = read("app/beauty/discover.tsx");
  assert.match(discover, /useLocalSearchParams/);
  assert.match(discover, /resolveBeautyBrowseCountry/);
  assert.match(read("app/beauty/c/[slug].tsx"), /resolveBeautyBrowseCountry/);
  assert.match(read("app/beauty/map.tsx"), /resolveBeautyBrowseCountry/);
  assert.doesNotMatch(discover, /resolveStaffBrowseCountry/);
  assert.match(read("components/beauty/BeautyCountryPicker.tsx"), /"United States"/);

  const apiBeauty = fs.readFileSync(
    path.join(repoRoot, "artifacts/api-server/src/routes/beauty.ts"),
    "utf8",
  );
  assert.match(apiBeauty, /\.\.\.shapeOwnerBusiness\(biz\),\s*categories/s);
});
