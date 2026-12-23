const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const screen = fs.readFileSync(path.resolve(__dirname, "../app/wholesale/country/[code].tsx"), "utf8");

test("guest country links have a localized exit to the public catalog, never a pending authenticated list", () => {
  assert.doesNotMatch(screen, /if\s*\(!token\)\s*return;/);
  assert.match(screen, /scope\.kind === "catalog"\s*\?\s*\(\s*<CountryCatalog/);
  assert.match(screen, /<Link href="\/wholesale"/);
  const { countryScope, countryCopy } = require("../lib/wholesaleCountry.ts");
  for (const code of ["HT", "1", "%", "__ALL__"]) {
    assert.deepEqual(countryScope(null, "HT", code, true), { kind: "guest" });
  }
  for (const field of ["title", "guest", "missing", "restricted", "empty", "failure", "open"]) {
    const labels = ["ht", "fr", "en", "es"].map(lang => countryCopy(lang)[field]);
    assert.ok(labels.every(Boolean));
    assert.equal(new Set(labels).size, 4);
  }
});

test("a country link cannot widen the account scope or retain a previous user's products", () => {
  const { countryScope } = require("../lib/wholesaleCountry.ts");
  assert.equal(countryScope("session", "", "US", true).kind, "missing");
  assert.equal(countryScope("session", "__ALL__", "US", true).kind, "missing");
  assert.equal(countryScope("session", "HT", "US", false).kind, "restricted");
  assert.equal(countryScope("session", "HT", "%", false).kind, "restricted");
  for (const [code, admin] of [["ht", false], ["US", true], ["__ALL__", true]]) {
    const scope = countryScope("session", "HT", code, admin);
    assert.equal(scope.kind, "catalog");
    assert.equal(scope.country, "HT");
  }
  assert.match(screen, /key=\{JSON\.stringify\(\[user\?\.id, scope\.country, lang\]\)\}/);
  assert.match(screen, /fetchWholesaleProductsPage\(\s*\{ country, limit, offset: nextOffset \}/);
});
