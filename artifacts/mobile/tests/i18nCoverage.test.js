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
const lang = fs.readFileSync(path.join(root, "context/LanguageContext.tsx"), "utf8");
assert(lang.includes('from "@/locales/extraEn"') || lang.includes("from '@/locales/extraEn'"), "LanguageContext must import EXTRA_EN");
assert(lang.includes("Object.assign(T.en, EXTRA_EN)"), "LanguageContext must merge EXTRA_EN into T.en");

const required = [
  "services_hubTitle",
  "beauty_hubTitle",
  "restaurant_hubTitle",
  "autoparts_hubTitle",
  "nativePhoto_permCamera",
  "nativeVideo_permMic",
  "common_retry",
  "tabMessages",
];
for (const key of required) {
  assert(extra.includes(`${key}:`), `extraEn missing ${key}`);
}

// Spot-check: no empty values
assert(!/:\s*"\s*",/.test(extra), "extraEn has empty string values");

console.log("i18nCoverage.test.js OK");
