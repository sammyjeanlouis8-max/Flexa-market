"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "app/restaurant/owner/identity.tsx"), "utf8");

test("restaurant identity always exposes upload form by default", () => {
  assert.match(src, /fetchKycStatus/);
  assert.match(src, /Default OFF so ID \+ selfie pickers are always visible/);
  assert.match(src, /setReuseKyc\(false\)/);
  assert.match(src, /restaurant-identity-upload-form/);
  assert.match(src, /showManual = !\(reuseKyc && canReuseKyc\)/);
  // Must not hide upload solely based on cached user.kycStatus.
  assert.doesNotMatch(src, /user\?\.kycStatus === "approved"/);
});

test("restaurant identity resolves rid and submits multipart photos", () => {
  assert.match(src, /fetchRestaurants\(\{ mine: true \}/);
  assert.match(src, /Missing restaurant/);
  assert.match(src, /new FormData\(\)/);
  assert.match(src, /fd\.append\("documentFront"/);
  assert.match(src, /fd\.append\("selfie"/);
  assert.match(src, /privacyAccepted/);
  assert.match(src, /presentPhotoSourceMenu/);
  assert.match(src, /driving_license/);
  assert.doesNotMatch(src, /Document front storage key/);
});
