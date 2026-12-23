/**
 * Ensure hub/media t() keys resolve to English (not raw keys).
 * Run: node artifacts/mobile/tests/i18nCoverage.test.js
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const extra = fs.readFileSync(path.join(root, "locales/extraEn.ts"), "utf8");
const extraHt = fs.readFileSync(path.join(root, "locales/extraHt.ts"), "utf8");
const extraFr = fs.readFileSync(path.join(root, "locales/extraFr.ts"), "utf8");
const extraEs = fs.readFileSync(path.join(root, "locales/extraEs.ts"), "utf8");
const lang = fs.readFileSync(path.join(root, "context/LanguageContext.tsx"), "utf8");
assert(lang.includes('from "@/locales/extraEn"') || lang.includes("from '@/locales/extraEn'"), "LanguageContext must import EXTRA_EN");
assert(lang.includes("Object.assign(T.en, EXTRA_EN)"), "LanguageContext must merge EXTRA_EN into T.en");
assert(lang.includes("Object.assign(T.ht, EXTRA_HT)"), "LanguageContext must merge EXTRA_HT");
assert(lang.includes("Object.assign(T.fr, EXTRA_FR)"), "LanguageContext must merge EXTRA_FR");
assert(lang.includes("Object.assign(T.es, EXTRA_ES)"), "LanguageContext must merge EXTRA_ES");

const required = [
  "services_hubTitle",
  "beauty_hubTitle",
  "restaurant_hubTitle",
  "autoparts_hubTitle",
  "nativePhoto_permCamera",
  "nativeVideo_permMic",
  "common_retry",
  "tabMessages",
  "auth_welcomeBack",
  "cart_emptyTitle",
  "inbox_title",
  "settings_browseMarket",
];
for (const key of required) {
  assert(extra.includes(`${key}:`), `extraEn missing ${key}`);
  assert(extraHt.includes(`${key}:`), `extraHt missing ${key}`);
  assert(extraFr.includes(`${key}:`), `extraFr missing ${key}`);
  assert(extraEs.includes(`${key}:`), `extraEs missing ${key}`);
}

const countKeys = (src) => (src.match(/^\s*[A-Za-z0-9_]+\s*:/gm) || []).length;
const enN = countKeys(extra);
const htN = countKeys(extraHt);
const frN = countKeys(extraFr);
const esN = countKeys(extraEs);
assert(enN >= 780, `expected >=780 EN keys, got ${enN}`);
assert(htN === enN, `HT key count ${htN} != EN ${enN}`);
assert(frN === enN, `FR key count ${frN} != EN ${enN}`);
assert(esN === enN, `ES key count ${esN} != EN ${enN}`);

// Spot-check: no empty values
assert(!/:\s*"\s*",/.test(extra), "extraEn has empty string values");
assert(!/:\s*"\s*",/.test(extraHt), "extraHt has empty string values");
assert(!/:\s*"\s*",/.test(extraFr), "extraFr has empty string values");
assert(!/:\s*"\s*",/.test(extraEs), "extraEs has empty string values");

console.log(`i18nCoverage.test.js OK (${enN} keys x en/ht/fr/es)`);
