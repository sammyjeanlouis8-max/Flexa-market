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
  depositCommissionBasisPoints: 5000,
  fullPaymentCommissionBasisPoints: 1000,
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
  configuredDepositMinor?: number,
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
    const depositMinor = configuredDepositMinor ?? percentageMinor(servicePriceMinor, policy.depositBasisPoints);
    const flexaFeeMinor = percentageMinor(servicePriceMinor, policy.fullPaymentCommissionBasisPoints);
    if (!Number.isSafeInteger(depositMinor) || depositMinor < flexaFeeMinor || depositMinor > servicePriceMinor) {
      throw new Error("DEPOSIT_BELOW_COMMISSION");
    }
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

/** Match the server's configured-deposit calculation, without changing stored prices. */
export function estimateBeautyServicePayment(
  service: { priceMinor: number; depositRequired?: boolean; depositType?: string; depositMinor?: number },
  mode: BeautyPaymentMode,
): BeautyPaymentQuote {
  const price = service.priceMinor;
  const raw = service.depositRequired ? Number(service.depositMinor || 0) : 0;
  const configured = raw > 0 ? service.depositType === "percent"
    ? Math.round(price * Math.min(100, raw) / 100)
    : Math.min(price, raw) : undefined;
  return estimateBeautyPayment(price, mode, undefined, mode === "deposit" ? configured || undefined : undefined);
}

export function beautyDepositAvailable(
  service: Parameters<typeof estimateBeautyServicePayment>[0],
): boolean {
  try { return estimateBeautyServicePayment(service, "deposit").onlinePaymentMinor > 0; }
  catch { return false; }
}
