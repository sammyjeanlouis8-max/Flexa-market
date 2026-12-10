import { describe, expect, it } from "vitest";
import {
  allowedCurrenciesForCountry,
  cartTotalsByCurrency,
  defaultCurrencyForCountry,
  formatCompactAmount,
  localCurrencyForCountry,
  validateSellerCurrency,
} from "./flexaCurrency";

describe("mobile flexaCurrency", () => {
  it("defaults local currency from publication country", () => {
    expect(defaultCurrencyForCountry("Haiti")).toBe("HTG");
    expect(allowedCurrenciesForCountry("Dominican Republic")).toEqual(["DOP", "USD"]);
    expect(allowedCurrenciesForCountry("USA")).toEqual(["USD"]);
  });

  it("formats compact amounts for selectors", () => {
    expect(formatCompactAmount(500, "HTG")).toContain("HTG");
    expect(formatCompactAmount(15.99, "USD")).toContain("USD");
  });

  it("keeps cart totals separated by currency", () => {
    const totals = cartTotalsByCurrency([
      { price: 10, quantity: 1, currency: "USD" },
      { price: 100, quantity: 2, currency: "HTG" },
    ]);
    expect(totals.map((t) => t.currency).sort()).toEqual(["HTG", "USD"]);
  });

  it("rejects currency not allowed for publication country", () => {
    expect(validateSellerCurrency("USD", "France")).toBe("USD");
    expect(localCurrencyForCountry("France")).toBe("EUR");
    expect(() => validateSellerCurrency("CAD", "France", { fallbackToLocal: false })).toThrow();
  });
});
