"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("restaurantApi filters QA-ISO fixtures from public lists", () => {
  const src = read("lib/restaurantApi.ts");
  assert.match(src, /QA-ISO-\[0-9\]\+/);
  assert.match(src, /params\.mine/);
});
