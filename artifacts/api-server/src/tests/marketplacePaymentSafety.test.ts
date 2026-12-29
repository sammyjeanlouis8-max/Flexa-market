import { describe, expect, it, vi } from "vitest";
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
