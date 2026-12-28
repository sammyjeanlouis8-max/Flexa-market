"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const REQUIRED = [
  "beauty_models",
  "beauty_myModels",
  "beauty_tabMessages",
  "beauty_openNow",
  "beauty_emptyCountry",
  "beauty_myEstablishment",
  "beauty_add",
  "beauty_addInCategory",
];

function loadExport(file, exportName) {
  const src = read(file);
  const re = new RegExp(
    `export const ${exportName}\\s*:\\s*Record<string,\\s*string>\\s*=\\s*(\\{[\\s\\S]*?\\});`,
  );
  const match = src.match(re);
  assert.ok(match, `could not parse ${file} ${exportName}`);
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${match[1]});`)();
}

test("beauty models + messages keys exist in extra En/Fr/Ht/Es", () => {
  const packs = [
    ["locales/extraEn.ts", "EXTRA_EN"],
    ["locales/extraFr.ts", "EXTRA_FR"],
    ["locales/extraHt.ts", "EXTRA_HT"],
    ["locales/extraEs.ts", "EXTRA_ES"],
  ];
  // extra files use different export names — fall back to object parse of keys
  for (const [file] of packs) {
    const src = read(file);
    for (const key of REQUIRED) {
      assert.match(src, new RegExp(`${key}:\\s*"[^"]+"`), `${file} missing ${key}`);
      assert.doesNotMatch(
        src,
        new RegExp(`${key}:\\s*"${key}"`),
        `${file} leaves raw key for ${key}`,
      );
    }
  }
  assert.match(read("locales/extraFr.ts"), /beauty_openNow:\s*"Ouvert maintenant"/);
  assert.doesNotMatch(read("locales/extraFr.ts"), /beauty_openNow:\s*"Ouvrir now"/);
});

test("BeautyShell never renders raw beauty_tabMessages", () => {
  const shell = read("components/beauty/BeautyShell.tsx");
  assert.match(shell, /beauty_tabMessages/);
  assert.match(shell, /const tx = \(key: string, fallback: string\)/);
  assert.match(shell, /tx\(tab\.labelKey, tab\.fallback\)/);
});

test("business profile Models tab uses tx helper", () => {
  const screen = read("app/beauty/[id].tsx");
  assert.match(screen, /tx\("beauty_models"/);
  assert.doesNotMatch(screen, /t\("beauty_models"\)\s*\|\|/);
});

test("barbershop locale packs include beauty_models", () => {
  for (const file of [
    "locales/beautyBarbershopEn.ts",
    "locales/beautyBarbershopFr.ts",
    "locales/beautyBarbershopHt.ts",
    "locales/beautyBarbershopEs.ts",
  ]) {
    const dict = loadExport(file, file.includes("En")
      ? "BEAUTY_BARBERSHOP_EN"
      : file.includes("Fr")
        ? "BEAUTY_BARBERSHOP_FR"
        : file.includes("Ht")
          ? "BEAUTY_BARBERSHOP_HT"
          : "BEAUTY_BARBERSHOP_ES");
    assert.ok(dict.beauty_models, `${file} missing beauty_models`);
    assert.notEqual(dict.beauty_models, "beauty_models");
  }
});
