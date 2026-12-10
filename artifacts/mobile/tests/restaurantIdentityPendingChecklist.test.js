"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const owner = fs.readFileSync(path.join(root, "app/restaurant/owner.tsx"), "utf8");
const identity = fs.readFileSync(path.join(root, "app/restaurant/owner/identity.tsx"), "utf8");

test("owner checklist treats pending_review identity as complete for owner progress", () => {
  assert.match(owner, /identityStepState/);
  assert.match(owner, /pending_review/);
  assert.match(owner, /Identity under review/);
  assert.match(owner, /time-outline/);
});

test("identity screen shows pending panel instead of empty form after submit", () => {
  assert.match(identity, /restaurant-identity-status-panel/);
  assert.match(identity, /forceResubmit/);
  assert.match(identity, /restaurant_identityUnderReview/);
});
