"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("servicesApi exposes street address search + resolve helpers", () => {
  const src = read("lib/servicesApi.ts");
  assert.match(src, /export async function searchServicesBusinessAddresses/);
  assert.match(src, /export async function resolveServicesBusinessAddress/);
  assert.match(src, /wholesale\/warehouses\/address-search/);
  assert.match(src, /wholesale\/warehouses\/address-resolve/);
});

test("services onboarding proposes address suggestions while typing", () => {
  const src = read("app/services/onboarding.tsx");
  assert.match(src, /searchServicesBusinessAddresses/);
  assert.match(src, /resolveServicesBusinessAddress/);
  assert.match(src, /services-onboarding-address-suggestions/);
  assert.match(src, /applyAddressSuggestion/);
  assert.match(src, /streetAddress\.trim\(\)\.length < 3|q\.length < 3/);
});
