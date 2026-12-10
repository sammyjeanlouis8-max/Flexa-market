/**
 * Integer minor-unit helpers for Séduire Beauty.
 * Delegates decimal/minor math to the central flexaCurrency service.
 * Invalid / negative / non-finite prices must be rejected — never silently coerced to 0.
 */
import {
  currencyDecimals as flexaCurrencyDecimals,
  toMinorUnits as flexaToMinor,
  fromMinorUnits as flexaFromMinor,
  formatMinorUnits as flexaFormatMinor,
  normalizeCurrencyCode,
  FlexaCurrencyError,
} from "./flexaCurrency";

export { FlexaCurrencyError };

const ALLOWED_CURRENCIES = new Set([
  "USD", "HTG", "EUR", "CAD", "DOP", "MXN", "GBP", "BRL", "COP", "CLP", "ARS", "PEN", "CRC", "JMD", "TTD",
  "CHF", "AUD", "INR", "PHP", "JPY", "ZAR", "AED", "SAR", "SEK", "NOK", "DKK", "PLN", "KES", "GHS",
]);

export function currencyDecimals(currency: string): number {
  return flexaCurrencyDecimals(currency);
}

export function toMinorUnits(amount: number, currency = "USD"): number {
  try {
    return flexaToMinor(amount, currency);
  } catch {
    throw Object.assign(new Error("INVALID_PRICE"), { http: 400 });
  }
}

export function fromMinorUnits(minor: number, currency = "USD"): number {
  return flexaFromMinor(minor, currency);
}

export function formatMinorUnits(minor: number, currency = "USD"): string {
  return flexaFormatMinor(minor, currency);
}

/** Parse client priceMinor — reject NaN, Infinity, negatives. Zero is allowed for free services. */
export function parsePriceMinor(raw: unknown, field = "priceMinor"): number {
  if (raw === null || raw === undefined || raw === "") {
    throw Object.assign(new Error("INVALID_PRICE"), {
      http: 400,
      detail: `${field} is required`,
    });
  }
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) {
    throw Object.assign(new Error("INVALID_PRICE"), {
      http: 400,
      detail: `${field} must be a finite number`,
    });
  }
  if (n < 0) {
    throw Object.assign(new Error("INVALID_PRICE"), {
      http: 400,
      detail: `${field} cannot be negative`,
    });
  }
  if (!Number.isInteger(n) && Math.abs(n - Math.round(n)) > 1e-9) {
    throw Object.assign(new Error("INVALID_PRICE"), {
      http: 400,
      detail: `${field} must be an integer minor-unit amount`,
    });
  }
  return Math.trunc(n);
}

export function parseCurrencyCode(raw: unknown, fallback = "USD"): string {
  const c = normalizeCurrencyCode(raw) || normalizeCurrencyCode(fallback) || "USD";
  if (!ALLOWED_CURRENCIES.has(c)) {
    throw Object.assign(new Error("INVALID_CURRENCY"), {
      http: 400,
      detail: `Unsupported currency ${c}`,
    });
  }
  return c;
}
