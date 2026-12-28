"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const screen = fs.readFileSync(path.join(root, "app/my-boosts.tsx"), "utf8");
const lang = fs.readFileSync(path.join(root, "context/LanguageContext.tsx"), "utf8");

function loadLocale(file) {
  const src = fs.readFileSync(path.join(root, "locales", file), "utf8");
  const match = src.match(/export const BOOST_\w+\s*:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*\});/);
  assert.ok(match, `could not parse ${file}`);
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${match[1]});`)();
}

const REQUIRED = [
  "boost_flexaBoost",
  "boost_availableBudget",
  "boost_statistics",
  "boost_tabAll",
  "boost_tabActive",
  "boost_tabFinished",
  "boost_performances",
  "boost_impressions",
  "boost_clicks",
  "boost_myCampaigns",
  "boost_create",
  "boost_statusFinished",
  "boost_statusActive",
  "boost_budget",
  "boost_spent",
  "boost_remaining",
  "boost_manage",
];

test("Boost dashboard locales cover visible keys in En/Fr/Ht/Es", () => {
  for (const file of ["boostEn.ts", "boostFr.ts", "boostHt.ts", "boostEs.ts"]) {
    const dict = loadLocale(file);
    for (const key of REQUIRED) {
      assert.ok(dict[key], `${file} missing ${key}`);
      assert.notEqual(dict[key], key, `${file} leaves raw key for ${key}`);
      assert.ok(!String(dict[key]).startsWith("boost_"), `${file} still looks like a key: ${key}`);
    }
  }
});

test("LanguageContext merges BOOST_* dictionaries", () => {
  assert.match(lang, /from "@\/locales\/boostEn"/);
  assert.match(lang, /Object\.assign\(T\.en,\s*BOOST_EN\)/);
  assert.match(lang, /Object\.assign\(T\.ht,\s*BOOST_HT\)/);
  assert.match(lang, /Object\.assign\(T\.fr,\s*BOOST_FR\)/);
  assert.match(lang, /Object\.assign\(T\.es,\s*BOOST_ES\)/);
});

test("my-boosts uses tx helper so missing keys never render raw", () => {
  assert.match(screen, /const tx = \(key: string, fallback: string\)/);
  assert.match(screen, /tx\("boost_flexaBoost"/);
  assert.match(screen, /tx\("boost_availableBudget"/);
  assert.doesNotMatch(screen, /t\("boost_flexaBoost"\)\s*\|\|/);
});
