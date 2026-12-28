"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "app/boost-video.tsx"), "utf8");
const i18n = fs.readFileSync(path.join(root, "i18n/nativeScreens.ts"), "utf8");

test("boost hides Aller à Mes annonces once a listing is already selected", () => {
  assert.match(src, /const hasListing = listingId !== null && Number\.isSafeInteger\(listingId\) && listingId > 0/);
  assert.match(src, /!hasListing \? \(/);
  assert.match(src, /boost_goListings/);
  assert.match(src, /boost_myCampaigns/);
  assert.match(src, /boost-selected-listing/);
  assert.match(src, /boost-change-listing/);
  // Go-to-listings CTA must be gated behind !hasListing
  const goBlock = src.slice(src.indexOf("!hasListing ?"), src.indexOf("boost-change-listing"));
  assert.match(goBlock, /boost_goListings/);
  assert.match(goBlock, /my-listings/);
  assert.doesNotMatch(goBlock, /boost_goListings[\s\S]*hasListing \?/);
});

test("boost change-listing copy exists in native screen packs", () => {
  assert.match(i18n, /boost_changeListing:\s*"Change listing"/);
  assert.match(i18n, /boost_changeListing:\s*"Changer d’annonce"/);
  assert.match(i18n, /boost_changeListing:\s*"Chanje lisaj"/);
  assert.match(i18n, /boost_changeListing:\s*"Cambiar anuncio"/);
});
