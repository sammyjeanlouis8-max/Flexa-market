"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

test("categories product grid uses the same phone column count as home", () => {
  const search = fs.readFileSync(path.join(root, "app/(tabs)/search.tsx"), "utf8");
  const card = fs.readFileSync(path.join(root, "components/ListingCard.tsx"), "utf8");
  assert.match(search, /getGridMetrics\(windowWidth\)/);
  assert.match(search, /numColumns=\{categoryColumns\}/);
  assert.match(search, /width=\{categoryCardWidth\}/);
  assert.doesNotMatch(search, /numColumns=\{2\}/);
  assert.match(card, /width\?: number/);
});
