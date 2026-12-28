// Regression guard: t() returns the KEY itself when a key is undefined
// (see context/LanguageContext.tsx), so `t("x") || "Fallback"` never falls back and
// users would see the raw key. Every literal t("key") used in app/ must be defined.
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "tests") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("i18n keys", () => {
  it("every literal t('key') used in app/ is defined outside app/", () => {
    const defined = new Set();
    for (const f of walk(root)) {
      if (f.startsWith(path.join(root, "app") + path.sep)) continue;
      const s = fs.readFileSync(f, "utf8");
      for (const m of s.matchAll(/["']?([A-Za-z0-9_.]+)["']?\s*:/g)) defined.add(m[1]);
    }
    const missing = new Map();
    for (const f of walk(path.join(root, "app"))) {
      const s = fs.readFileSync(f, "utf8");
      for (const m of s.matchAll(/\bt\(\s*["']([A-Za-z0-9_]+)["']\s*[,)]/g)) {
        const k = m[1];
        if (k.endsWith("_") || defined.has(k)) continue;
        if (!missing.has(k)) missing.set(k, path.relative(root, f));
      }
    }
    assert.deepEqual([...missing.entries()], []);
  });
});
