import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("P0 Flexa corrections contracts", () => {
  it("LegalLayout chrome is translated via legalNavigation keys", () => {
    const layout = read("components/LegalLayout.tsx");
    assert.match(layout, /useTranslation/);
    assert.match(layout, /legalNavigation\.back/);
    assert.match(layout, /legalNavigation\.contents/);
    assert.match(layout, /legalNavigation\.questions/);
    assert.match(layout, /legalNavigation\.help/);
    assert.equal(layout.includes(">Retounen<"), false);
    assert.equal(layout.includes(">Kontni<"), false);
  });

  it("locale packs define legalNavigation in EN FR HT ES", () => {
    for (const locale of ["en", "fr", "ht", "es"] as const) {
      const src = read(`i18n/locales/${locale}.ts`);
      assert.match(src, /legalNavigation\s*:/);
      assert.match(src, /back\s*:/);
      assert.match(src, /contents\s*:/);
      assert.match(src, /questions\s*:/);
      assert.match(src, /help\s*:/);
    }
  });

  it("Services hub inherits shopping country and clears on country change", () => {
    const hub = read("pages/FlexaServices.tsx");
    assert.match(hub, /useShoppingLocation/);
    assert.match(hub, /setGuestCountry/);
    assert.match(hub, /user\?\.country\?\.trim\(\)\s*\|\|\s*shoppingCountry/);
    assert.match(hub, /setNearby\(\[\]\)/);
    assert.match(hub, /setFeatured\(\[\]\)/);
    assert.match(hub, /if\s*\(!country\)/);
  });
});
