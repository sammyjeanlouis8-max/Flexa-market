import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { hasSettlementHold, verifiedDeliveryWindow } from "../lib/settlementHold";

const paid = {
  id: 10, type: "purchase", userId: 1, sellerUserId: 2,
  deliveryMethod: "carrier", orderStatus: "shipped",
  listingCountry: "USA", currency: "USD", paymentMethod: "stripe",
  stripePaymentIntentId: "pi_test", stripeVerifiedStatus: "succeeded",
  stripeVerifiedAmountCents: 10300, stripeVerifiedCurrency: "USD",
  amount: 100, buyerTotal: 103, buyerConfirmedAt: null,
} as any;

describe("verified marketplace settlement window", () => {
  it("does not authorize a shipped order without delivery proof", async () => {
    const q = { execute: vi.fn().mockResolvedValue({ rows: [{ proof_at: null }] }) } as any;
    expect(await verifiedDeliveryWindow(q, paid)).toBeNull();
    expect(await hasSettlementHold(q, paid)).toBe(true);
  });

  it("counts five business days from recorded delivery, not shipment", async () => {
    const proof = new Date("2026-03-06T18:00:00Z");
    const q = { execute: vi.fn().mockResolvedValue({ rows: [{ proof_at: proof }] }) } as any;
    const window = await verifiedDeliveryWindow(q, paid);
    expect(window?.releaseAt.toISOString()).toBe("2026-03-13T17:00:00.000Z");
  });

  it("does not clear a financial or return hold after the protection window", async () => {
    const q = { execute: vi.fn().mockResolvedValueOnce({ rows: [{ proof_at: new Date("2020-01-01T12:00:00Z") }] })
      .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) } as any;
    expect(await hasSettlementHold(q, { ...paid, orderStatus: "delivered" })).toBe(true);
  });
});


describe("seller payout copy", () => {
  it.each(["en", "fr", "ht", "es", "pt"])("does not advertise guaranteed or instant Stripe payouts (%s)", locale => {
    const file = new URL(`../../../marketplace/src/i18n/locales/${locale}.ts`, import.meta.url);
    const contents = readFileSync(file, "utf8");
    const payoutCopy = contents.split("\n").filter(line => /^\s*(instantPayout|stripeActiveDesc|stripeConnectDesc|bulletAutoFast|bulletInstantPayout|bulletAutoNoWait|bulletPaydays|stripeInfoTitle|stripeInfo):/.test(line));
    expect(payoutCopy.length).toBeGreaterThanOrEqual(7);
    const copy = payoutCopy.join(" ");
    expect(copy).not.toMatch(/24[–-]72h|1[–-]2 (business days|jou ouvrab)|1 à 2 jours ouvrables|2[–-]7 (business days|jou travay|jours ouvrables|días hábiles|dias úteis)/i);
    expect(copy).not.toMatch(/instant[áâéa-z]* (payout|peman|paiement|cobro|saque)|(?:payout|peman|paiement|cobro|saque|versement) instant[áâéa-z]*/i);
  });
});
