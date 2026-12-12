"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const SCREEN_KEYS = [
  "services_servicesManage",
  "services_brandLine",
  "services_serviceImageHelp",
  "services_durationMin",
  "services_deliveryDaysLabel",
  "services_durationLabel",
  "services_minutesShort",
  "services_active",
  "services_inactive",
];

const OWNER_KEYS = [
  "ownerManage_edit",
  "ownerManage_photos",
  "ownerManage_deactivate",
  "ownerManage_unpublish",
  "ownerManage_delete",
  "ownerManage_activate",
  "ownerManage_publish",
];

test("OwnerManageBar uses localized ownerManage_* labels", () => {
  const src = read("components/owner/OwnerManageBar.tsx");
  assert.match(src, /useLanguage/);
  assert.match(src, /ownerManage_edit/);
  assert.match(src, /ownerManage_photos/);
  assert.doesNotMatch(src, /LABELS\[a\.key\]/);
});

test("center-services shows field labels and translated status", () => {
  const src = read("app/services/center-services.tsx");
  assert.match(src, /services_deliveryDaysLabel/);
  assert.match(src, /services_durationLabel/);
  assert.match(src, /services_active/);
  assert.match(src, /services_inactive/);
  assert.match(src, /services_minutesShort/);
  assert.doesNotMatch(src, /\{svc\.status\}/);
  assert.doesNotMatch(src, /text: "Delete"/);
  assert.doesNotMatch(src, /\["fixed", "Fixed"\]/);
});

test("Services manage pro copy exists in EN/FR/HT/ES", () => {
  for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
    const src = read(`locales/${loc}.ts`);
    for (const key of [...SCREEN_KEYS, ...OWNER_KEYS]) {
      assert.match(src, new RegExp(`${key}\\s*:`), `${loc} missing ${key}`);
    }
    assert.doesNotMatch(src, /services_servicesManage:\s*"Services Manage"/);
    assert.doesNotMatch(src, /services_serviceImageHelp:\s*"Service photo required\."/);
  }
});
