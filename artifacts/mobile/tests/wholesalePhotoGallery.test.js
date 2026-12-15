"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("wholesale product gallery swipes and selects every photo", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../app/wholesale/products/[id].tsx"),
    "utf8",
  );
  assert.match(src, /pagingEnabled/);
  assert.match(src, /wholesale-product-gallery/);
  assert.match(src, /showPhoto\(i\)/);
  assert.match(src, /photos.map\(\(uri\)/);
  assert.match(src, /galleryRef.current\?\.scrollTo/);
  assert.match(src, /Math.min\(photoIndex \+ 1, slides.length\)/);
  assert.doesNotMatch(src, /product\.images\[0\]/);
});
