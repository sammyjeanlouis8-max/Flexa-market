import { describe, expect, it } from "vitest";
import {
  BEAUTY_PAYMENT_POLICY,
  calculateBeautyPayment,
  normalizeBeautyPaymentMode,
} from "../lib/beautyPaymentPolicy";

describe("calculateBeautyPayment", () => {
  it("full payment takes 6% Flexa fee", () => {
    // DOP 1500.00 = 150000 minor
    const q = calculateBeautyPayment(150000, "full");
    expect(q.onlinePaymentMinor).toBe(150000);
    expect(q.flexaFeeMinor).toBe(9000); // 6%
    expect(q.providerOnlineAmountMinor).toBe(141000);
    expect(q.balanceAtLocationMinor).toBe(0);
  });

  it("deposit is 20% with 30% Flexa fee on deposit", () => {
    const q = calculateBeautyPayment(150000, "deposit");
    expect(q.onlinePaymentMinor).toBe(30000); // 20%
    expect(q.flexaFeeMinor).toBe(9000); // 30% of 30000
    expect(q.providerOnlineAmountMinor).toBe(21000);
    expect(q.balanceAtLocationMinor).toBe(120000);
  });

  it("pay at location has no online commission", () => {
    const q = calculateBeautyPayment(150000, "pay_at_location");
    expect(q.onlinePaymentMinor).toBe(0);
    expect(q.flexaFeeMinor).toBe(0);
    expect(q.balanceAtLocationMinor).toBe(150000);
  });

  it("rejects invalid prices", () => {
    expect(() => calculateBeautyPayment(0, "full")).toThrow();
    expect(() => calculateBeautyPayment(-1, "full")).toThrow();
  });

  it("uses configurable policy", () => {
    const q = calculateBeautyPayment(10000, "deposit", {
      ...BEAUTY_PAYMENT_POLICY,
      depositBasisPoints: 1000,
      depositCommissionBasisPoints: 2000,
    });
    expect(q.onlinePaymentMinor).toBe(1000);
    expect(q.flexaFeeMinor).toBe(200);
  });

  it("normalizes payment mode aliases", () => {
    expect(normalizeBeautyPaymentMode("FULL_PAYMENT")).toBe("full");
    expect(normalizeBeautyPaymentMode("reservation_deposit")).toBe("deposit");
    expect(normalizeBeautyPaymentMode("pay_at_location")).toBe("pay_at_location");
  });
});
