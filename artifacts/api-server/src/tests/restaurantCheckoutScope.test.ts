import { describe, expect, it } from "vitest";
import { matchesRestaurantCheckout } from "../lib/restaurantCheckoutScope";

describe("restaurant order retry", () => {
  const order = { customerId: 21, restaurantId: 8 };
  it("allows its original customer and restaurant", () => {
    expect(matchesRestaurantCheckout(order, 21, 8)).toBe(true);
  });
  it("rejects a different customer", () => {
    expect(matchesRestaurantCheckout(order, 22, 8)).toBe(false);
  });
  it("rejects another restaurant even for the same customer", () => {
    expect(matchesRestaurantCheckout(order, 21, 9)).toBe(false);
  });
});
