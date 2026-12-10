import { searchGeoPlaces, toMarketIso, type GeoPlace } from "./geoPlaces";
import {
  WAREHOUSE_COUNTRY_ISO,
  normalizeWarehouseCountry,
  postalCodeError,
} from "./wholesaleWarehouseValidation";

export type WarehouseAddressSuggestion = {
  id: string;
  label: string;
  country: string;
};

export type ResolvedWarehouseAddress = {
  country: string;
  address: string;
  postalCode: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
};

const PLACE_TTL_MS = 15 * 60 * 1000;
const placeCache = new Map<string, { at: number; place: GeoPlace; country: string }>();

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function countriesMatchWarehouse(a: string, b: string): boolean {
  const leftName = normalizeWarehouseCountry(a);
  const rightName = normalizeWarehouseCountry(b);
  if (leftName && rightName) return leftName === rightName;
  const left = fold(a);
  const right = fold(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const isoA = toMarketIso(a);
  const isoB = toMarketIso(b);
  if (isoA && isoB && isoA === isoB && isoA.length === 2) return true;
  const mappedA = WAREHOUSE_COUNTRY_ISO[a] || isoA;
  const mappedB = WAREHOUSE_COUNTRY_ISO[b] || isoB;
  return !!mappedA && mappedA === mappedB;
}

const MAX_CACHED_PLACES = 5000;

function remember(place: GeoPlace, country: string) {
  const now = Date.now();

  for (const [id, entry] of placeCache) {
    if (now - entry.at > PLACE_TTL_MS) {
      placeCache.delete(id);
    }
  }

  placeCache.delete(place.id);

  while (placeCache.size >= MAX_CACHED_PLACES) {
    const oldest = placeCache.keys().next();
    if (oldest.done) break;
    placeCache.delete(oldest.value);
  }

  placeCache.set(place.id, {
    at: now,
    place,
    country,
  });
}

function cached(id: string): GeoPlace | null {
  const hit = placeCache.get(id);
  if (!hit) return null;
  if (Date.now() - hit.at > PLACE_TTL_MS) {
    placeCache.delete(id);
    return null;
  }
  return hit.place;
}

export async function searchWarehouseAddresses(
  query: string,
  country: string,
  limit = 5,
): Promise<WarehouseAddressSuggestion[]> {
  const q = query.trim();
  if (q.length < 3 || !country.trim()) return [];
  const results = await searchGeoPlaces({
    q,
    country,
    countryCode: WAREHOUSE_COUNTRY_ISO[country] || toMarketIso(country),
    limit: Math.min(Math.max(limit, 1), 5),
  });
  const out: WarehouseAddressSuggestion[] = [];
  for (const place of results) {
    if (
      !place.country ||
      fold(place.country) === "unknown" ||
      !countriesMatchWarehouse(place.country, country)
    ) {
      continue;
    }
    remember(place, country);
    out.push({
      id: place.id,
      label: place.displayName || place.name,
      country,
    });
    if (out.length >= 5) break;
  }
  return out;
}

export async function resolveWarehouseAddress(
  id: string,
  country: string,
): Promise<ResolvedWarehouseAddress> {
  const place = cached(id);
  if (!place) {
    throw new Error("PLACE_NOT_FOUND");
  }
  if (
    !place.country ||
    fold(place.country) === "unknown" ||
    !countriesMatchWarehouse(place.country, country)
  ) {
    throw new Error("COUNTRY_MISMATCH");
  }
  return {
    country,
    address: place.displayName || place.name,
    postalCode: place.postcode || "",
    city: place.city || "",
    region: place.state || "",
    latitude: place.lat ?? null,
    longitude: place.lng ?? null,
  };
}

export async function geocodeManualAddress(
  address: string,
  country: string,
): Promise<ResolvedWarehouseAddress | null> {
  try {
    const results = await searchGeoPlaces({
      q: address,
      country,
      countryCode: WAREHOUSE_COUNTRY_ISO[country] || toMarketIso(country),
      limit: 5,
    });
    const match = results.find(
      (place) =>
        Boolean(place.country) &&
        fold(place.country) !== "unknown" &&
        countriesMatchWarehouse(place.country, country),
    );
    if (!match) return null;
    remember(match, country);
    return {
      country,
      address,
      postalCode: match.postcode || "",
      city: match.city || "",
      region: match.state || "",
      latitude: match.lat ?? null,
      longitude: match.lng ?? null,
    };
  } catch {
    return null;
  }
}

export function validatePostalForCountry(country: string, postalCode: string): string | null {
  return postalCodeError(country, postalCode);
}

export function normalizePostal(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export function postalsConsistent(entered: string, resolved: string): boolean {
  if (!entered.trim() || !resolved.trim()) return true;
  return normalizePostal(entered) === normalizePostal(resolved);
}
