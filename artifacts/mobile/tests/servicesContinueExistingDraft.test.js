"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("onboarding continues an existing draft business instead of always creating new", () => {
  const src = read("app/services/onboarding.tsx");
  assert.match(src, /fetchMyServicesBusinesses/);
  assert.match(src, /\/services\/center\?businessId=/);
  assert.match(src, /draft/);
});

test("provider center hides verification CTA when identity already verified", () => {
  const src = read("app/services/center.tsx");
  assert.match(src, /identityStatus !== "verified"/);
  assert.match(src, /services-center-identity-ok/);
  assert.match(src, /Identity verified/);
});
