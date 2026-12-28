"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const REQUIRED_KEYS = [
  "services_priceFixed",
  "services_priceStarting",
  "services_priceQuote",
  "services_priceHourly",
  "services_priceModel",
  "services_priceNA",
  "services_deliveryMode",
  "services_onSite",
  "services_atBusiness",
  "services_bothLocations",
  "services_onQuote",
  "services_remote",
  "services_completed",
  "services_myBusiness",
  "services_identityVerified",
  "services_noServices",
];

test("add-service screen uses stable price/delivery i18n keys", () => {
  const src = read("app/services/center-services.tsx");
  assert.match(src, /services_priceModel/);
  assert.match(src, /services_deliveryMode/);
  assert.match(src, /services_priceFixed/);
  assert.match(src, /services_onSite/);
  assert.match(src, /services_priceNA/);
  assert.doesNotMatch(src, /services_priceN\/A/);
});

test("Services add-service i18n keys exist in EN/FR/HT/ES", () => {
  for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
    const src = read(`locales/${loc}.ts`);
    for (const key of REQUIRED_KEYS) {
      assert.match(src, new RegExp(`${key}\\s*:`), `${loc} missing ${key}`);
    }
    assert.doesNotMatch(src, /services_priceN\/A/);
  }
});
