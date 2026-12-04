/**
 * Canonical country identifiers for Flexa Control analytics.
 * Prefer ISO 3166-1 alpha-2 as the identity key; expose localized display names.
 * Does not rewrite production rows — merges aliases at read/write boundaries.
 */
import { normalizeCountryToIso } from "./internationalBusinessDocs";

const ISO_DISPLAY: Record<string, string> = {
  HT: "Haiti",
  DO: "Dominican Republic",
  US: "United States",
  USA: "United States",
  CA: "Canada",
  FR: "France",
  MX: "Mexico",
  BR: "Brazil",
  CL: "Chile",
  GB: "United Kingdom",
  UK: "United Kingdom",
  DE: "Germany",
  ES: "Spain",
  IT: "Italy",
  MQ: "Martinique",
  GP: "Guadeloupe",
  GF: "French Guiana",
  CU: "Cuba",
  JM: "Jamaica",
  PR: "Puerto Rico",
  TT: "Trinidad and Tobago",
};

const ALIAS_TO_ISO: Record<string, string> = {
  haiti: "HT",
  "haïti": "HT",
  ayiti: "HT",
  ht: "HT",
  "dominican republic": "DO",
  "république dominicaine": "DO",
  "republica dominicana": "DO",
  do: "DO",
  "united states": "US",
  "united states of america": "US",
  usa: "US",
  us: "US",
  america: "US",
  canada: "CA",
  ca: "CA",
  france: "FR",
  fr: "FR",
  mexico: "MX",
  méxico: "MX",
  mx: "MX",
  brazil: "BR",
  brasil: "BR",
  br: "BR",
  chile: "CL",
  cl: "CL",
  "united kingdom": "GB",
  "great britain": "GB",
  uk: "GB",
  gb: "GB",
  germany: "DE",
  deutschland: "DE",
  de: "DE",
  spain: "ES",
  españa: "ES",
  es: "ES",
  italy: "IT",
  italia: "IT",
  it: "IT",
  martinique: "MQ",
  guadeloupe: "GP",
  "french guiana": "GF",
  "guyane française": "GF",
  cuba: "CU",
  jamaica: "JM",
  "puerto rico": "PR",
  "trinidad and tobago": "TT",
};

export function countryToIso(input: string | null | undefined): string | null {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const fromLib = normalizeCountryToIso(raw);
  if (fromLib) return fromLib === "USA" ? "US" : fromLib;
  const alias = ALIAS_TO_ISO[raw.toLowerCase()];
  if (alias) return alias;
  if (/^[A-Za-z]{2}$/.test(raw)) {
    const up = raw.toUpperCase();
    return up === "UK" ? "GB" : up;
  }
  return null;
}

export function countryDisplayName(isoOrName: string | null | undefined): string {
  const iso = countryToIso(isoOrName);
  if (iso && ISO_DISPLAY[iso]) return ISO_DISPLAY[iso];
  const raw = String(isoOrName || "").trim();
  return raw || "Unknown";
}

/** Normalize free-form / CF country for analytics writes (canonical display name). */
export function canonicalCountryLabel(input: string | null | undefined): string | null {
  const iso = countryToIso(input);
  if (!iso) {
    const raw = String(input || "").trim();
    return raw ? raw.slice(0, 80) : null;
  }
  return ISO_DISPLAY[iso] || iso;
}

export type CountryCount = { country: string; visitors: number; iso?: string | null };

/** Merge Haiti/HT (and other aliases) into one bucket keyed by ISO. */
export function mergeCountryVisitorCounts(
  rows: Array<{ country: string; visitors: number }>,
): CountryCount[] {
  const map = new Map<string, CountryCount>();
  for (const row of rows) {
    const iso = countryToIso(row.country);
    const key = iso || `raw:${String(row.country || "Unknown").toLowerCase()}`;
    const prev = map.get(key);
    const visitors = Number(row.visitors || 0);
    if (prev) {
      prev.visitors += visitors;
    } else {
      map.set(key, {
        country: iso ? countryDisplayName(iso) : String(row.country || "Unknown"),
        visitors,
        iso,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.visitors - a.visitors);
}
