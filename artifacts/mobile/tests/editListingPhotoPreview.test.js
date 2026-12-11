"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("edit listing photo thumbnails resolve stored media paths before display", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../components/seller/ListingEditor.tsx"),
    "utf8",
  );
  assert.match(src, /resolveMediaUrl\(uri\)/);
  assert.match(src, /source=\{\{ uri: resolveMediaUrl\(uri\) \|\| uri \}\}/);
});
