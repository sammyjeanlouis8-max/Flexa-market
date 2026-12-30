/**
 * Flexa Market — central multi-currency service (ISO 4217).
 *
 * Rules:
 * - Local currency is derived from the *publication country* of the product/service
 *   (never GPS, device language, or seller physical location).
 * - Sellers may choose the local currency (default) or USD.
 * - If the local currency is already USD, only USD is offered.
 * - Changing the currency selector must NOT auto-convert the amount.
 * - Financial math uses integer minor units.
 * - Legacy listings keep their stored currency unless an explicit verified update
 *   changes it.
 */

const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);

/** Stripe-supported settlement currencies commonly used on Flexa (subset of ISO 4217). */
export const STRIPE_SUPPORTED_CURRENCIES = new Set([
  "USD", "EUR", "GBP", "CAD", "AUD", "MXN", "BRL", "CHF", "SEK", "NOK", "DKK",
  "PLN", "CZK", "RON", "HUF", "BGN", "JPY", "SGD", "HKD", "NZD", "INR", "MYR",
  "PHP", "THB", "IDR", "AED", "SAR", "ILS", "TRY", "ZAR", "COP", "CLP", "ARS",
  "PEN", "UYU", "CRC", "GTQ", "DOP",
]);

/**
 * Publication-country → official ISO 4217 currency.
 * Keys are normalized lowercase names or ISO country codes.
 */
const COUNTRY_LOCAL_CURRENCY: Record<string, string> = {
  haiti: "HTG",
  ht: "HTG",
  "haïti": "HTG",
  usa: "USD",
  us: "USD",
  "united states": "USD",
  "united states of america": "USD",
  "dominican republic": "DOP",
  do: "DOP",
  "république dominicaine": "DOP",
  "republique dominicaine": "DOP",
  dominicana: "DOP",
  canada: "CAD",
  ca: "CAD",
  mexico: "MXN",
  mx: "MXN",
  méxico: "MXN",
  brazil: "BRL",
  br: "BRL",
  brasil: "BRL",
  chile: "CLP",
  cl: "CLP",
  "united kingdom": "GBP",
  gb: "GBP",
  uk: "GBP",
  germany: "EUR",
  de: "EUR",
  deutschland: "EUR",
  france: "EUR",
  fr: "EUR",
  spain: "EUR",
  es: "EUR",
  españa: "EUR",
  italy: "EUR",
  it: "EUR",
  netherlands: "EUR",
  nl: "EUR",
  belgium: "EUR",
  be: "EUR",
  portugal: "EUR",
  pt: "EUR",
  ireland: "EUR",
  ie: "EUR",
  austria: "EUR",
  at: "EUR",
  finland: "EUR",
  fi: "EUR",
  greece: "EUR",
  gr: "EUR",
  luxembourg: "EUR",
  lu: "EUR",
  malta: "EUR",
  mt: "EUR",
  cyprus: "EUR",
  cy: "EUR",
  slovakia: "EUR",
  sk: "EUR",
  slovenia: "EUR",
  si: "EUR",
  estonia: "EUR",
  ee: "EUR",
  latvia: "EUR",
  lv: "EUR",
  lithuania: "EUR",
  lt: "EUR",
  switzerland: "CHF",
  ch: "CHF",
  sweden: "SEK",
  se: "SEK",
  norway: "NOK",
  no: "NOK",
  denmark: "DKK",
  dk: "DKK",
  poland: "PLN",
  pl: "PLN",
  "south africa": "ZAR",
  za: "ZAR",
  india: "INR",
  in: "INR",
  philippines: "PHP",
  ph: "PHP",
  australia: "AUD",
  au: "AUD",
  jamaica: "JMD",
  jm: "JMD",
  "united arab emirates": "AED",
  ae: "AED",
  "saudi arabia": "SAR",
  sa: "SAR",
  japan: "JPY",
  jp: "JPY",
  "south korea": "KRW",
  kr: "KRW",
  kenya: "KES",
  ke: "KES",
  ghana: "GHS",
  gh: "GHS",
  bahamas: "BSD",
  bs: "BSD",
  "trinidad and tobago": "TTD",
  tt: "TTD",
  barbados: "BBD",
  bb: "BBD",
  "puerto rico": "USD",
  pr: "USD",
  martinique: "EUR",
  mq: "EUR",
  guadeloupe: "EUR",
  gp: "EUR",
  cuba: "CUP",
  cu: "CUP",
  argentina: "ARS",
  ar: "ARS",
  colombia: "COP",
  co: "COP",
  peru: "PEN",
  pe: "PEN",
  "costa rica": "CRC",
  cr: "CRC",
  uruguay: "UYU",
  uy: "UYU",
  ecuador: "USD",
  ec: "USD",
  panama: "USD",
  pa: "USD",
  "el salvador": "USD",
  sv: "USD",
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  HTG: "G",
  DOP: "RD$",
  EUR: "€",
  CAD: "CA$",
  MXN: "MX$",
  BRL: "R$",
  CLP: "CL$",
  GBP: "£",
  CHF: "CHF",
  JPY: "¥",
  AUD: "A$",
  INR: "₹",
  PHP: "₱",
  JMD: "J$",
  TTD: "TT$",
  AED: "د.إ",
  SAR: "﷼",
  KRW: "₩",
  ZAR: "R",
  SEK: "kr",
  NOK: "kr",
  DKK: "kr",
  PLN: "zł",
  COP: "COL$",
  ARS: "AR$",
  PEN: "S/",
  CRC: "₡",
  CUP: "$",
  BSD: "B$",
  BBD: "Bds$",
  GHS: "GH₵",
  KES: "KSh",
  UYU: "$U",
};

export type CurrencyErrorCode =
  | "INVALID_CURRENCY"
  | "CURRENCY_NOT_ALLOWED_FOR_COUNTRY"
  | "INVALID_AMOUNT"
  | "LEGACY_CURRENCY_LOCKED";

export class FlexaCurrencyError extends Error {
  readonly code: CurrencyErrorCode;
  readonly http: number;
  readonly detail?: string;

  constructor(code: CurrencyErrorCode, detail?: string, http = 400) {
    super(detail || code);
    this.name = "FlexaCurrencyError";
    this.code = code;
    this.http = http;
    this.detail = detail;
  }
}

export function normalizeCountryKey(country: string | null | undefined): string {
  return String(country || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/** Official ISO 4217 currency for a publication country. Defaults to USD. */
export function localCurrencyForCountry(country: string | null | undefined): string {
  const key = normalizeCountryKey(country);
  if (!key) return "USD";
  if (COUNTRY_LOCAL_CURRENCY[key]) return COUNTRY_LOCAL_CURRENCY[key];
  // Partial match for longer display names
  for (const [k, code] of Object.entries(COUNTRY_LOCAL_CURRENCY)) {
    if (key.includes(k) || k.includes(key)) return code;
  }
  return "USD";
}

/** Exact configured country only; never default to USD for an unknown market. */
export function knownLocalCurrencyForCountry(country: string | null | undefined): string | null {
  const key = normalizeCountryKey(country);
  return Object.hasOwn(COUNTRY_LOCAL_CURRENCY, key) ? COUNTRY_LOCAL_CURRENCY[key]! : null;
}

/** Default seller currency = local publication currency. */
export function defaultCurrencyForCountry(country: string | null | undefined): string {
  return localCurrencyForCountry(country);
}

/**
 * Allowed seller currencies for a publication country:
 * - [local] when local is USD
 * - [local, USD] otherwise (local first)
 */
export function allowedCurrenciesForCountry(country: string | null | undefined): string[] {
  const local = localCurrencyForCountry(country);
  if (local === "USD") return ["USD"];
  return [local, "USD"];
}

export function isAllowedCurrencyForCountry(
  currency: string | null | undefined,
  country: string | null | undefined,
): boolean {
  const code = normalizeCurrencyCode(currency);
  if (!code) return false;
  return allowedCurrenciesForCountry(country).includes(code);
}

export function normalizeCurrencyCode(raw: unknown): string | null {
  const c = String(raw ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 3);
  if (!/^[A-Z]{3}$/.test(c)) return null;
  return c;
}

/**
 * Validate a seller-chosen currency against the publication country.
 * Returns the normalized ISO code or throws FlexaCurrencyError.
 */
export function validateSellerCurrency(
  currency: unknown,
  publicationCountry: string | null | undefined,
  opts?: { fallbackToLocal?: boolean },
): string {
  const allowed = allowedCurrenciesForCountry(publicationCountry);
  const code = normalizeCurrencyCode(currency);
  if (!code) {
    if (opts?.fallbackToLocal !== false) return allowed[0];
    throw new FlexaCurrencyError("INVALID_CURRENCY", "currency must be a 3-letter ISO 4217 code");
  }
  if (!allowed.includes(code)) {
    throw new FlexaCurrencyError(
      "CURRENCY_NOT_ALLOWED_FOR_COUNTRY",
      `Currency ${code} is not allowed for publication country ${publicationCountry || "(unknown)"}. Allowed: ${allowed.join(", ")}`,
    );
  }
  return code;
}

/**
 * Preserve legacy product currency unless an explicit verified update changes it.
 * When `nextCurrency` is null/undefined, keep existing.
 * When changing without `verifiedChange`, refuse.
 */
export function resolveCurrencyUpdate(input: {
  existingCurrency: string | null | undefined;
  nextCurrency: unknown;
  publicationCountry: string | null | undefined;
  verifiedChange?: boolean;
}): string {
  const existing = normalizeCurrencyCode(input.existingCurrency) || defaultCurrencyForCountry(input.publicationCountry);
  if (input.nextCurrency == null || input.nextCurrency === "") {
    return existing;
  }
  const next = validateSellerCurrency(input.nextCurrency, input.publicationCountry, { fallbackToLocal: false });
  if (next === existing) return existing;
  if (!input.verifiedChange) {
    throw new FlexaCurrencyError(
      "LEGACY_CURRENCY_LOCKED",
      "Currency on existing products cannot change without an explicit verified update",
      409,
    );
  }
  return next;
}

export function currencyDecimals(currency: string): number {
  const c = String(currency || "USD").trim().toLowerCase();
  if (ZERO_DECIMAL.has(c)) return 0;
  return 2;
}

export function toMinorUnits(amount: number, currency = "USD"): number {
  if (!Number.isFinite(amount)) {
    throw new FlexaCurrencyError("INVALID_AMOUNT", "Amount must be a finite number");
  }
  if (amount < 0) {
    throw new FlexaCurrencyError("INVALID_AMOUNT", "Amount cannot be negative");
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

export function currencySymbol(currency: string): string {
  const code = normalizeCurrencyCode(currency) || "USD";
  return CURRENCY_SYMBOLS[code] || code;
}

/** Compact display: "500 HTG", "15.99 USD". */
export function formatCompactAmount(amount: number, currency: string): string {
  const code = normalizeCurrencyCode(currency) || "USD";
  const d = currencyDecimals(code);
  const formatted = Number.isFinite(amount)
    ? amount.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: d,
      })
    : "0";
  return `${formatted} ${code}`;
}

export function formatMinorUnits(minor: number, currency = "USD"): string {
  return formatCompactAmount(fromMinorUnits(minor, currency), currency);
}

export function isStripeSupportedCurrency(currency: string | null | undefined): boolean {
  const code = normalizeCurrencyCode(currency);
  return !!code && STRIPE_SUPPORTED_CURRENCIES.has(code);
}

export type CartLineLike = {
  price: number;
  quantity: number;
  currency?: string | null;
};

export type CartCurrencyTotal = {
  currency: string;
  total: number;
  totalMinor: number;
  lineCount: number;
};

/**
 * Sum cart lines grouped by original currency.
 * Never mixes USD with local currencies into a single total.
 */
export function cartTotalsByCurrency(items: CartLineLike[]): CartCurrencyTotal[] {
  const map = new Map<string, { totalMinor: number; lineCount: number }>();
  for (const item of items) {
    const code = normalizeCurrencyCode(item.currency) || "USD";
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Number(item.price) || 0;
    const lineMinor = toMinorUnits(price, code) * qty;
    const prev = map.get(code) || { totalMinor: 0, lineCount: 0 };
    prev.totalMinor += lineMinor;
    prev.lineCount += 1;
    map.set(code, prev);
  }
  return [...map.entries()]
    .map(([currency, v]) => ({
      currency,
      totalMinor: v.totalMinor,
      total: fromMinorUnits(v.totalMinor, currency),
      lineCount: v.lineCount,
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** UI options for compact selectors — local first, then USD when distinct. */
export function currencySelectorOptions(country: string | null | undefined): Array<{
  code: string;
  symbol: string;
  label: string;
}> {
  return allowedCurrenciesForCountry(country).map((code) => ({
    code,
    symbol: currencySymbol(code),
    label: code,
  }));
}

/**
 * Explicit FX quote display helper (checkout only — never applied silently
 * when the seller changes the currency selector).
 */
export function buildExplicitFxPreview(input: {
  originalAmount: number;
  originalCurrency: string;
  paymentCurrency: string;
  rate: number;
  feePercent?: number;
}): {
  originalAmount: number;
  originalCurrency: string;
  paymentCurrency: string;
  rate: number;
  feePercent: number;
  feeAmount: number;
  paymentAmount: number;
  summary: string;
} {
  const feePercent = Math.max(0, input.feePercent ?? 0);
  const converted = input.originalAmount * input.rate;
  const feeAmount = converted * (feePercent / 100);
  const paymentAmount = converted + feeAmount;
  return {
    originalAmount: input.originalAmount,
    originalCurrency: normalizeCurrencyCode(input.originalCurrency) || "USD",
    paymentCurrency: normalizeCurrencyCode(input.paymentCurrency) || "USD",
    rate: input.rate,
    feePercent,
    feeAmount,
    paymentAmount,
    summary: `${formatCompactAmount(input.originalAmount, input.originalCurrency)} → ${formatCompactAmount(paymentAmount, input.paymentCurrency)} @ ${input.rate}${feePercent ? ` (+${feePercent}% fee)` : ""}`,
  };
}

/** Back-compat aliases used by module-specific gates. */
export const currencyForPublicationCountry = localCurrencyForCountry;
export const allowedPublicationCurrencies = allowedCurrenciesForCountry;
