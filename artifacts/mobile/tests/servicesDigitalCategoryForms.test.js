"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("digital form profiles map categories to field sets", () => {
  const src = read("lib/servicesDigitalFormProfiles.ts");
  assert.match(src, /logo-design/);
  assert.match(src, /website-development/);
  assert.match(src, /video-editing/);
  assert.match(src, /digital-marketing/);
  assert.match(src, /writing/);
  assert.match(src, /virtual-assistant/);
  assert.match(src, /digitalFormConfigForSlug/);
});

test("Add Service digital flow requires category and adapts fields", () => {
  const src = read("app/services/center-services.tsx");
  assert.match(src, /services-digital-category-picker/);
  assert.match(src, /services_digitalCategoryRequired/);
  assert.match(src, /digitalFormConfigForSlug/);
  assert.match(src, /services-digital-formats/);
  assert.match(src, /services-digital-tech/);
  assert.match(src, /services-digital-wordcount/);
  assert.match(src, /services-digital-video-length/);
  assert.match(src, /services-digital-campaign-days/);
  assert.match(src, /services-digital-session-minutes/);
  assert.match(src, /categoryId/);
});

test("digital category form i18n keys exist in EN/FR/HT/ES", () => {
  const keys = [
    "services_digitalCategoryLabel",
    "services_digitalHintDesign",
    "services_digitalHintDev",
    "services_digitalHintVideo",
    "services_digitalHintMarketing",
    "services_digitalHintWriting",
    "services_digitalHintSupport",
    "services_formatsLabel",
    "services_sessionMinutesLabel",
  ];
  for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
    const src = read(`locales/${loc}.ts`);
    for (const key of keys) {
      assert.match(src, new RegExp(`${key}\\s*:`), `${loc} missing ${key}`);
    }
  }
});
