"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("native PDP uses depot-country delivery examples + type-here cue", () => {
  const src = read("app/wholesale/products/[id].tsx");
  assert.match(src, /wholesaleDeliveryLocationExample/);
  assert.match(src, /wholesale_deliveryLocationTypeHere/);
  assert.match(src, /quoteAddressInput/);
  assert.doesNotMatch(
    src,
    /placeholder=\{\s*\n?\s*t\("wholesale_deliveryLocationExample"\)/,
  );
});

test("locale packs include type-here key", () => {
  for (const file of ["wholesaleEn.ts", "wholesaleFr.ts", "wholesaleHt.ts", "wholesaleEs.ts"]) {
    const src = read(`locales/${file}`);
    assert.match(src, /wholesale_deliveryLocationTypeHere:/);
    assert.match(src, /wholesale_deliveryLocationHint:/);
  }
});
