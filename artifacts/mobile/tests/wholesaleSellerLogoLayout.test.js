"use strict";

/**
 * Seller settings logo must not stack Change/Remove chips on the circle image.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("NativePhotoField keeps circle logo actions outside the avatar", () => {
  const src = read("components/media/NativePhotoField.tsx");
  assert.match(src, /circleBlock/);
  assert.match(src, /circleActions/);
  assert.match(src, /circleActionBtn/);
  assert.match(src, /isCircle/);
  // Change chip overlay is for wide/default only — not drawn on circle.
  assert.match(src, /showInlineChange = item\.status === "done" && max === 1 && !isCircle/);
});

test("wholesale seller settings uses circle logo + wide cover fields", () => {
  const src = read("app/wholesale/seller/settings.tsx");
  assert.match(src, /variant="circle"/);
  assert.match(src, /variant="wide"/);
  assert.match(src, /Company logo/);
  assert.match(src, /Company cover photo/);
  assert.match(src, /gap:\s*16/);
});
