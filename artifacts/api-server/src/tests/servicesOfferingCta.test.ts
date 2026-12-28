import { describe, expect, it } from "vitest";
import {
  matchesServiceGeography,
  normalizeOfferingDelivery,
  normalizeOfferingPricing,
  offeringPriceLabel,
  primaryCtaForPriceType,
} from "../lib/servicesOfferingCta";

describe("servicesOfferingCta", () => {
  it("maps quote pricing to quote CTA and fixed to book", () => {
    expect(primaryCtaForPriceType("quote")).toBe("quote");
    expect(primaryCtaForPriceType("fixed")).toBe("book");
    expect(primaryCtaForPriceType("starting")).toBe("book");
    expect(primaryCtaForPriceType("hourly")).toBe("book");
  });

  it("zeros price for quote and requires price for fixed", () => {
    expect(normalizeOfferingPricing({ priceType: "quote", priceMinor: 5000 })).toEqual({
      ok: true,
      priceType: "quote",
      priceMinor: 0,
    });
    expect(normalizeOfferingPricing({ priceType: "fixed", priceMinor: 0 }).ok).toBe(false);
    expect(normalizeOfferingPricing({ priceType: "fixed", priceMinor: 2500 })).toEqual({
      ok: true,
      priceType: "fixed",
      priceMinor: 2500,
    });
  });

  it("accepts remote delivery and on_site alias", () => {
    expect(normalizeOfferingDelivery("remote")).toEqual({
      ok: true,
      serviceLocation: "remote",
    });
    expect(normalizeOfferingDelivery("on_site")).toEqual({
      ok: true,
      serviceLocation: "at_customer",
    });
    expect(normalizeOfferingDelivery("spaceship").ok).toBe(false);
  });

  it("formats price labels for dual models", () => {
    const fmt = (n: number) => `$${n.toFixed(2)}`;
    expect(
      offeringPriceLabel({ priceType: "quote", price: 0, currency: "USD", formatMoney: fmt }),
    ).toBe("On quote");
    expect(
      offeringPriceLabel({ priceType: "starting", price: 40, currency: "USD", formatMoney: fmt }),
    ).toBe("From $40.00");
    expect(
      offeringPriceLabel({ priceType: "hourly", price: 25, currency: "USD", formatMoney: fmt }),
    ).toBe("$25.00/hr");
  });

  it("digital geography always matches; local requires area match", () => {
    expect(matchesServiceGeography("digital", false)).toBe(true);
    expect(matchesServiceGeography("digital", true)).toBe(true);
    expect(matchesServiceGeography("local", false)).toBe(false);
    expect(matchesServiceGeography("local", true)).toBe(true);
  });
});
