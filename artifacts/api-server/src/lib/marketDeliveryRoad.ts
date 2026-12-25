import { toMarketIso } from "./geoPlaces";
import {
  type DeliveryAddress,
  type RoadEvidence,
} from "./marketDeliveryReform";

/**
 * Preview adapter reuses the repository's existing Photon and OSRM providers.
 * No paid Google calls, no city/commune centroids, no straight-line fallback.
 * Address strings are sent externally only with explicit server opt-in.
 */
type Coordinates = { lat: number; lng: number };
type PhotonFeature = {
  geometry?: { coordinates?: unknown };
  properties?: Record<string, unknown>;
};
const fold = (value: unknown) =>
  typeof value === "string"
    ? value
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
    : "";

export function exactAddressCoordinates(
  address: DeliveryAddress,
  features: PhotonFeature[],
): Coordinates | null {
  const country = toMarketIso(address.country).toLowerCase();
  if (
    !/^[a-z]{2}$/.test(country) ||
    !fold(address.street) ||
    !fold(address.city)
  )
    return null;
  const matches = new Map<string, Coordinates>();
  for (const feature of features) {
    const p = feature.properties ?? {};
    const street = fold(p.street);
    const house = fold(p.housenumber);
    if (!street || !house || !/\d/.test(house)) continue;
    const entered = fold(address.street);
    if (entered !== `${house} ${street}` && entered !== `${street} ${house}`)
      continue;
    if (fold(p.countrycode) !== country || fold(p.city) !== fold(address.city))
      continue;
    if (address.region.trim() && fold(p.state) !== fold(address.region))
      continue;
    if (
      address.postalCode?.trim() &&
      fold(p.postcode).replace(/\s/g, "") !==
        fold(address.postalCode).replace(/\s/g, "")
    )
      continue;
    const coordinates = feature.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length !== 2) continue;
    const [lng, lat] = coordinates;
    if (
      typeof lng !== "number" ||
      typeof lat !== "number" ||
      !Number.isFinite(lng) ||
      !Number.isFinite(lat) ||
      Math.abs(lng) > 180 ||
      Math.abs(lat) > 90
    )
      continue;
    matches.set(`${lat},${lng}`, { lat, lng });
  }
  // Multiple different locations are ambiguous, even when they have the same text.
  return matches.size === 1 ? [...matches.values()][0]! : null;
}

async function lookupExact(
  address: DeliveryAddress,
  fetcher: typeof fetch,
): Promise<Coordinates | null> {
  const country = toMarketIso(address.country);
  if (!/^[A-Z]{2}$/.test(country)) return null;
  // No buyer/seller names, emails, phone numbers, apartment or instructions.
  const q = [
    address.street,
    address.city,
    address.region,
    address.postalCode,
    address.country,
  ]
    .filter(Boolean)
    .join(", ");
  const params = new URLSearchParams({ q, limit: "10" });
  const response = await fetcher(`https://photon.komoot.io/api/?${params}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { features?: PhotonFeature[] };
  return Array.isArray(data.features)
    ? exactAddressCoordinates(address, data.features)
    : null;
}

export async function verifiedPreviewRoad(
  origin: DeliveryAddress,
  destination: DeliveryAddress,
  options: { enabled: boolean; fetcher?: typeof fetch; clock?: () => number },
): Promise<RoadEvidence | null> {
  if (!options.enabled) return null;
  const fetcher = options.fetcher ?? fetch;
  try {
    const [start, end] = await Promise.all([
      lookupExact(origin, fetcher),
      lookupExact(destination, fetcher),
    ]);
    if (!start || !end) return null;
    const response = await fetcher(
      `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=false&alternatives=false`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      code?: string;
      routes?: { distance?: number }[];
      waypoints?: { distance?: number }[];
    };
    const distance = data.routes?.[0]?.distance;
    // OSRM snaps coordinates to a street. A large snap is not an address-level route.
    if (
      data.code !== "Ok" ||
      typeof distance !== "number" ||
      !Number.isFinite(distance) ||
      distance < 0 ||
      data.waypoints?.length !== 2 ||
      data.waypoints.some(
        (w) =>
          typeof w.distance !== "number" ||
          !Number.isFinite(w.distance) ||
          w.distance < 0 ||
          w.distance > 50,
      ) ||
      (distance === 0 && (start.lat !== end.lat || start.lng !== end.lng))
    )
      return null;
    return {
      source: "osrm",
      distanceMeters: distance,
      measuredAt: new Date((options.clock ?? Date.now)()).toISOString(),
    };
  } catch {
    // No fallback to estimated, cached city or straight-line distance.
    return null;
  }
}
