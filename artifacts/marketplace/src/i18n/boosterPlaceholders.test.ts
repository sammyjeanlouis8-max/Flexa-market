import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import en from "./locales/en.ts";
import fr from "./locales/fr.ts";
import ht from "./locales/ht.ts";
import es from "./locales/es.ts";

test("Boost audience and campaign inputs use translated examples in each maintained locale", () => {
  const locales = { en, fr, ht, es };
  assert.equal(new Set(Object.values(locales).map(locale => locale.booster.audiences.namePh)).size, 4);
  for (const locale of Object.values(locales)) {
    assert.ok(locale.booster.audiences.namePh.trim());
    assert.ok(locale.booster.create.videoOnlyTitlePh.trim());
  }
  const audience = readFileSync(new URL("../pages/booster/BoosterAudiences.tsx", import.meta.url), "utf8");
  const create = readFileSync(new URL("../pages/booster/BoosterCreate.tsx", import.meta.url), "utf8");
  assert.match(audience, /placeholder=\{t\("booster.audiences.namePh"\)\}/);
  assert.match(create, /placeholder=\{t\("booster.create.videoOnlyTitlePh"/);
});
