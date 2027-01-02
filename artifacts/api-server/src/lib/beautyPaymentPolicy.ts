/**
 * Séduire Beauty payment / commission policy (integer minor units).
 * The default fee is 10% of service price. Never trust client-sent commission values.
 */

export type BeautyPaymentMode = "full" | "deposit" | "pay_at_location";

export type BeautyPaymentPolicy = {
  /** Deposit as basis points of service price (2000 = 20%). */
  depositBasisPoints: number;
  /** Legacy snapshot field: 50% of the default 20% deposit equals 10% of service price. */
  depositCommissionBasisPoints: number;
  /** Flexa fee as basis points of full service price (1000 = 10%). */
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
  policySnapshot: BeautyPaymentPolicy;
};

function percentageMinor(amountMinor: number, basisPoints: number): number {
  if (
    !Number.isSafeInteger(amountMinor)
    || amountMinor < 0
    || !Number.isInteger(basisPoints)
    || basisPoints < 0
    || basisPoints > 10000
  ) {
    throw Object.assign(new Error("INVALID_PAYMENT_AMOUNT"), { http: 400 });
  }

  const result =
    (BigInt(amountMinor) * BigInt(basisPoints) + 5000n) / 10000n;

  return Number(result);
}

export function calculateBeautyPayment(
  servicePriceMinor: number,
  mode: BeautyPaymentMode,
  policy: BeautyPaymentPolicy = BEAUTY_PAYMENT_POLICY,
  configuredDepositMinor?: number,
): BeautyPaymentQuote {
  if (!Number.isSafeInteger(servicePriceMinor) || servicePriceMinor <= 0) {
    throw Object.assign(new Error("INVALID_SERVICE_PRICE"), { http: 400 });
  }

  const policySnapshot = { ...policy };

  if (mode === "full") {
    const flexaFeeMinor = percentageMinor(
      servicePriceMinor,
      policy.fullPaymentCommissionBasisPoints,
    );
    return {
      servicePriceMinor,
      onlinePaymentMinor: servicePriceMinor,
      flexaFeeMinor,
      providerOnlineAmountMinor: servicePriceMinor - flexaFeeMinor,
      balanceAtLocationMinor: 0,
      mode,
      policySnapshot,
    };
  }

  if (mode === "deposit") {
    const depositMinor = configuredDepositMinor ?? percentageMinor(
      servicePriceMinor,
      policy.depositBasisPoints,
    );
    const flexaFeeMinor = percentageMinor(servicePriceMinor, policy.fullPaymentCommissionBasisPoints);
    if (!Number.isSafeInteger(depositMinor) || depositMinor < flexaFeeMinor || depositMinor > servicePriceMinor) {
      throw Object.assign(new Error("DEPOSIT_BELOW_COMMISSION"), { http: 400 });
    }
    return {
      servicePriceMinor,
      onlinePaymentMinor: depositMinor,
      flexaFeeMinor,
      providerOnlineAmountMinor: depositMinor - flexaFeeMinor,
      balanceAtLocationMinor: servicePriceMinor - depositMinor,
      mode,
      policySnapshot,
    };
  }

  if (mode === "pay_at_location") {
    return {
      servicePriceMinor,
      onlinePaymentMinor: 0,
      flexaFeeMinor: 0,
      providerOnlineAmountMinor: 0,
      balanceAtLocationMinor: servicePriceMinor,
      mode,
      policySnapshot,
    };
  }

  throw Object.assign(new Error("INVALID_PAYMENT_MODE"), { http: 400 });
}

/** Map API paymentMode aliases used by clients. */
export function normalizeBeautyPaymentMode(raw: unknown): BeautyPaymentMode {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "full" || v === "full_payment") return "full";
  if (v === "deposit" || v === "reservation_deposit") return "deposit";
  if (v === "pay_at_location" || v === "pay-at-location") return "pay_at_location";
  throw Object.assign(new Error("INVALID_PAYMENT_MODE"), { http: 400 });
}
