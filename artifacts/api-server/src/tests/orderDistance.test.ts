import { describe, expect, it } from "vitest";
import { orderDistanceKm } from "../lib/orderDistance";

describe("order distance", () => {
  it("returns a city distance when both cities are known", () => {
    const km = orderDistanceKm({ listingCity: "Port-au-Prince", buyerCity: "Delmas" });
    expect(km).not.toBeNull();
    expect(km!).toBeGreaterThan(0);
  });

  it("returns null when a city cannot be placed", () => {
    expect(orderDistanceKm({ listingCity: "West Palm Beach", buyerCity: "Unknownville" })).toBeNull();
  });
});
