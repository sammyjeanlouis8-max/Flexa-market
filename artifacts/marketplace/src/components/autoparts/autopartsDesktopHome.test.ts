/**
 * Smoke checks for Auto Parts desktop Pro Max architecture.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("autoparts desktop Pro Max 2027", () => {
  it("home uses compact desktop chrome without vehicle fields", () => {
    const home = read("components/autoparts/AutoPartsDesktopHome.tsx");
    assert.match(home, /ap-desktop/);
    assert.doesNotMatch(home, /autoparts-vehicle-\$\{field\}|ap-vehicle-fields|fetchAutopartsVehicleMakes/);
    assert.match(home, /categories\?search=1/);
    assert.match(home, /autoparts-desktop-home/);
  });

  it("shell widens to 1440px and includes Garage + Smart Scan tabs", () => {
    const shell = read("components/autoparts/AutopartsShell.tsx");
    assert.match(shell, /max-w-\[1440px\]/);
    assert.match(shell, /\/autoparts\/garage/);
    assert.match(shell, /\/smart-scan/);
    assert.match(shell, /chrome === "none"/);
  });

  it("Smart Scan is a compact two-column capture + results layout", () => {
    const scan = read("pages/smart-scan/SmartScan.tsx");
    assert.match(scan, /ap-scan-layout/);
    assert.match(scan, /smart-scan-desktop/);
    assert.match(scan, /smart-scan-results/);
    assert.match(scan, /readIdentification/);
    assert.match(scan, /unconfirmedFitment|noConfirmedFitment/);
    assert.doesNotMatch(scan, /aspect-\[4\/3\]/);
  });

  it("desktop CSS keeps compact hero, 10 category columns, and scan video height", () => {
    const css = read("components/autoparts/autoparts-desktop.css");
    assert.match(css, /grid-template-columns:\s*repeat\(10/);
    assert.match(css, /\.ap-hero\s*\{[^}]*height:\s*235px/s);
    assert.match(css, /\.ap-scan-video-wrap\s*\{[^}]*height:\s*180px/s);
    assert.match(css, /max-width:\s*1680px/);
  });

  it("vehicle options load only in search results, not in desktop hub", () => {
    const hub = read("pages/FlexaAutoparts.tsx");
    assert.match(hub, /AutoPartsDesktopHome/);
    assert.match(hub, /fetchAutopartsSearch/);
    assert.doesNotMatch(hub, /fetchAutopartsVehicleMakes/);
    const results = read("pages/autoparts/Categories.tsx");
    assert.match(results, /fetchAutopartsVehicleMakes/);
    assert.match(results, /fetchAutopartsVehicleModels/);
    assert.match(results, /searching \? \(/);
    assert.match(results, /autoparts-search-vehicle-filter/);
  });
});
