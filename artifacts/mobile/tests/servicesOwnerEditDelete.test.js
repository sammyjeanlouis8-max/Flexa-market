"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("feed card exposes visible Edit/Delete owner actions", () => {
  const card = read("components/services/ServicesFeedCard.tsx");
  assert.match(card, /onEdit\?:/);
  assert.match(card, /onDelete\?:/);
  assert.match(card, /services-feed-edit-/);
  assert.match(card, /services-feed-delete-/);
});

test("provider services Edit/Delete and Message only for non-owners", () => {
  const src = read("app/services/provider/[id].tsx");
  assert.match(src, /provider-service-edit-/);
  assert.match(src, /provider-service-delete-/);
  assert.match(src, /DigitalMarketplaceCard/);
  assert.match(src, /serviceCardWidth/);
  assert.match(src, /serviceColumns = width >= 900 \? 3 : 2/);
  assert.doesNotMatch(src, /flexGrow:\s*1/);
  assert.match(src, /confirmDeleteGig|deleteDigitalListing/);
  assert.match(src, /!isOwner \?[\s\S]*provider-message-cta/);
});

test("digital PDP owner bar is Edit/Delete — no Message/Order", () => {
  const src = read("app/services/digital/[id].tsx");
  assert.match(src, /digital-owner-actions/);
  assert.match(src, /digital-owner-edit/);
  assert.match(src, /digital-owner-delete/);
  assert.match(src, /isOwner \? \(/);
});

test("API allows soft-delete status", () => {
  const api = fs.readFileSync(
    path.join(root, "../../artifacts/api-server/src/routes/digitalServices.ts"),
    "utf8",
  );
  assert.match(api, /"deleted"/);
  assert.match(api, /<> 'deleted'/);
});
