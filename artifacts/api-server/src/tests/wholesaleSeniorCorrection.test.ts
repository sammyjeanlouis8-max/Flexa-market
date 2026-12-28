import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  normalizeWarehouseCountry,
  postalCodeError,
  validateCoordinates,
  validateWarehouse,
} from "../lib/wholesaleWarehouseValidation";
import { countriesMatchWarehouse } from "../lib/wholesaleWarehouseAddress";
import { countriesMatch } from "../lib/wholesaleCountry";
import {
  currenciesForWarehouseCountry,
  evaluateWarehouse,
  emptyEvidence,
  isCurrencyAllowedForCountry,
} from "../lib/wholesaleWarehouseVerification";
import { validateWholesaleQuantity } from "../lib/wholesalePackaging";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("wholesale senior correction", () => {
  it("normalizes country names and ISO codes", () => {
    expect(normalizeWarehouseCountry("United States")).toBe("USA");
    expect(normalizeWarehouseCountry("US")).toBe("USA");
    expect(normalizeWarehouseCountry("HT")).toBe("Haiti");
    expect(normalizeWarehouseCountry("Narnia")).toBeNull();
    expect(countriesMatch("USA", "United States")).toBe(true);
    expect(countriesMatchWarehouse("Canada", "CA")).toBe(true);
  });

  it("does not reject a missing postal code before resolution", () => {
    const result = validateWarehouse({
      name: "Miami Depot",
      country: "US",
      city: "",
      address: "100 Biscayne Blvd",
      email: "depot@flexa.com",
      phone: "+13055550100",
      postalCode: "",
    });
    expect(result.valid).toBe(true);
    expect(result.data.country).toBe("USA");
    expect(postalCodeError("USA", "")).toBeNull();
    expect(postalCodeError("USA", "ABC")).toBe("INVALID_POSTAL_CODE");
  });

  it("keeps GPS optional and rejects invalid coordinates", () => {
    expect(validateCoordinates(null, null)).toBe(true);
    expect(validateCoordinates(18.5, -72.3)).toBe(true);
    expect(validateCoordinates(120, 0)).toBe(false);
    expect(validateCoordinates(10, null)).toBe(false);
  });

  it("accepts a manual Haiti address outside a USA residential country", () => {
    const result = validateWarehouse({
      name: "Delmas Depot",
      country: "Haiti",
      city: "",
      address: "Route de Delmas 33",
      email: "depot@flexa.com",
      phone: "+50937123456",
    });
    expect(result.valid).toBe(true);
  });

  it("does not auto-verify when automation is unavailable or risk is present", () => {
    const blocked = evaluateWarehouse(emptyEvidence({ identityVerified: true, addressValidated: true }));
    expect(blocked.status).not.toBe("verified");
    const fraud = evaluateWarehouse(
      emptyEvidence({
        identityVerified: true,
        fraudDetected: true,
        automatedChecksAvailable: true,
        addressValidated: true,
        warehouseEvidenceVerified: true,
        ownershipOrUsageVerified: true,
        stockEvidenceVerified: true,
      }),
    );
    expect(fraud.status).toBe("manual_review");
  });

  it("validates wholesale quantities and currencies", () => {
    expect(validateWholesaleQuantity(2, 2, 1, 10)).toBe(true);
    expect(validateWholesaleQuantity(1, 2, 1, 10)).toBe(false);
    expect(validateWholesaleQuantity(3, 2, 2, 10)).toBe(false);
    expect(validateWholesaleQuantity(4, 2, 2, 3)).toBe(false);
    expect(isCurrencyAllowedForCountry("Haiti", "HTG")).toBe(true);
    expect(isCurrencyAllowedForCountry("USA", "HTG")).toBe(false);
    expect(currenciesForWarehouseCountry("Canada")).toEqual(["USD", "CAD"]);
    expect(currenciesForWarehouseCountry("Dominican Republic")).toEqual(["USD", "DOP"]);
  });

  it("wires seller edit, stats aggregation, and HTTPS media", () => {
    const seller = read("../../../mobile/app/wholesale/seller/warehouse.tsx");
    const routes = read("../routes/wholesale.ts");
    expect(seller).toContain("addressVisibility");
    expect(seller).not.toContain('addressVisibility: "private" as const');
    expect(seller).toContain("if (isSaving) return");
    expect(seller).toContain("fetchWarehouseById");
    expect(routes).toContain("pending:");
    expect(routes).toContain("postalRequiredForCountry");
    expect(routes).toContain("https:\\/\\/");
    expect(routes).toContain("INVALID_WHOLESALE_QUANTITY");
  });
});
