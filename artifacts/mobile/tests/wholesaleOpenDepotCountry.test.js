"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("wholesale PDP/depot/store use staff browse country (not profile-only)", () => {
  for (const rel of [
    "app/wholesale/products/[id].tsx",
    "app/wholesale/warehouses/[id].tsx",
    "app/wholesale/stores/[id].tsx",
    "app/wholesale/recent.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /resolveStaffBrowseCountry/, `${rel} must use resolveStaffBrowseCountry`);
    assert.match(src, /browse\.allCountries/, `${rel} must honor All Countries`);
    assert.doesNotMatch(
      src,
      /country:\s*user\?\.country\s*\|\|\s*country/,
      `${rel} must not prefer profile country over market browse`,
    );
  }
});

test("wholesale Accueil already uses staff browse country", () => {
  const src = read("app/wholesale/index.tsx");
  assert.match(src, /resolveStaffBrowseCountry/);
  assert.match(src, /browse\.allCountries/);
});
