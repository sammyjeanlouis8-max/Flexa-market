/**
 * Four Flexa Services dual-model scenarios (Fiverr fixed + Thumbtack quote):
 * 1) Remote logo — fixed price
 * 2) Remote software — on quote
 * 3) On-site cleaning — fixed price
 * 4) On-site plumbing (commune) — on quote
 *
 * Pure contract tests — no DB / no production migration.
 */
import { describe, expect, it } from "vitest";
import {
  normalizeOfferingDelivery,
  normalizeOfferingPricing,
  offeringPriceLabel,
  primaryCtaForPriceType,
} from "../lib/servicesOfferingCta";

type Scenario = {
  name: string;
  priceType: string;
  priceMinor: number;
  serviceLocation: string;
  expectCta: "book" | "quote";
  expectPriceLabel: string;
};

const SCENARIOS: Scenario[] = [
  {
    name: "Logo remote fixed",
    priceType: "fixed",
    priceMinor: 7500,
    serviceLocation: "remote",
    expectCta: "book",
    expectPriceLabel: "$75.00",
  },
  {
    name: "Software remote quote",
    priceType: "quote",
    priceMinor: 0,
    serviceLocation: "remote",
    expectCta: "quote",
    expectPriceLabel: "On quote",
  },
  {
    name: "Cleaning on-site fixed",
    priceType: "fixed",
    priceMinor: 4500,
    serviceLocation: "at_customer",
    expectCta: "book",
    expectPriceLabel: "$45.00",
  },
  {
    name: "Plumbing commune quote",
    priceType: "quote",
    priceMinor: 9999,
    serviceLocation: "at_customer",
    expectCta: "quote",
    expectPriceLabel: "On quote",
  },
];

describe("services dual-model scenarios", () => {
  for (const s of SCENARIOS) {
    it(`${s.name}: pricing + delivery + CTA`, () => {
      const pricing = normalizeOfferingPricing({
        priceType: s.priceType,
        priceMinor: s.priceMinor,
      });
      expect(pricing.ok).toBe(true);
      if (!pricing.ok) return;

      const delivery = normalizeOfferingDelivery(s.serviceLocation);
      expect(delivery.ok).toBe(true);
      if (!delivery.ok) return;

      expect(primaryCtaForPriceType(pricing.priceType)).toBe(s.expectCta);

      const label = offeringPriceLabel({
        priceType: pricing.priceType,
        price: pricing.priceMinor / 100,
        currency: "USD",
        formatMoney: (n) => `$${n.toFixed(2)}`,
      });
      expect(label).toBe(s.expectPriceLabel);

      if (s.expectCta === "quote") {
        expect(pricing.priceMinor).toBe(0);
      } else {
        expect(pricing.priceMinor).toBeGreaterThan(0);
      }

      if (s.name.includes("remote")) {
        expect(delivery.serviceLocation).toBe("remote");
      } else {
        expect(["at_customer", "at_business", "both"]).toContain(delivery.serviceLocation);
      }
    });
  }

  it("rejects invalid priceType / delivery independently", () => {
    expect(normalizeOfferingPricing({ priceType: "auction", priceMinor: 100 }).ok).toBe(false);
    expect(normalizeOfferingDelivery("spaceship").ok).toBe(false);
    expect(normalizeOfferingPricing({ priceType: "fixed", priceMinor: 0 }).ok).toBe(false);
  });

  it("maps UX on_site alias to at_customer for Thumbtack-style jobs", () => {
    expect(normalizeOfferingDelivery("on_site")).toEqual({
      ok: true,
      serviceLocation: "at_customer",
    });
  });
});
