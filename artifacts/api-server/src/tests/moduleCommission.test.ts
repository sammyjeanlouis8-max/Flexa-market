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

// These are source wiring checks only; real PostgreSQL and payment-rail
// settlement are separate mandatory acceptance gates.
import { readFileSync } from "node:fs";
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
describe("new module order snapshots", () => {
  it("wholesale freezes discounted merchandise, excluding shipping and tax, and uses the snapshot for Stripe", () => {
    expect(source("../routes/wholesaleQuotes.ts")).toContain("locked.subtotal - locked.discountAmount");
    expect(source("../routes/wholesaleQuotes.ts")).toContain("platformCommissionMinor: pr.platformCommissionMinor");
    expect(source("../lib/wholesaleStripe.ts")).toContain("const applicationFeeAmount = input.platformCommissionMinor");
  });
  it("local services excludes travel and both auto parts checkout paths freeze merchandise fees", () => {
    expect(source("../routes/services.ts")).toContain("moduleCommissionMinor(lockedPriceMinor)");
    expect(source("../routes/autoparts.ts")).toContain("moduleCommissionMinor(totalMinor)");
    expect(source("../routes/autoparts.ts")).toContain("moduleCommissionMinor(offer.priceMinor * quantity)");
  });
});
