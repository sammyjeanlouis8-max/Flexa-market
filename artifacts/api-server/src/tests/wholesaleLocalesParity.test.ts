import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Parse wholesale locale object keys from marketplace source without importing
 * files outside api-server rootDir (avoids TS6059 in api-server tsc).
 */
function localeKeys(blockName: string): string[] {
  const file = path.join(
    __dirname,
    "../../../marketplace/src/i18n/wholesaleLocales.ts",
  );
  const src = fs.readFileSync(file, "utf8");
  const start = src.indexOf(`export const ${blockName}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const brace = src.indexOf("{", start);
  let depth = 0;
  let end = brace;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const body = src.slice(brace + 1, end);
  return [...body.matchAll(/^\s{2}([A-Za-z][A-Za-z0-9_]*)\s*:/gm)].map((m) => m[1]);
}

const CORE = [
  "tabCatalog",
  "tabSeller",
  "contactSeller",
  "adminTitle",
  "allCountries",
  "searchPlaceholder",
] as const;

describe("wholesale locale parity", () => {
  it("has no duplicate keys inside each locale pack", () => {
    for (const name of ["wholesaleEn", "wholesaleHt", "wholesaleFr", "wholesaleEs"]) {
      const keys = localeKeys(name);
      expect(new Set(keys).size, name).toBe(keys.length);
    }
  });

  it("keeps translated packs as a subset of English keys", () => {
    const en = new Set(localeKeys("wholesaleEn"));
    for (const name of ["wholesaleHt", "wholesaleFr", "wholesaleEs"]) {
      for (const key of localeKeys(name)) {
        expect(en.has(key), `${name} unknown key ${key}`).toBe(true);
      }
    }
  });

  it("has core chrome keys in every locale pack", () => {
    for (const name of ["wholesaleEn", "wholesaleHt", "wholesaleFr", "wholesaleEs"]) {
      const keys = new Set(localeKeys(name));
      for (const core of CORE) {
        expect(keys.has(core), `${name} missing ${core}`).toBe(true);
      }
    }
  });
});
