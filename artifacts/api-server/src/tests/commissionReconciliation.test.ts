import { describe, expect, it, vi } from "vitest";
import { calculateStripeMarketplaceAmounts } from "../lib/commission";
import {
  calculateBeautyPayment,
  BEAUTY_PAYMENT_POLICY,
} from "../lib/beautyPaymentPolicy";
import {
  aggregateRefundPaymentStatus,
  resolveRecoveryProviderTransfer,
} from "../lib/settlementRecovery";
import { escrowTransferIdempotencyKey } from "../lib/escrowSettlement";

describe("commission reconciliation in integer minor units", () => {
  it("preserves the published Market split and excludes delivery for both plans", () => {
    for (const cents of [1, 5, 50, 99, 150, 999, 12345, 99999999]) {
      for (const pro of [true, false]) {
        const q = calculateStripeMarketplaceAmounts(cents / 100, 2.34, pro);
        expect(q.sellerFeeCents).toBe(
          Math.floor((cents * (pro ? 7 : 9) + 50) / 100),
        );
        expect(q.buyerFeeCents).toBe(Math.floor((cents * 3 + 50) / 100));
        expect(q.sellerEarningsCents + q.sellerFeeCents).toBe(cents);
        expect(q.buyerTotalCents).toBe(cents + q.buyerFeeCents + 234);
      }
    }
  });
  it("keeps fractional basis-point rounding and explicit zero overrides independent", () => {
    const first = calculateStripeMarketplaceAmounts(2, 0, false, 225);
    const later = calculateStripeMarketplaceAmounts(2, 0, false, 0);
    expect(first.sellerFeeCents).toBe(5);
    expect(first.sellerEarningsCents).toBe(195);
    expect(later.sellerEarningsCents).toBe(200);
  });
  it("keeps the Beauty deposit snapshot independent of later changes", () => {
    const policy = { ...BEAUTY_PAYMENT_POLICY };
    const original = calculateBeautyPayment(1025, "deposit", policy);
    policy.depositCommissionBasisPoints = 0;
    const next = calculateBeautyPayment(1025, "deposit", policy);
    expect(original.policySnapshot).toEqual(BEAUTY_PAYMENT_POLICY);
    expect(original.flexaFeeMinor).toBe(62);
    expect(next.flexaFeeMinor).toBe(0);
    for (const q of [
      original,
      next,
      calculateBeautyPayment(1025, "full"),
      calculateBeautyPayment(1025, "pay_at_location"),
    ]) {
      expect(
        q.providerOnlineAmountMinor +
          q.flexaFeeMinor +
          q.balanceAtLocationMinor,
      ).toBe(1025);
    }
  });
  it("reconciles partial and full refunds without retrying an existing transfer", async () => {
    expect(aggregateRefundPaymentStatus(1000, 400)).toBe("partially_refunded");
    expect(aggregateRefundPaymentStatus(1000, 400 + 600)).toBe("refunded");
    const createTransfer = vi.fn(async () => "tr_test");
    const held = await resolveRecoveryProviderTransfer({
      providerTransferId: null,
      payoutEligibilityBlocked: true,
      createTransfer,
    });
    expect(held.action).toBe("hold_for_recovery");
    expect(createTransfer).not.toHaveBeenCalled();
    const sent = await resolveRecoveryProviderTransfer({
      providerTransferId: null,
      payoutEligibilityBlocked: false,
      createTransfer,
    });
    const retry = await resolveRecoveryProviderTransfer({
      providerTransferId: sent.transferId,
      payoutEligibilityBlocked: false,
      createTransfer,
    });
    expect(retry.transferId).toBe("tr_test");
    expect(createTransfer).toHaveBeenCalledTimes(1);
    expect(escrowTransferIdempotencyKey(44)).toBe("escrow-release-44");
    expect(escrowTransferIdempotencyKey(45)).not.toBe(
      escrowTransferIdempotencyKey(44),
    );
  });
});
