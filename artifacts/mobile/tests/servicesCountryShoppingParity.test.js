"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native Services hub inherits Marketplace shopping country", () => {
  const hub = read("app/services/index.tsx");
  assert.match(hub, /useMarketplace/);
  assert.match(hub, /shoppingCountry/);
  assert.match(hub, /resolveStaffBrowseCountry\(\{ user, marketCountry: shoppingCountry \}\)/);
  assert.match(hub, /const country = browse.country/);
  assert.doesNotMatch(hub, /\|\| "HT"/);
  assert.match(hub, /mode === "local" && !country && !browse.allCountries[\s\S]*?setItems\(\[\]\)/);
});

test("native Services discover inherits Marketplace shopping country", () => {
  const discover = read("app/services/discover.tsx");
  assert.match(discover, /useMarketplace/);
  assert.match(discover, /browseCountry/);
  assert.match(discover, /country: browseCountry/);
});
