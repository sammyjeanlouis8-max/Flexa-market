"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const repoRoot = path.join(root, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native contactOnly mirrors shared marketplace policy slugs", () => {
  const native = read("lib/contactOnly.ts");
  const shared = fs.readFileSync(
    path.join(repoRoot, "lib/marketplace-policy/contact-only.mjs"),
    "utf8",
  );
  for (const slug of ["cars", "car-rentals", "houses-for-sale", "houses-for-rent"]) {
    assert.match(native, new RegExp(`"${slug}"`));
    assert.match(shared, new RegExp(`"${slug}"`));
  }
  assert.match(native, /isContactOnlyListing/);
  assert.match(shared, /isContactOnlyListing/);
});

test("PremiumListingDetail gates purchase CTAs for contact-only + OOS", () => {
  const src = read("components/listing/PremiumListingDetail.tsx");
  assert.match(src, /isContactOnlyListing/);
  assert.match(src, /button-contact-only-chat/);
  assert.match(src, /pdp-out-of-stock/);
  assert.match(src, /!contactOnly/);
  assert.match(src, /listing-owner-panel/);
  assert.doesNotMatch(
    src.slice(src.indexOf("button-contact-only-chat"), src.indexOf("button-contact-only-chat") + 800),
    /pdp-add-to-cart/,
  );
});

test("search browse restore module + tab wiring exist", () => {
  const state = read("lib/searchBrowseState.ts");
  const search = read("app/(tabs)/search.tsx");
  assert.match(state, /saveSearchBrowseState/);
  assert.match(state, /peekSearchBrowseState/);
  assert.match(search, /saveSearchBrowseState/);
  assert.match(search, /useFocusEffect/);
  assert.match(search, /scrollToOffset/);
  assert.match(search, /numColumns=\{categoryColumns\}/);
  assert.match(search, /getGridMetrics/);
});
