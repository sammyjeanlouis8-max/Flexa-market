import { isStripeSupportedCurrency, normalizeCurrencyCode } from "./flexaCurrency";

/** Same planning rate used elsewhere in Flexa when a live HTG quote is unavailable. */
export const RESTAURANT_HTG_PER_USD = Number(process.env.RESTAURANT_HTG_PER_USD || 130);

export type RestaurantStripeCharge = {
  currency: string;
  amountMinor: number;
  fxRate: number | null;
  sourceCurrency: string;
  sourceAmountMinor: number;
};

/**
 * Stripe on this platform does not settle HTG.
 * Keep the order in the menu currency, and charge Stripe in USD when needed.
 * HTG and USD both use 2 decimal minor units, so HTG minor / rate = USD minor.
 */
export function restaurantStripeCharge(
  totalMinor: number,
  currency: string,
  htgPerUsd = RESTAURANT_HTG_PER_USD,
): RestaurantStripeCharge {
  const sourceCurrency = normalizeCurrencyCode(currency) || "USD";
  const sourceAmountMinor = Math.max(0, Math.round(Number(totalMinor) || 0));
  if (isStripeSupportedCurrency(sourceCurrency)) {
    return {
      currency: sourceCurrency,
      amountMinor: sourceAmountMinor,
      fxRate: null,
      sourceCurrency,
      sourceAmountMinor,
    };
  }
  if (sourceCurrency === "HTG") {
    const rate = Number.isFinite(htgPerUsd) && htgPerUsd > 0 ? htgPerUsd : 130;
    const amountMinor = sourceAmountMinor <= 0 ? 0 : Math.max(1, Math.round(sourceAmountMinor / rate));
    return {
      currency: "USD",
      amountMinor,
      fxRate: rate,
      sourceCurrency,
      sourceAmountMinor,
    };
  }
  throw new Error(`UNSUPPORTED_STRIPE_CURRENCY:${sourceCurrency}`);
}
