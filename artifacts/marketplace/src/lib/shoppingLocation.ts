/**
 * Guest shopping destination — country/city used for public discovery.
 * Never overwrites a manually selected destination with IP/GPS.
 * Authenticated shoppers use profile country; this store is for guests only.
 */

import { SUPPORTED_COUNTRIES } from "@/lib/countries";

export const SHOPPING_LOCATION_KEY = "flexamarket_shopping_location";

export type ShoppingLocation = {
  country: string;
  city: string | null;
  /** true when the visitor picked country/city themselves */
  manual: boolean;
  /** ISO timestamp of last IP/GPS detection that wrote this store */
  detectedAt?: string;
};

const COUNTRY_ALIASES: Record<string, string> = {
  ht: "Haiti",
  hti: "Haiti",
  haiti: "Haiti",
  ayiti: "Haiti",
  "haïti": "Haiti",
  do: "Dominican Republic",
  dom: "Dominican Republic",
  "dominican republic": "Dominican Republic",
  "république dominicaine": "Dominican Republic",
  "republique dominicaine": "Dominican Republic",
  "república dominicana": "Dominican Republic",
  "republica dominicana": "Dominican Republic",
  us: "USA",
  usa: "USA",
  "united states": "USA",
  "united states of america": "USA",
  etazini: "USA",
  "estados unidos": "USA",
  ca: "Canada",
  mx: "Mexico",
  br: "Brazil",
  cl: "Chile",
  gb: "United Kingdom",
  uk: "United Kingdom",
  fr: "France",
  de: "Germany",
  es: "Spain",
  it: "Italy",
  jm: "Jamaica",
  pr: "Puerto Rico",
  tt: "Trinidad and Tobago",
};

export function normalizeShoppingCountry(country: string | null | undefined): string | null {
  if (!country) return null;
  const trimmed = country.trim();
  if (!trimmed) return null;
  const direct = SUPPORTED_COUNTRIES.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  if (direct) return direct;
  const alias = COUNTRY_ALIASES[trimmed.toLowerCase()];
  if (alias && SUPPORTED_COUNTRIES.includes(alias)) return alias;
  return null;
}

export function isSupportedShoppingCountry(country: string | null | undefined): country is string {
  return normalizeShoppingCountry(country) !== null;
}

export function readShoppingLocation(): ShoppingLocation | null {
  try {
    const raw = localStorage.getItem(SHOPPING_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShoppingLocation;
    const normalizedCountry = normalizeShoppingCountry(parsed?.country);
    if (!normalizedCountry) return null;
    return {
      country: normalizedCountry,
      city: typeof parsed.city === "string" && parsed.city.trim() ? parsed.city.trim() : null,
      manual: !!parsed.manual,
      detectedAt: typeof parsed.detectedAt === "string" ? parsed.detectedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function writeShoppingLocation(loc: ShoppingLocation): void {
  const normalizedCountry = normalizeShoppingCountry(loc.country);
  if (!normalizedCountry) return;
  try {
    localStorage.setItem(
      SHOPPING_LOCATION_KEY,
      JSON.stringify({
        country: normalizedCountry,
        city: loc.city,
        manual: !!loc.manual,
        detectedAt: loc.detectedAt ?? new Date().toISOString(),
      } satisfies ShoppingLocation),
    );
  } catch {
    /* ignore quota */
  }
}

/** Apply IP detection only when there is no manual destination yet. */
export function applyDetectedShoppingLocation(input: {
  country: string | null | undefined;
  city?: string | null;
  /** Hosting/VPN IPs often resolve to USA (e.g. Ashburn) and break Haiti PDP deep links. */
  isVpnOrProxy?: boolean;
}): ShoppingLocation | null {
  const existing = readShoppingLocation();
  if (existing?.manual) return existing;
  // Never auto-lock guests to a datacenter/VPN country — force an explicit pick instead.
  if (input.isVpnOrProxy) {
    return existing ?? null;
  }
  if (!isSupportedShoppingCountry(input.country)) return null;
  const next: ShoppingLocation = {
    country: input.country,
    city: input.city?.trim() || existing?.city || null,
    manual: false,
    detectedAt: new Date().toISOString(),
  };
  writeShoppingLocation(next);
  return next;
}

export function setManualShoppingCountry(country: string, city: string | null = null): ShoppingLocation | null {
  const normalized = normalizeShoppingCountry(country);
  if (!normalized) return null;
  const next: ShoppingLocation = {
    country: normalized,
    city: city?.trim() || null,
    manual: true,
    detectedAt: new Date().toISOString(),
  };
  writeShoppingLocation(next);
  return next;
}

export function setManualShoppingCity(city: string): ShoppingLocation | null {
  const existing = readShoppingLocation();
  if (!existing) return null;
  const next: ShoppingLocation = {
    ...existing,
    city: city.trim() || null,
    manual: true,
    detectedAt: new Date().toISOString(),
  };
  writeShoppingLocation(next);
  return next;
}
