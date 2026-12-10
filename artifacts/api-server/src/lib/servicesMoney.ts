/**
 * Integer minor-unit helpers for Flexa Services.
 * Delegates to the central flexaCurrency service, with soft zero fallback
 * for non-finite amounts (legacy Services behavior).
 */
import {
  currencyDecimals as flexaDecimals,
  toMinorUnits as flexaToMinor,
  fromMinorUnits as flexaFromMinor,
  formatMinorUnits as flexaFormat,
} from "./flexaCurrency";

export function currencyDecimals(currency: string): number {
  return flexaDecimals(currency);
}

export function toMinorUnits(amount: number, currency = "USD"): number {
  if (!Number.isFinite(amount)) return 0;
  try {
    return flexaToMinor(Math.max(0, amount), currency);
  } catch {
    return 0;
  }
}

export function fromMinorUnits(minor: number, currency = "USD"): number {
  return flexaFromMinor(minor, currency);
}

export function formatMinorUnits(minor: number, currency = "USD"): string {
  return flexaFormat(minor, currency);
}

export {
  validateSellerCurrency,
  defaultCurrencyForCountry,
  allowedCurrenciesForCountry,
  localCurrencyForCountry,
} from "./flexaCurrency";
