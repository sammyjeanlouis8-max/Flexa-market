"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "app/restaurant/owner/identity.tsx"), "utf8");

test("restaurant identity defaults reuse only when Market KYC approved", () => {
  assert.match(src, /user\?\.kycStatus === "approved"/);
  assert.match(src, /setReuseKyc\(canReuseKyc\)/);
  assert.match(src, /Market KYC is not approved/);
  assert.match(src, /Upload your government ID front/);
});

test("restaurant identity submits multipart photos not storage-key text fields", () => {
  assert.match(src, /new FormData\(\)/);
  assert.match(src, /fd\.append\("documentFront"/);
  assert.match(src, /fd\.append\("selfie"/);
  assert.match(src, /privacyAccepted/);
  assert.match(src, /presentPhotoSourceMenu/);
  assert.match(src, /driving_license/);
  assert.doesNotMatch(src, /Document front storage key/);
  assert.doesNotMatch(src, /documentFrontKey: documentFrontKey/);
});
