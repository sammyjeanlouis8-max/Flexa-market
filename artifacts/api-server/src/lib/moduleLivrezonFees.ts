/**
 * Shared Haiti Livrezon fee snapshot for module orders (Wholesale / Autoparts).
 * Never insert waiting deliveries with fee*=0 — drivers need real earnings.
 */
import {
  calculateDeliveryPrice,
  DRIVER_COMMISSION_PCT,
} from "./deliveryPricing";

export type ModuleLivrezonFeeSnapshot = {
  feeUsd: number;
  feeLocal: number;
  totalAmount: number;
  driverEarnings: number;
  commissionAmount: number;
  currency: string;
  distanceKm: number | null;
};

/**
 * Price a motorcycle Livrezon job between pickup and drop cities in Haiti.
 * Falls back to same-commune minimum when cities are missing/unresolved.
 */
export function snapshotModuleLivrezonFees(input: {
  pickupCity?: string | null;
  deliveryCity?: string | null;
  listingPriceUsd?: number | null;
  listingPriceHtg?: number | null;
}): ModuleLivrezonFeeSnapshot {
  const pickup = String(input.pickupCity || "").trim() || "Port-au-Prince";
  const drop = String(input.deliveryCity || "").trim() || pickup;
  // Match the same HTG/USD rate used to quote the delivery itself.
  const listingPriceUsd = input.listingPriceHtg != null
    ? Math.max(0, input.listingPriceHtg) / calculateDeliveryPrice(pickup, drop, "Haiti", "motorcycle").exchangeRate
    : Math.max(0, Number(input.listingPriceUsd) || 0);

  const calc = calculateDeliveryPrice(
    pickup,
    drop,
    "Haiti",
    "motorcycle",
    undefined,
    undefined,
    false,
    listingPriceUsd,
  );

  // Fail closed to same-commune light minimum ($10) if pricing returned zeros.
  const feeUsd = calc.feeUsd > 0 ? calc.feeUsd : 10;
  const feeLocal = calc.feeLocal > 0 ? calc.feeLocal : Math.round(feeUsd * (calc.exchangeRate || 130));
  const driverEarnings =
    calc.driverEarningsUsd > 0
      ? calc.driverEarningsUsd
      : Math.round(feeUsd * DRIVER_COMMISSION_PCT * 100) / 100;
  const commissionAmount = Math.round((feeUsd - driverEarnings) * 100) / 100;

  return {
    feeUsd,
    feeLocal,
    totalAmount: feeUsd,
    driverEarnings,
    commissionAmount,
    currency: calc.currency || "HTG",
    distanceKm: calc.distanceKm > 0 ? calc.distanceKm : null,
  };
}
