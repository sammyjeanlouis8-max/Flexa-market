import { describe, expect, it } from "vitest";
import { isQaIsoRestaurantName } from "../lib/restaurantAccess";

describe("Restaurant QA-ISO public visibility", () => {
  it("detects QA-ISO fixture names", () => {
    expect(isQaIsoRestaurantName("QA-ISO-1796469102 Kitchen")).toBe(true);
    expect(isQaIsoRestaurantName("QA-ISO-99")).toBe(true);
    expect(isQaIsoRestaurantName("qa-iso-3 Test")).toBe(true);
    expect(isQaIsoRestaurantName("Restau Bon gou")).toBe(false);
    expect(isQaIsoRestaurantName("QAISO-1")).toBe(false);
  });
});
