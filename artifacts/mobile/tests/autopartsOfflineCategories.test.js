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

test("Offline Auto Parts labels cover every tile and retain API translations", async () => {
  const { categoryName } = await import("../lib/autopartsCategoryNames.ts");
  const catalog = read("lib/autopartsCategoriesCatalog.ts");
  const slugs = Array.from(catalog.matchAll(/\{ slug: "([^"]+)", homeOrder:/g), m => m[1]);
  assert.equal(slugs.length, 20);
  for (const slug of slugs) {
    for (const language of ["ht", "fr", "es"]) {
      assert.ok(categoryName(undefined, slug, language, "").trim(), slug + "/" + language);
    }
  }
  assert.equal(categoryName(undefined, "braking", "ht", "Brakes"), "Fren");
  assert.equal(categoryName({nameHt: "Fren ak disk"}, "braking", "ht", "Brakes"), "Fren ak disk");
  assert.equal(categoryName({nameEs: "  "}, "filters", "es", "Filters"), "Filtros");
  assert.equal(categoryName({nameEn: "New"}, "new", "fr", "new"), "New");
  assert.equal(categoryName(undefined, "braking", "en", "Brakes"), "Brakes");
});
