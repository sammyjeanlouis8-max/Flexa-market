"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "app/restaurant/owner/identity.tsx"), "utf8");
const form = fs.readFileSync(
  path.join(root, "components/restaurant/RestaurantIdentityForm.tsx"),
  "utf8",
);
const picker = fs.readFileSync(path.join(root, "lib/nativePhotoPicker.ts"), "utf8");
const owner = fs.readFileSync(path.join(root, "app/restaurant/owner.tsx"), "utf8");

test("premium identity form has no storage-key fields", () => {
  assert.doesNotMatch(src, /Document front storage key/);
  assert.doesNotMatch(src, /Selfie storage key/);
  assert.doesNotMatch(form, /Document front storage key/);
  assert.doesNotMatch(form, /Selfie storage key/);
  assert.match(form, /RestaurantIdentityForm/);
  assert.match(form, /restaurant-identity-premium-form/);
  assert.match(form, /restaurant-identity-incomplete/);
  assert.match(form, /frontCamera/);
  assert.match(form, /cameraOnly/);
});

test("identity screen uses premium form + ownership rid", () => {
  assert.match(src, /RestaurantIdentityForm/);
  assert.match(src, /RestaurantShell/);
  assert.match(src, /list\.length === 1/);
  assert.match(src, /documentFront/);
  assert.match(src, /new FormData\(\)/);
  assert.doesNotMatch(src, /Content-Type.*multipart/);
});

test("owner Complete next step opens identity with exact rid params", () => {
  assert.match(owner, /pathname: "\/restaurant\/owner\/identity"/);
  assert.match(owner, /openIdentity/);
});

test("native photo picker supports front camera without new native deps", () => {
  assert.match(picker, /frontCamera\?: boolean/);
  assert.match(picker, /CameraType\.front/);
});
