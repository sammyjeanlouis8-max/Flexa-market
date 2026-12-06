"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("services onboarding excludes Beauty business types", () => {
  const onboarding = read("app/services/onboarding.tsx");
  const types = read("lib/servicesBusinessTypes.ts");
  for (const bad of [
    "barbershop",
    "independent_barber",
    "mobile_barber",
    "services_studio",
    "independent_beauty",
    "mobile_beauty",
  ]) {
    assert.equal(onboarding.includes(`"${bad}"`), false, `onboarding must not offer ${bad}`);
  }
  assert.match(types, /service_company/);
  assert.match(types, /independent_professional/);
  assert.match(types, /SERVICES_FORBIDDEN_BEAUTY_TYPES/);
  assert.match(onboarding, /SERVICES_BUSINESS_TYPE_DEFS/);
  assert.match(onboarding, /SERVICES_LOCAL_CATEGORIES/);
  assert.match(onboarding, /SERVICES_DIGITAL_CATEGORIES/);
  assert.match(onboarding, /TOTAL_STEPS = 5/);
  assert.match(onboarding, /AsyncStorage/);
  assert.match(onboarding, /hideTabs/);
});

test("onboarding title/subtitle are real copy, not placeholders", () => {
  const en = read("locales/extraEn.ts");
  assert.match(en, /services_onboardingTitle:\s*"Become a Service Provider"/);
  assert.match(en, /Create your professional profile/);
  assert.equal(en.includes('services_onboardingTitle: "Onboarding Title"'), false);
});

test("services logo label is not beauty-specific", () => {
  const en = read("locales/extraEn.ts");
  assert.match(en, /services_logo:\s*"Business logo \/ profile photo"/);
  assert.equal(/services_logo:\s*"[^"]*barbershop/i.test(en), false);
});
