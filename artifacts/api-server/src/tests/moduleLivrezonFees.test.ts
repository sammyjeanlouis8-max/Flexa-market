import { describe, expect, it } from "vitest";
import { snapshotModuleLivrezonFees } from "../lib/moduleLivrezonFees";

describe("snapshotModuleLivrezonFees", () => {
  it("never returns zero fees for Haiti motorcycle jobs", () => {
    const fees = snapshotModuleLivrezonFees({
      pickupCity: "Port-au-Prince",
      deliveryCity: "Pétion-Ville",
      listingPriceUsd: 40,
    });
    expect(fees.feeUsd).toBeGreaterThan(0);
    expect(fees.feeLocal).toBeGreaterThan(0);
    expect(fees.driverEarnings).toBeGreaterThan(0);
    expect(fees.totalAmount).toBe(fees.feeUsd);
    expect(fees.commissionAmount).toBeGreaterThanOrEqual(0);
  });

  it("falls back when cities missing", () => {
    const fees = snapshotModuleLivrezonFees({});
    expect(fees.feeUsd).toBeGreaterThanOrEqual(10);
    expect(fees.driverEarnings).toBeGreaterThan(0);
  });
});
