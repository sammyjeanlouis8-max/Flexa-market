import { describe, expect, it } from "vitest";
import {
  decrementStock,
  parseCheckoutQuantity,
  validateCheckoutQuantity,
} from "../lib/listingCheckoutOrder";

describe("listingCheckoutOrder stock settlement", () => {
  it("marks single-item listings sold", () => {
    expect(decrementStock({ stockQuantity: null })).toEqual({ status: "sold" });
    expect(decrementStock({ stockQuantity: undefined })).toEqual({ status: "sold" });
    expect(decrementStock({ stockQuantity: 1 })).toEqual({ stockQuantity: 0, status: "sold" });
  });

  it("decrements multi-stock without selling early", () => {
    expect(decrementStock({ stockQuantity: 3 })).toEqual({ stockQuantity: 2 });
    expect(decrementStock({ stockQuantity: 2 })).toEqual({ stockQuantity: 1 });
  });

  it("supports multi-quantity purchases", () => {
    expect(decrementStock({ stockQuantity: 10 }, 3)).toEqual({ stockQuantity: 7 });
    expect(decrementStock({ stockQuantity: 3 }, 3)).toEqual({
      stockQuantity: 0,
      status: "sold",
    });
  });

  it("parses checkout quantity safely", () => {
    expect(parseCheckoutQuantity("2")).toBe(2);
    expect(parseCheckoutQuantity(-1)).toBe(1);
  });

  it("validates checkout quantity strictly for new requests", () => {
    expect(validateCheckoutQuantity(undefined)).toBe(1);
    expect(validateCheckoutQuantity(5)).toBe(5);
    expect(validateCheckoutQuantity(0)).toBeNull();
    expect(validateCheckoutQuantity(1.5)).toBeNull();
    expect(validateCheckoutQuantity("abc")).toBeNull();
  });
});
