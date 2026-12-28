import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

describe("Facebook-style Boost location audience wiring", () => {
  it("web autocomplete supports multi-add, remove, and 1-char typeahead", () => {
    const src = read("components/boost/LocationAutocomplete.tsx");
    assert.match(src, /q\.length < 1/);
    assert.match(src, /Included locations/);
    assert.match(src, /collapseOverlappingPlaces/);
    assert.match(src, /MAX_GEO_PLACES/);
    assert.match(src, /boost-clear-locations/);
    assert.match(src, /boost-location-suggestions/);
    assert.match(src, /Remove \{\{name\}\}/);
  });

  it("audience panel uses Facebook desktop split layout", () => {
    const src = read("components/boost/BoostAudiencePanel.tsx");
    assert.match(src, /fb-audience-split/);
    assert.match(src, /fb-audience-form/);
    assert.match(src, /fb-audience-mapcol/);
    assert.match(src, /fb-mode-grid/);
    assert.match(src, /boost-include-locations/);
    assert.match(src, /defaultValue: "Advantage\+"/);
    assert.match(src, /defaultValue: "Locations"/);
    assert.match(src, /showSelected/);
    assert.match(src, /GeoTargetingMap/);
  });
});

