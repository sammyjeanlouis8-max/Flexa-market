import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { autopartsEn, autopartsFr, autopartsHt, autopartsEs } from "./autopartsLocales.ts";
import {
  sellerVerificationEn,
  sellerVerificationFr,
  sellerVerificationHt,
  sellerVerificationEs,
} from "./sellerVerificationLocales.ts";

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, "..");
const read = (p: string) => readFileSync(resolve(src, p), "utf8");

const autopartsFiles = [
  ...readdirSync(resolve(src, "pages/autoparts")).filter((f) => f.endsWith(".tsx")).map((f) => `pages/autoparts/${f}`),
  ...readdirSync(resolve(src, "components/autoparts")).filter((f) => f.endsWith(".tsx")).map((f) => `components/autoparts/${f}`),
  "lib/autopartsCategoriesCatalog.ts",
];

function usedKeys(prefix: string, files: string[]): string[] {
  const re = new RegExp(`["'\`]${prefix}\\.([A-Za-z0-9_]+)["'\`]`, "g");
  const keys = new Set<string>();
  for (const f of files) for (const m of read(f).matchAll(re)) keys.add(m[1]);
  return [...keys].sort();
}

describe("Auto Parts translation keys are defined in every shipped locale", () => {
  const locales = { en: autopartsEn, fr: autopartsFr, ht: autopartsHt, es: autopartsEs };
  const keys = usedKeys("autoparts", autopartsFiles);

  it("finds the keys the pages actually use (guards against a broken scan)", () => {
    assert.ok(keys.length > 30, `only found ${keys.length} keys`);
    for (const k of ["catBraking", "cart", "cartEmpty", "yearFrom"]) assert.ok(keys.includes(k), k);
  });

  for (const [name, locale] of Object.entries(locales)) {
    it(`autoparts.* — ${name}`, () => {
      const missing = keys.filter((k) => !(k in locale));
      assert.deepEqual(missing, [], `missing in ${name}: ${missing.join(", ")}`);
    });
  }

  it("new translations are not just English copies in fr / ht / es", () => {
    for (const k of ["catBraking", "cartEmpty", "yearFrom", "catTires"]) {
      for (const l of [autopartsFr, autopartsHt, autopartsEs]) assert.notEqual(l[k], autopartsEn[k], k);
    }
  });
});

describe("seller verification + nav keys used by Auto Parts", () => {
  const sv = { en: sellerVerificationEn, fr: sellerVerificationFr, ht: sellerVerificationHt, es: sellerVerificationEs };
  const keys = usedKeys("sellerVerification", ["components/seller/SellerIdentityForm.tsx"]);

  for (const [name, locale] of Object.entries(sv)) {
    it(`sellerVerification.* — ${name}`, () => {
      const missing = keys.filter((k) => !(k in locale));
      assert.deepEqual(missing, [], `missing in ${name}: ${missing.join(", ")}`);
    });
  }

  for (const lc of ["en", "fr", "ht", "es"]) {
    it(`nav.notifications — ${lc}`, () => {
      const text = read(`i18n/locales/${lc}.ts`);
      const nav = text.slice(text.indexOf("\n  nav: {"));
      const block = nav.slice(0, nav.indexOf("\n  },"));
      assert.match(block, /\n    notifications: "/);
    });
  }
});

describe("Compatibility page requires sign-in (was showing a raw 'Unauthorized')", () => {
  it("is wrapped in AutopartsPageGate requireAuth", () => {
    assert.match(read("pages/autoparts/Compatibility.tsx"), /<AutopartsPageGate requireAuth>/);
  });
});
