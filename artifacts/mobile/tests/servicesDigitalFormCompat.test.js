"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const KEYS = [
  "services_digitalFormHint",
  "services_digitalFixedOnly",
  "services_digitalPhotoHelp",
  "services_includesLabel",
  "services_includesRequired",
  "services_deliveryDaysRequired",
  "services_revisionsLabel",
  "services_daysShort",
  "services_gigTitleLabel",
];

test("digital Add Service form hides local duration and requires digital fields", () => {
  const src = read("app/services/center-services.tsx");
  assert.match(src, /services-digital-form-hint/);
  assert.match(src, /services-digital-delivery-days/);
  assert.match(src, /services-digital-revisions/);
  assert.match(src, /services_includesRequired/);
  assert.match(src, /services_deliveryDaysRequired/);
  assert.match(src, /domainKind === "digital" \? "remote"/);
  assert.match(src, /domainKind === "local" \? \(/);
  assert.match(src, /services_digitalPhotoHelp/);
  assert.doesNotMatch(
    src,
    /domainKind === "digital"[\s\S]{0,80}services_durationLabel/,
  );
});

test("digital form i18n keys exist in EN/FR/HT/ES", () => {
  for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
    const src = read(`locales/${loc}.ts`);
    for (const key of KEYS) {
      assert.match(src, new RegExp(`${key}\\s*:`), `${loc} missing ${key}`);
    }
  }
});
