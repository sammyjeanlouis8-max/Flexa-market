import { describe, expect, it } from "vitest";
import {
  allowedCurrenciesForCountry,
  buildExplicitFxPreview,
  cartTotalsByCurrency,
  currencyDecimals,
  defaultCurrencyForCountry,
  FlexaCurrencyError,
  formatCompactAmount,
  fromMinorUnits,
  isAllowedCurrencyForCountry,
  isStripeSupportedCurrency,
  localCurrencyForCountry,
  resolveCurrencyUpdate,
  toMinorUnits,
  validateSellerCurrency,
} from "../lib/flexaCurrency";

describe("flexaCurrency — publication country → local ISO", () => {
  it("maps Haiti / DO / FR / US correctly", () => {
    expect(localCurrencyForCountry("Haiti")).toBe("HTG");
    expect(localCurrencyForCountry("HT")).toBe("HTG");
    expect(localCurrencyForCountry("Dominican Republic")).toBe("DOP");
    expect(localCurrencyForCountry("France")).toBe("EUR");
    expect(localCurrencyForCountry("USA")).toBe("USD");
    expect(localCurrencyForCountry("United States")).toBe("USD");
    expect(localCurrencyForCountry("Canada")).toBe("CAD");
  });

  it("defaults to local currency and offers USD when local ≠ USD", () => {
    expect(defaultCurrencyForCountry("Haiti")).toBe("HTG");
    expect(allowedCurrenciesForCountry("Haiti")).toEqual(["HTG", "USD"]);
    expect(allowedCurrenciesForCountry("France")).toEqual(["EUR", "USD"]);
    expect(allowedCurrenciesForCountry("USA")).toEqual(["USD"]);
    expect(allowedCurrenciesForCountry("Puerto Rico")).toEqual(["USD"]);
  });

  it("ignores seller physical location — only publication country matters", () => {
    // Seller physically in USA publishing a Haiti listing → HTG/USD only
    expect(allowedCurrenciesForCountry("Haiti")).toEqual(["HTG", "USD"]);
    expect(isAllowedCurrencyForCountry("EUR", "Haiti")).toBe(false);
    expect(isAllowedCurrencyForCountry("USD", "Haiti")).toBe(true);
  });
});

describe("flexaCurrency — validation + legacy lock", () => {
  it("validates seller currency against publication country", () => {
    expect(validateSellerCurrency("htg", "Haiti")).toBe("HTG");
    expect(validateSellerCurrency("USD", "Haiti")).toBe("USD");
    expect(() => validateSellerCurrency("EUR", "Haiti", { fallbackToLocal: false })).toThrow(
      FlexaCurrencyError,
    );
  });

  it("preserves legacy currency unless verified change", () => {
    expect(
      resolveCurrencyUpdate({
        existingCurrency: "HTG",
        nextCurrency: null,
        publicationCountry: "Haiti",
      }),
    ).toBe("HTG");
    expect(() =>
      resolveCurrencyUpdate({
        existingCurrency: "HTG",
        nextCurrency: "USD",
        publicationCountry: "Haiti",
        verifiedChange: false,
      }),
    ).toThrow(/LEGACY_CURRENCY_LOCKED|verified/);
    expect(
      resolveCurrencyUpdate({
        existingCurrency: "HTG",
        nextCurrency: "USD",
        publicationCountry: "Haiti",
        verifiedChange: true,
      }),
    ).toBe("USD");
  });
});

describe("flexaCurrency — minor units + cart", () => {
  it("uses integer minor units", () => {
    expect(currencyDecimals("USD")).toBe(2);
    expect(currencyDecimals("JPY")).toBe(0);
    expect(toMinorUnits(15.99, "USD")).toBe(1599);
    expect(toMinorUnits(500, "HTG")).toBe(50000);
    expect(fromMinorUnits(1599, "USD")).toBe(15.99);
    expect(formatCompactAmount(500, "HTG")).toBe("500 HTG");
    expect(formatCompactAmount(15.99, "USD")).toBe("15.99 USD");
  });

  it("never mixes currencies in cart totals", () => {
    const totals = cartTotalsByCurrency([
      { price: 500, quantity: 1, currency: "HTG" },
      { price: 15.99, quantity: 2, currency: "USD" },
      { price: 250, quantity: 1, currency: "HTG" },
    ]);
    expect(totals).toHaveLength(2);
    const htg = totals.find((t) => t.currency === "HTG")!;
    const usd = totals.find((t) => t.currency === "USD")!;
    expect(htg.total).toBe(750);
    expect(usd.total).toBe(31.98);
  });

  it("builds explicit FX preview without applying silently", () => {
    const preview = buildExplicitFxPreview({
      originalAmount: 1300,
      originalCurrency: "HTG",
      paymentCurrency: "USD",
      rate: 1 / 130,
      feePercent: 2,
    });
    expect(preview.paymentCurrency).toBe("USD");
    expect(preview.summary).toContain("HTG");
    expect(preview.summary).toContain("USD");
    expect(preview.feePercent).toBe(2);
  });

  it("reports Stripe support for common settlement currencies", () => {
    expect(isStripeSupportedCurrency("USD")).toBe(true);
    expect(isStripeSupportedCurrency("EUR")).toBe(true);
    expect(isStripeSupportedCurrency("HTG")).toBe(false);
  });
});
