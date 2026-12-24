"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
test("Auto Parts displays bundled navigation after taxonomy failure without skipping scoped product search", () => {
  const src = read("app/autoparts/categories.tsx");
  assert.match(src, /useState<AutopartsCategory\[\] \| null>\(null\)/);
  assert.match(src, /categories !== null[\s\S]*?: order/);
  assert.match(src, /catch \(cause: any\) \{[\s\S]*?setCategoryError[\s\S]*?if \(!hasQuery\)[\s\S]*?fetchAutopartsSearch\(searchParams\(0\)/);
  assert.match(src, /testID="autoparts-category-retry"/);
  assert.match(src, /loading && categories === null && !categoryError[\s\S]*? : header/);
  assert.match(src, /country: browseCountry \|\| undefined/);
});
