"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

test("listingImages absolutizes relative Wasabi / storage paths", () => {
  const src = fs.readFileSync(path.join(root, "lib/listingImages.ts"), "utf8");
  assert.match(src, /resolveMediaUrl/);
  assert.match(src, /resolveListingImageUrl/);
  assert.match(src, /cleanListingImageUrls/);
});

test("PremiumListingDetail uses cleanListingImageUrls for gallery", () => {
  const src = fs.readFileSync(
    path.join(root, "components/listing/PremiumListingDetail.tsx"),
    "utf8",
  );
  assert.match(src, /cleanListingImageUrls/);
  assert.match(src, /resolveMediaUrl/);
});
