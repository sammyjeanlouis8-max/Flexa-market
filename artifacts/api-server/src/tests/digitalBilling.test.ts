import { describe, expect, it } from "vitest";
import { digitalAmounts, digitalInvoiceText } from "../lib/digitalBilling";

describe("digital gig accounting", () => {
  it("deducts 10% from the gross without adding a customer surcharge", () => {
    expect(digitalAmounts(2500)).toEqual({ commissionCents: 250, sellerNetCents: 2250 });
  });

  it("rounds half cents up once and preserves every cent", () => {
    expect(digitalAmounts(5).commissionCents).toBe(1);
    for (const cents of [1, 3, 4, 5, 9, 10, 99, 2501, 50000000, 2147483647]) {
      const amounts = digitalAmounts(cents);
      expect(amounts.commissionCents + amounts.sellerNetCents).toBe(cents);
      expect(amounts.commissionCents).toBe(Math.round(cents / 10));
    }
  });

  it("rejects invalid amounts", () => {
    for (const n of [0, -1, NaN, Infinity, 0.5, 2147483648]) {
      expect(() => digitalAmounts(n)).toThrow(RangeError);
    }
  });

  it("shows the original total and expiry without claiming payment", () => {
    const text = digitalInvoiceText(31, 2500, "USD", new Date("2026-07-15T18:00:00Z"), "fr");
    expect(text).toContain("FS-31");
    expect(text).toContain("25.00 USD");
    expect(text).toContain("2026-07-15 18:00 UTC");
    expect(text).toContain("Aucun débit");
    expect(text).not.toContain("22.50");
  });

  it("writes the invoice in the buyer language", () => {
    const expiry = new Date("2026-07-15T18:00:00Z");
    expect(digitalInvoiceText(31, 2500, "USD", expiry, "ht")).toContain("Pa gen okenn peman");
    expect(digitalInvoiceText(31, 2500, "USD", expiry, "en")).toContain("No charge was made");
    expect(digitalInvoiceText(31, 2500, "USD", expiry, "es")).toContain("No se realizó ningún cargo");
    expect(digitalInvoiceText(31, 2500, "USD", expiry, null)).toContain("No charge was made");
  });
});
