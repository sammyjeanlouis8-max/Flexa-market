"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("owner PDP actions use compact emerald toolbar sizing (OTA)", () => {
  const src = read("components/listing/PremiumListingDetail.tsx");
  assert.match(src, /listing-owner-panel/);
  assert.match(src, /ownerGhostBtn/);
  assert.match(src, /minHeight:\s*44/);
  assert.match(src, /borderRadius:\s*10/);
  assert.match(src, /fontSize:\s*13/);
  assert.match(src, /flexaEmeraldLight/);
  assert.match(src, /size=\{18\}/);
  assert.doesNotMatch(src, /minHeight:\s*56/);
  assert.doesNotMatch(src, /ownerTitle:.*fontSize:\s*26/);
  assert.doesNotMatch(src, /#2F1B68/);
  assert.match(src, /Edit/);
  assert.match(src, /Stats/);
  assert.match(src, /listing-owner-edit/);
  assert.match(src, /listing-owner-boost/);
  assert.match(src, /listing-owner-hide/);
  assert.match(src, /listing-owner-delete/);
  assert.match(src, /listing-owner-stats/);
  assert.match(src, /sell-edit/);
  assert.match(src, /setListingVisibility/);
  assert.match(src, /deleteListing/);
  assert.match(src, /fetchSellerAnalytics/);
});

test("web owner panel mirrors compact emerald toolbar", () => {
  const web = fs.readFileSync(
    path.join(root, "..", "marketplace", "src", "pages", "ListingDetail.tsx"),
    "utf8",
  );
  assert.match(web, /listing-owner-panel/);
  assert.match(web, /#ECFDF5/);
  assert.match(web, /min-h-\[44px\]/);
  assert.match(web, /button-edit-listing/);
  assert.match(web, /button-boost-listing/);
  assert.match(web, /button-delete-listing/);
  assert.match(web, /button-owner-stats/);
});
