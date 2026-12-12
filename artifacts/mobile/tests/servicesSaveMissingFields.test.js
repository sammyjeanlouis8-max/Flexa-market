"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Add Service lists all missing fields instead of silent return", () => {
  const src = read("app/services/center-services.tsx");
  assert.match(src, /collectAddServiceMissing/);
  assert.match(src, /services-add-missing-banner/);
  assert.match(src, /services_missingFieldsTitle/);
  assert.match(src, /Alert\.alert/);
  assert.doesNotMatch(src, /if \(!token \|\| !name\.trim\(\)\) return;/);
});

test("missing-field i18n keys exist in EN/FR/HT/ES", () => {
  const keys = [
    "services_nameRequired",
    "services_missingFieldsTitle",
    "services_missingFieldsAlertTitle",
  ];
  for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
    const src = read(`locales/${loc}.ts`);
    for (const key of keys) {
      assert.match(src, new RegExp(`${key}\\s*:`), `${loc} missing ${key}`);
    }
  }
});
