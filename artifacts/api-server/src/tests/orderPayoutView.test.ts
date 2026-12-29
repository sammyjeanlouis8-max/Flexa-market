import { describe, expect, it } from "vitest";
import { orderPayoutView } from "../lib/orderPayoutView";

const base = {
  amount: 100, currency: "USD", sellerEarnings: 91, deliveryMethod: "carrier", deliveryFeeUsd: null,
  orderStatus: "ready_to_ship", paymentStatus: "completed", settlementStatus: "pending", settlementMethod: null,
  settlementError: null, escrowReleased: false, autoReleaseAt: new Date("2027-01-06T00:00:00Z"),
};
const status = (o: Partial<typeof base> | Record<string, unknown>, claim: string | null = null) =>
  orderPayoutView({ ...base, ...o } as typeof base, claim).status;

describe("order payout view for sellers", () => {
  it("gives no date before delivery, even when a release timer exists", () => {
    const view = orderPayoutView({ ...base, orderStatus: "shipped" }, null);
    expect(view).toEqual({ status: "waiting_delivery", amountUsd: 91, estimatedReleaseAt: null });
  });
  it("gives an estimate only during the protection period", () => {
    expect(orderPayoutView({ ...base, orderStatus: "delivered" }, null).estimatedReleaseAt).toEqual(base.autoReleaseAt);
  });
  it("removes the estimate when there is a claim or a dispute", () => {
    expect(orderPayoutView({ ...base, orderStatus: "delivered" }, "open")).toMatchObject({ status: "hold", estimatedReleaseAt: null });
    expect(status({ orderStatus: "delivered" }, "dismissed")).toBe("protection");
    expect(status({ paymentStatus: "disputed", escrowReleased: true })).toBe("hold");
  });
  it("suppresses stale dates and releases during financial review", () => {
    for (const escrowReleased of [false, true]) {
      const order = { ...base, orderStatus: "delivered", escrowReleased, settlementStatus: escrowReleased ? "paid" : "pending" };
      expect(orderPayoutView(order, null, true)).toMatchObject({ status: "hold", estimatedReleaseAt: null });
    }
    expect(status({ escrowReleased: true, settlementStatus: "refund_processing" })).toBe("hold");
    expect(status({ paymentStatus: "partially_refunded" })).toBe("hold");
  });
  it("separates a Stripe balance from other releases", () => {
    expect(status({ escrowReleased: true, settlementMethod: "stripe_connect", settlementStatus: "paid" })).toBe("stripe_balance");
    expect(status({ escrowReleased: true, settlementMethod: "fm_wallet", settlementStatus: "paid" })).toBe("released");
  });
  it("covers setup, processing, review and refund states", () => {
    expect(status({ settlementStatus: "failed", settlementError: "Stripe seller destination is not ready; funds held, no FM wallet fallback" })).toBe("setup_required");
    expect(status({ settlementStatus: "failed" })).toBe("hold");
    expect(status({ settlementStatus: "processing" })).toBe("processing");
    expect(status({ settlementStatus: "refund_processing" })).toBe("hold");
    expect(status({ orderStatus: "cancelled" })).toBe("closed");
    expect(status({ orderStatus: "return_refunded", paymentStatus: "refunded" })).toBe("closed");
  });
  it("does not show a dollar amount for another currency", () => {
    expect(orderPayoutView({ ...base, currency: "HTG" }, null).amountUsd).toBeNull();
  });
});
