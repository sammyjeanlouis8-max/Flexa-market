import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isWholesaleConfigComplete } from "../lib/wholesalePackaging";

const here = dirname(fileURLToPath(import.meta.url));
const pdp = readFileSync(
  join(here, "../../../marketplace/src/pages/WholesaleProduct.tsx"),
  "utf8",
);
const routes = readFileSync(join(here, "../routes/wholesale.ts"), "utf8");

describe("wholesale packaging PDP", () => {
  it("rejects retail unit packaging as incomplete", () => {
    expect(
      isWholesaleConfigComplete({
        wholesaleUnitType: "unit",
        itemsPerPackage: 1,
        minOrderQty: 10,
        quantityIncrement: 1,
        unitPrice: 22,
      }),
    ).toBe(false);
    expect(
      isWholesaleConfigComplete({
        wholesaleUnitType: "carton",
        itemsPerPackage: 12,
        minOrderQty: 2,
        quantityIncrement: 1,
        unitPrice: 22,
      }),
    ).toBe(true);
  });

  it("keeps PDP visible when chat/quote fails (actionError, not page error)", () => {
    expect(pdp).toMatch(/actionError/);
    expect(pdp).toMatch(/wholesale-pdp-action-error/);
    expect(pdp).toMatch(/wholesale-pdp-packaging-banner/);
    expect(pdp).toMatch(/packagingReady/);
    // Chat failures must not drive the fatal error || !product blank state.
    expect(pdp).not.toMatch(
      /catch \(err: any\) \{\s*setError\(err\?\.message \|\| t\("wholesale\.chatFailed"/,
    );
  });

  it("defaults new draft packaging away from retail unit", () => {
    expect(routes).toMatch(/wholesaleUnitType \?\? "carton"/);
    expect(routes).toMatch(/WHOLESALE_PACKAGING_INCOMPLETE/);
  });
});
