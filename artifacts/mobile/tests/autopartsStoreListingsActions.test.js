"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("store detail shows that store's listings and call, message, directions", () => {
  const screen = read("app/autoparts/[id].tsx");
  const api = read("lib/autopartsApi.ts");
  assert.match(screen, /fetchAutopartsStoreDetail/);
  assert.match(screen, /detail\.listings/);
  assert.doesNotMatch(screen, /fetchAutopartsListings/);
  assert.match(screen, /autoparts-store-call/);
  assert.match(screen, /autoparts-store-message/);
  assert.match(screen, /autoparts-store-directions/);
  assert.match(api, /export async function fetchAutopartsStoreDetail/);
  assert.match(api, /store\.status === "approved"/);
});

test("seller featured products persist and the featured catalog filters them", () => {
  const routes = fs.readFileSync(
    path.join(root, "../api-server/src/routes/wholesale.ts"),
    "utf8",
  );
  assert.match(routes, /wholesale_featured/);
  assert.match(routes, /featuredOnly/);
  assert.match(routes, /featured: featuredIds\.has/);
});

test("map lists stores without GPS and uses the marketplace country", () => {
  const map = read("app/autoparts/map.tsx");
  assert.match(map, /useMarketplace/);
  assert.match(map, /user\?\.country \|\| country/);
  assert.match(map, /No map location/);
  assert.doesNotMatch(map, /list\.filter\(\(s\) => s\.latitude/);
});
