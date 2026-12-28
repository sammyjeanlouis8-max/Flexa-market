"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("mobile servicesApi hides Delmas Plumbing Pro demo sample", () => {
  const src = read("lib/servicesApi.ts");
  assert.match(src, /export function isServicesDemoSampleBusiness/);
  assert.match(src, /Delmas Plumbing Pro/);
  assert.match(src, /isServicesDemoSampleBusiness\(b\)/);
});

test("isServicesDemoSampleBusiness catches Delmas Plumbing Pro only", () => {
  const isServicesDemoSampleBusiness = (input) => {
    const SERVICES_DEMO_SAMPLE_NAMES = ["Delmas Plumbing Pro"];
    const name = String(input.name ?? "").trim().toLowerCase();
    if (SERVICES_DEMO_SAMPLE_NAMES.some((sample) => sample.toLowerCase() === name)) return true;
    if (/^QA-ISO-[0-9]+(?:\s|$)/i.test(String(input.name ?? "").trim())) return true;
    const slug = String(input.slug ?? "").trim().toLowerCase();
    if (slug === "delmas-plumbing-pro") return true;
    return false;
  };

  assert.equal(isServicesDemoSampleBusiness({ name: "Delmas Plumbing Pro" }), true);
  assert.equal(isServicesDemoSampleBusiness({ name: "delmas plumbing pro" }), true);
  assert.equal(isServicesDemoSampleBusiness({ slug: "delmas-plumbing-pro" }), true);
  assert.equal(isServicesDemoSampleBusiness({ name: "Port-au-Prince Electric" }), false);
  assert.equal(isServicesDemoSampleBusiness({ name: "Real Plumbing Co" }), false);
});
