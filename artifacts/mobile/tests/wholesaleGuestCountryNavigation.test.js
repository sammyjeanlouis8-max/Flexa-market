"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
test("guest Wholesale country link exposes a safe public catalog exit", () => {
  const src = read("app/wholesale/country/[code].tsx");
  assert.match(src, /if \(!token\) \{\s*setLoading\(false\)/);
  assert.match(src, /if \(!token\) \{[\s\S]*?testID="wholesale-country-open-catalog"[\s\S]*?router\.replace\("\/wholesale"\)/);
  assert.match(src, /Ouvri katalòg Angro a/);
  assert.match(src, /country: accountCountry/);
});
