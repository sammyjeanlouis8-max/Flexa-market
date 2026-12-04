/**
 * Integer minor-unit helpers for Séduire Beauty.
 * Avoid floating-point for stored totals; convert only at display edges.
 * Invalid / negative / non-finite prices must be rejected — never silently coerced to 0.
 */

const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);

const ALLOWED_CURRENCIES = new Set([
  "USD", "HTG", "EUR", "CAD", "DOP", "MXN", "GBP", "BRL", "COP", "CLP", "ARS", "PEN", "CRC", "JMD", "TTD",
]);

export function currencyDecimals(currency: string): number {
  const c = String(currency || "USD").trim().toLowerCase();
  if (ZERO_DECIMAL.has(c)) return 0;
  return 2;
}

export function toMinorUnits(amount: number, currency = "USD"): number {
  if (!Number.isFinite(amount)) {
    throw Object.assign(new Error("INVALID_PRICE"), { http: 400 });
  }
  if (amount < 0) {
    throw Object.assign(new Error("INVALID_PRICE"), { http: 400 });
  }
  const d = currencyDecimals(currency);
  const factor = 10 ** d;
  return Math.round(amount * factor);
}

export function fromMinorUnits(minor: number, currency = "USD"): number {
  if (!Number.isFinite(minor)) return 0;
  const d = currencyDecimals(currency);
  const factor = 10 ** d;
  return minor / factor;
}

export function formatMinorUnits(minor: number, currency = "USD"): string {
  const major = fromMinorUnits(minor, currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: currencyDecimals(currency),
    }).format(major);
  } catch {
    return `${major.toFixed(currencyDecimals(currency))} ${currency.toUpperCase()}`;
  }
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
  const c = String(raw || fallback || "USD").trim().toUpperCase().slice(0, 3);
  if (!/^[A-Z]{3}$/.test(c)) {
    throw Object.assign(new Error("INVALID_CURRENCY"), {
      http: 400,
      detail: "currency must be a 3-letter ISO code",
    });
  }
  if (!ALLOWED_CURRENCIES.has(c)) {
    throw Object.assign(new Error("INVALID_CURRENCY"), {
      http: 400,
      detail: `Unsupported currency ${c}`,
    });
  }
  return c;
}
