"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("owner PDP actions use compact classic toolbar sizing (OTA)", () => {
  const src = read("components/listing/PremiumListingDetail.tsx");
  assert.match(src, /listing-owner-panel/);
  assert.match(src, /ownerGhostBtn/);
  assert.match(src, /minHeight:\s*34/);
  assert.match(src, /borderRadius:\s*8/);
  assert.match(src, /fontSize:\s*12/);
  assert.doesNotMatch(src, /minHeight:\s*56/);
  assert.doesNotMatch(src, /ownerTitle:.*fontSize:\s*26/);
  assert.match(src, /size=\{13\}/);
  assert.match(src, />Edit</);
  assert.match(src, />Stats</);
});
