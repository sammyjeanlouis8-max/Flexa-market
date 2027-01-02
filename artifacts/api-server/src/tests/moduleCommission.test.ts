import { describe, expect, it } from "vitest";
import { moduleCommissionMinor } from "../lib/moduleCommission";

describe("module commission", () => {
  it("rounds once on the merchandise subtotal, not delivery", () => {
    for (const subtotal of [0, 1, 5, 9, 10, 99, 10000, 2147483647]) {
      expect(moduleCommissionMinor(subtotal)).toBe(Math.round(subtotal / 10));
    }
    const subtotal = 10000;
    const delivery = 1500;
    expect(subtotal + delivery - moduleCommissionMinor(subtotal)).toBe(10500);
  });
  it("rejects invalid minor units", () => {
    for (const amount of [-1, 0.1, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => moduleCommissionMinor(amount)).toThrow();
    }
  });
});
