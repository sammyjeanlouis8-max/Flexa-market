"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const apiRoot = path.join(__dirname, "../../api-server");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const readApi = (rel) => fs.readFileSync(path.join(apiRoot, rel), "utf8");

test("digital create can publish for discovery (not draft-only)", () => {
  const api = readApi("src/routes/digitalServices.ts");
  assert.match(api, /status = "published"/);
  assert.match(api, /coverImage && title\.length >= 3/);
  const sell = read("app/services/digital/sell.tsx");
  assert.match(sell, /status:\s*"published"/);
  assert.match(sell, /services_publishDigitalGig|Publish for discovery/);
});

test("digital catalog links to My gigs and the hub renders the shared digital feed", () => {
  const index = read("app/services/digital/index.tsx");
  assert.match(index, /mine:\s*true/);
  assert.match(index, /digital-my-gigs/);
  assert.match(index, /services_myDigitalGigs/);
  assert.ok(index.includes("/services/digital/my-gigs"));
  const mine = read("app/services/digital/my-gigs.tsx");
  assert.match(mine, /fetchDigitalListings\(\{ mine: true/);
  const hub = read("app/services/index.tsx");
  assert.match(hub, /<DigitalServicesHomeContent/);
  assert.match(hub, /listings=\{digitalListings\}/);
  assert.match(index, /digital-open-my-gigs/);
  assert.match(read("app/services/digital/my-gigs.tsx"), /fetchDigitalListings\(\{ mine: true/);
});

test("draft owner can publish from detail", () => {
  const detail = read("app/services/digital/[id].tsx");
  assert.match(detail, /updateDigitalListing/);
  assert.match(detail, /digital-publish-gig/);
  assert.match(detail, /status:\s*"published"/);
});

test("empty nearby and no-digital copy are localized (not placeholder English)", () => {
  for (const file of ["locales/extraFr.ts", "locales/extraHt.ts", "locales/extraEs.ts"]) {
    const src = read(file);
    assert.doesNotMatch(src, /services_emptyNearbyTitle:\s*"Empty Nearby/);
    assert.doesNotMatch(src, /services_noDigitalListings:\s*"Non digital services/);
  }
});
