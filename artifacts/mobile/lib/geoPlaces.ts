/** Native geo place types + autocomplete client for Boost audience targeting. */

export type GeoPlaceKind =
  | "country"
  | "state"
  | "department"
  | "region"
  | "city"
  | "commune"
  | "district"
  | "postcode"
  | "other";

export type GeoPolygonRing = [number, number][];

export type GeoPlace = {
  id: string;
  name: string;
  displayName: string;
  kind: GeoPlaceKind;
  country: string;
  countryCode?: string | null;
  state?: string | null;
  city?: string | null;
  postcode?: string | null;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
  polygon?: GeoPolygonRing | null;
  provider: "haiti" | "photon" | "static" | "google" | "manual";
};

export const MAX_GEO_PLACES = 50;

export function collapseOverlappingPlaces(places: GeoPlace[]): GeoPlace[] {
  const deptKeys = new Set(
    places
      .filter((p) => p.kind === "department" || p.kind === "state" || p.kind === "region")
      .map((p) => `${(p.country || "").toLowerCase()}|${(p.state || p.name).toLowerCase()}`),
  );
  const countryWide = places.some((p) => p.kind === "country");
  const seen = new Set<string>();
  const out: GeoPlace[] = [];
  for (const p of places) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    if (countryWide && p.kind !== "country") continue;
    if (
      (p.kind === "city" || p.kind === "commune" || p.kind === "district") &&
      p.state &&
      deptKeys.has(`${(p.country || "").toLowerCase()}|${p.state.toLowerCase()}`)
    ) {
      continue;
    }
    out.push(p);
  }
  return out;
}

export async function fetchLocationSuggestions(opts: {
  q: string;
  country: string;
  token?: string | null;
  limit?: number;
  baseUrl: string;
  signal?: AbortSignal;
}): Promise<GeoPlace[]> {
  const params = new URLSearchParams({
    q: opts.q,
    country: opts.country,
    limit: String(opts.limit ?? 8),
  });
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${opts.baseUrl}/api/locations/autocomplete?${params}`, {
    headers,
    signal: opts.signal,
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.results) ? data.results : [];
}
