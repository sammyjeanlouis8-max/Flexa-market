"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function localeKeys(src) {
  const keys = new Set();
  for (const m of src.matchAll(/^\s*(?:\"([^\"]+)\"|'([^']+)'|([A-Za-z0-9_]+))\s*:/gm)) {
    keys.add(m[1] || m[2] || m[3]);
  }
  return keys;
}

const localeFiles = [
  "locales/wholesaleEn.ts",
  "locales/wholesaleHt.ts",
  "locales/wholesaleFr.ts",
  "locales/wholesaleEs.ts",
];

test("wholesale locale packs stay in key parity across en/ht/fr/es", () => {
  const packs = localeFiles.map((rel) => ({ rel, keys: localeKeys(read(rel)) }));
  const base = packs[0].keys;
  assert.ok(base.size >= 400, `expected 400+ wholesale keys, got ${base.size}`);
  for (const pack of packs.slice(1)) {
    const missing = [...base].filter((k) => !pack.keys.has(k)).sort();
    const extra = [...pack.keys].filter((k) => !base.has(k)).sort();
    assert.deepEqual(missing, [], `${pack.rel} missing keys`);
    assert.deepEqual(extra, [], `${pack.rel} extra keys`);
  }
});

test("wholesale screens do not hard-code French chrome fallbacks", () => {
  const files = [
    "components/wholesale/WholesaleShell.tsx",
    "app/wholesale/index.tsx",
    "app/wholesale/warehouses.tsx",
    "components/wholesale/alibaba/AlibabaChrome.tsx",
  ].filter((rel) => fs.existsSync(path.join(root, rel)));

  const banned = /\b(Accueil|Produits|Fournisseurs|Fabricants|Messagerie|Commandes|Compte|Filtres|Réessayer|Mondial|Tous)\b/;
  for (const rel of files) {
    const src = read(rel);
    // Allow French only inside locale string values via t("...") lookups — ban raw UI literals.
    for (const line of src.split("\n")) {
      if (/^\s*\/\//.test(line) || /\/\*/.test(line)) continue;
      if (banned.test(line) && !/t\(|tx\(|labelKey:|\/\*/.test(line)) {
        assert.fail(`${rel} still hard-codes French UI: ${line.trim()}`);
      }
      if (/fallback:\s*"(Accueil|Produits|Fabricants|Commandes|Compte|Mondial)"/.test(line)) {
        assert.fail(`${rel} French fallback: ${line.trim()}`);
      }
      if (/defaultValue:\s*"(Accueil|Produits|Tous|Messagerie|Commandes|Compte)"/.test(line)) {
        assert.fail(`${rel} French defaultValue: ${line.trim()}`);
      }
      if (/ \|\| "(Accueil|Produits|Fournisseurs|Filtres|Réessayer|Tous|Mondial|Pays)"/.test(line)) {
        assert.fail(`${rel} French || fallback: ${line.trim()}`);
      }
    }
  }
});

test("WholesaleShell titles use t() instead of English string literals", () => {
  const appRoot = path.join(root, "app/wholesale");
  const offenders = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full);
      else if (name.endsWith(".tsx")) {
        const src = fs.readFileSync(full, "utf8");
        if (/<WholesaleShell[^>]*title="[A-Za-z]/.test(src.replace(/\n/g, " "))) {
          offenders.push(path.relative(root, full));
        }
      }
    }
  };
  walk(appRoot);
  assert.deepEqual(offenders, [], `hard-coded WholesaleShell titles: ${offenders.join(", ")}`);
});

test("critical wholesale chrome keys exist in every locale", () => {
  const required = [
    "wholesale_tabHome",
    "wholesale_tabLocal",
    "wholesale_tabChat",
    "wholesale_tabOrders",
    "wholesale_tabAccount",
    "wholesale.home.products",
    "wholesale.home.suppliers",
    "wholesale.home.global",
    "wholesale_manufacturersTitle",
    "wholesale_titleHelp",
    "wholesale_titleFeatured",
    "wholesale_titleSellerProfile",
  ];
  for (const rel of localeFiles) {
    const keys = localeKeys(read(rel));
    for (const key of required) {
      assert.ok(keys.has(key), `${rel} missing ${key}`);
    }
  }
});
