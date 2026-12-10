"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "app/restaurant/owner/identity.tsx"), "utf8");
const picker = fs.readFileSync(path.join(root, "lib/nativePhotoPicker.ts"), "utf8");
const owner = fs.readFileSync(path.join(root, "app/restaurant/owner.tsx"), "utf8");

test("restaurant identity always exposes upload form and hides submit until complete", () => {
  assert.match(src, /fetchKycStatus/);
  assert.match(src, /setReuseKyc\(false\)/);
  assert.match(src, /restaurant-identity-upload-form/);
  assert.match(src, /restaurant-identity-incomplete/);
  assert.match(src, /requiresBack = documentType !== "passport"/);
  assert.match(src, /submittingRef/);
  assert.match(src, /frontCamera: true/);
  assert.match(src, /cameraOnly: true/);
  assert.doesNotMatch(src, /user\?\.kycStatus === "approved"/);
  assert.match(src, /missing\.length > 0/);
});

test("restaurant identity resolves rid without auto-picking first of many", () => {
  assert.match(src, /list\.length === 1/);
  assert.match(src, /Multiple restaurants/);
  assert.match(src, /new FormData\(\)/);
  assert.match(src, /appendPhoto\("documentFront"/);
  assert.match(src, /appendPhoto\("selfie"/);
  assert.match(src, /privacyAccepted/);
  assert.match(src, /presentPhotoSourceMenu/);
  assert.match(src, /driving_license/);
  assert.doesNotMatch(src, /Content-Type.*multipart/);
});

test("owner Complete next step opens identity with exact rid params", () => {
  assert.match(owner, /pathname: "\/restaurant\/owner\/identity"/);
  assert.match(owner, /params: \{ rid: String\(restaurant\.id\)/);
  assert.match(owner, /openIdentity/);
  assert.match(owner, /restaurant-owner-pick-restaurant/);
});

test("native photo picker supports front camera without new native deps", () => {
  assert.match(picker, /frontCamera\?: boolean/);
  assert.match(picker, /CameraType\.front/);
  assert.match(picker, /cameraOnly/);
});
