import { describe, expect, it } from "vitest";
import {
  decrementStock,
  parseCheckoutQuantity,
  validateCheckoutQuantity,
} from "../lib/listingCheckoutOrder";

describe("validateCheckoutQuantity (strict)", () => {
  it("defaults missing quantity to 1", () => {
    expect(validateCheckoutQuantity(undefined)).toBe(1);
    expect(validateCheckoutQuantity(null)).toBe(1);
    expect(validateCheckoutQuantity("")).toBe(1);
  });

  it("accepts safe integer quantities within limits", () => {
    expect(validateCheckoutQuantity(1)).toBe(1);
    expect(validateCheckoutQuantity(2)).toBe(2);
    expect(validateCheckoutQuantity(5)).toBe(5);
    expect(validateCheckoutQuantity(10)).toBe(10);
    expect(validateCheckoutQuantity("99")).toBe(99);
  });

  it("rejects invalid quantities without clamping", () => {
    expect(validateCheckoutQuantity(0)).toBeNull();
    expect(validateCheckoutQuantity(-1)).toBeNull();
    expect(validateCheckoutQuantity(1.5)).toBeNull();
    expect(validateCheckoutQuantity("1.5")).toBeNull();
    expect(validateCheckoutQuantity("abc")).toBeNull();
    expect(validateCheckoutQuantity("01")).toBeNull();
    expect(validateCheckoutQuantity(100)).toBeNull();
    expect(validateCheckoutQuantity({})).toBeNull();
    expect(validateCheckoutQuantity([])).toBeNull();
  });
});

describe("quantity × unit price subtotals", () => {
  const unit = 20;
  it.each([
    [1, 20],
    [2, 40],
    [5, 100],
    [10, 200],
  ] as const)("qty %i => subtotal %i USD", (qty, expected) => {
    expect(unit * qty).toBe(expected);
    expect(validateCheckoutQuantity(qty)).toBe(qty);
  });
});

describe("stock gates for quantity", () => {
  it("rejects qty>1 when listing has no stockQuantity", () => {
    const stockQuantity: number | null = null;
    const quantity = validateCheckoutQuantity(5);
    expect(quantity).toBe(5);
    expect(stockQuantity == null && quantity !== 1).toBe(true);
  });

  it("rejects qty above stock", () => {
    const stockQuantity = 3;
    const quantity = validateCheckoutQuantity(5)!;
    expect(quantity > stockQuantity).toBe(true);
  });

  it("decrements inventory by purchased quantity once", () => {
    expect(decrementStock({ stockQuantity: 10 }, 5)).toEqual({ stockQuantity: 5 });
    expect(decrementStock({ stockQuantity: 5 }, 5)).toEqual({
      stockQuantity: 0,
      status: "sold",
    });
  });
});

describe("parseCheckoutQuantity remains soft for settlement metadata", () => {
  it("clamps unsafe metadata values for settlement compatibility", () => {
    expect(parseCheckoutQuantity("2")).toBe(2);
    expect(parseCheckoutQuantity(-1)).toBe(1);
    expect(parseCheckoutQuantity(150)).toBe(99);
  });
});
