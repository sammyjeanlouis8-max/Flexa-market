/**
 * Client-side display helpers for Beauty payment quotes.
 * Authoritative amounts always come from the server.
 */

export type BeautyPaymentMode = "full" | "deposit" | "pay_at_location";

export type BeautyPaymentPolicy = {
  depositBasisPoints: number;
  depositCommissionBasisPoints: number;
  fullPaymentCommissionBasisPoints: number;
};

export const BEAUTY_PAYMENT_POLICY: BeautyPaymentPolicy = {
  depositBasisPoints: 2000,
  depositCommissionBasisPoints: 3000,
  fullPaymentCommissionBasisPoints: 600,
};

export type BeautyPaymentQuote = {
  servicePriceMinor: number;
  onlinePaymentMinor: number;
  flexaFeeMinor: number;
  providerOnlineAmountMinor: number;
  balanceAtLocationMinor: number;
  mode: BeautyPaymentMode;
};

function percentageMinor(amountMinor: number, basisPoints: number): number {
  if (
    !Number.isSafeInteger(amountMinor)
    || amountMinor < 0
    || !Number.isInteger(basisPoints)
    || basisPoints < 0
    || basisPoints > 10000
  ) {
    throw new Error("INVALID_PAYMENT_AMOUNT");
  }
  return Number((BigInt(amountMinor) * BigInt(basisPoints) + 5000n) / 10000n);
}

/** Estimate quote for UI preview — server recalculates on book. */
export function estimateBeautyPayment(
  servicePriceMinor: number,
  mode: BeautyPaymentMode,
  policy: BeautyPaymentPolicy = BEAUTY_PAYMENT_POLICY,
): BeautyPaymentQuote {
  if (!Number.isSafeInteger(servicePriceMinor) || servicePriceMinor <= 0) {
    throw new Error("INVALID_SERVICE_PRICE");
  }
  if (mode === "full") {
    const flexaFeeMinor = percentageMinor(servicePriceMinor, policy.fullPaymentCommissionBasisPoints);
    return {
      servicePriceMinor,
      onlinePaymentMinor: servicePriceMinor,
      flexaFeeMinor,
      providerOnlineAmountMinor: servicePriceMinor - flexaFeeMinor,
      balanceAtLocationMinor: 0,
      mode,
    };
  }
  if (mode === "deposit") {
    const depositMinor = percentageMinor(servicePriceMinor, policy.depositBasisPoints);
    const flexaFeeMinor = percentageMinor(depositMinor, policy.depositCommissionBasisPoints);
    return {
      servicePriceMinor,
      onlinePaymentMinor: depositMinor,
      flexaFeeMinor,
      providerOnlineAmountMinor: depositMinor - flexaFeeMinor,
      balanceAtLocationMinor: servicePriceMinor - depositMinor,
      mode,
    };
  }
  return {
    servicePriceMinor,
    onlinePaymentMinor: 0,
    flexaFeeMinor: 0,
    providerOnlineAmountMinor: 0,
    balanceAtLocationMinor: servicePriceMinor,
    mode: "pay_at_location",
  };
}
