/**
 * Mobile REST client for Flexa Autoparts — DigitalOcean API (same as website).
 */
import { getApiBase } from "./api";

export type AutopartsCategory = {
  id: number;
  slug: string;
  nameEn: string;
  nameFr?: string | null;
  nameHt?: string | null;
  nameEs?: string | null;
  imageUrl?: string | null;
};

export type AutopartsProductThumb = {
  id: number;
  title: string;
  imageUrl?: string | null;
  price?: number | null;
  currency?: string;
};

export type AutopartsStore = {
  id: number;
  ownerId?: number;
  name: string;
  slug?: string | null;
  description?: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  photos?: string[];
  phone?: string | null;
  email?: string | null;
  streetAddress?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  hours?: Record<string, unknown>;
  country: string;
  region?: string | null;
  city: string;
  status: string;
  identityStatus?: string;
  identityVerifiedBadge?: boolean;
  featured?: boolean;
  avgRating?: number;
  ratingCount?: number;
  productThumbs?: AutopartsProductThumb[];
  currency?: string;
};

export type AutopartsListing = {
  id: number;
  storeId: number;
  title: string;
  description?: string;
  imageUrl?: string | null;
  imageUrls?: string[];
  price: number;
  currency: string;
  condition?: string | null;
  barcode?: string | null;
  oemNumber?: string | null;
  brand?: string | null;
  stockQuantity?: number | null;
  status: string;
  store?: AutopartsStore | null;
};

export type AutopartsPartRequest = {
  id: number;
  title: string;
  description?: string;
  vehicleMake?: string | null;
  vehicleModel?: string | null;
  vehicleYear?: number | null;
  oemNumber?: string | null;
  status: string;
  offerCount?: number;
};

export type AutopartsGarageVehicle = {
  id: number;
  make: string;
  model: string;
  year: number;
  engine?: string | null;
  trim?: string | null;
  nickname?: string | null;
};

export type AutopartsVehicleMake = { id: number | null; name: string };
export type AutopartsVehicleModel = { id: number | null; name: string };
export type AutopartsVehicleTrim = { name: string };

type AuthOpts = { token?: string | null; signal?: AbortSignal };

function headers(token?: string | null, json = true): Record<string, string> {
  return {
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string; message?: string }).error || (data as { message?: string }).message || fallback);
  return data as T;
}

export function formatAutopartsMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `$${Number(amount).toFixed(2)}`;
  }
}

export async function fetchAutopartsCategories(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/categories`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ categories?: AutopartsCategory[] } | AutopartsCategory[]>(
    res,
    "Failed to load categories",
  );
  return Array.isArray(data) ? data : data.categories ?? [];
}

export async function fetchAutopartsStores(
  params: { country?: string; q?: string; limit?: number } = {},
  opts: AuthOpts = {},
) {
  const qs = new URLSearchParams();
  if (params.country) qs.set("country", params.country);
  if (params.q) qs.set("q", params.q);
  if (params.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`${getApiBase()}/autoparts/stores?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ stores?: AutopartsStore[] } | AutopartsStore[]>(
    res,
    "Failed to load stores",
  );
  return Array.isArray(data) ? data : data.stores ?? [];
}

export async function fetchAutopartsStore(id: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore } | AutopartsStore>(res, "Failed to load store");
  return (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
}

export async function fetchAutopartsSearch(
  params: Record<string, string | number | undefined>,
  opts: AuthOpts = {},
) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== "") qs.set(k, String(v));
  });
  const res = await fetch(`${getApiBase()}/autoparts/products/search?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ listings: AutopartsListing[]; stores?: AutopartsStore[] }>(res, "Search failed");
}

export async function registerAutopartsStore(body: Record<string, unknown>, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/me`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore } | AutopartsStore>(res, "Registration failed");
  return (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
}

export async function updateMyAutopartsStore(body: Record<string, unknown>, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/me`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore } | AutopartsStore>(res, "Failed to update store");
  return (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
}

export async function submitMyAutopartsStore(storeId: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/${storeId}/submit`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore } | AutopartsStore>(res, "Failed to submit store");
  return (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
}

export async function fetchMyAutopartsStores(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/me`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore | null; stores?: AutopartsStore[] }>(
    res,
    "Failed to load registration",
  );
  if (Array.isArray(data.stores)) return data.stores;
  return data.store ? [data.store] : [];
}

export async function fetchAutopartsListings(
  params: { storeId?: number; limit?: number } = {},
  opts: AuthOpts = {},
) {
  const qs = new URLSearchParams();
  if (params.storeId != null) qs.set("storeId", String(params.storeId));
  if (params.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`${getApiBase()}/autoparts/listings/me?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ listings?: AutopartsListing[] } | AutopartsListing[]>(
    res,
    "Failed to load listings",
  );
  return Array.isArray(data) ? data : data.listings ?? [];
}

function normalizeListing(raw: any): AutopartsListing {
  const photos = Array.isArray(raw?.photos) ? raw.photos : null;
  const imageUrls = raw?.imageUrls ?? photos ?? (raw?.imageUrl ? [raw.imageUrl] : []);
  const price =
    raw?.price != null
      ? Number(raw.price)
      : raw?.priceMinor != null
        ? Number(raw.priceMinor) / 100
        : 0;
  return {
    ...raw,
    price,
    currency: raw?.currency ?? "USD",
    oemNumber: raw?.oemNumber ?? raw?.oem ?? null,
    imageUrl: raw?.imageUrl ?? imageUrls?.[0] ?? null,
    imageUrls,
    store: raw?.store ?? null,
  } as AutopartsListing;
}

export async function fetchAutopartsListing(id: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ listing?: any; store?: any } | AutopartsListing>(
    res,
    "Failed to load product",
  );
  const listing = normalizeListing(
    (data as { listing?: any }).listing ?? data,
  );
  if ((data as { store?: any }).store) {
    listing.store = (data as { store: AutopartsStore }).store;
  }
  return listing;
}

/** Start / reuse Auto Parts chat (conversationType=autoparts). Seeds product card. */
export async function startAutopartsChat(
  input: { listingId: number; sellerId?: number },
  opts: AuthOpts,
): Promise<{ id: number; cardInserted?: boolean }> {
  const res = await fetch(`${getApiBase()}/autoparts/conversations`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(input),
    signal: opts.signal,
  });
  const data = await parseJson<{ id?: number; cardInserted?: boolean; error?: string }>(
    res,
    "Could not start Auto Parts chat",
  );
  return { id: Number(data.id), cardInserted: data.cardInserted };
}

export function currencyForAutopartsCountry(country: string | null | undefined): string {
  const c = String(country || "").trim().toLowerCase();
  if (!c) return "USD";
  if (c === "ht" || c.includes("haiti") || c.includes("haïti")) return "HTG";
  if (c === "do" || c.includes("dominican") || c.includes("dominicaine") || c.includes("dominicana")) {
    return "DOP";
  }
  return "USD";
}

export function allowedAutopartsCurrencies(country: string | null | undefined): string[] {
  const primary = currencyForAutopartsCountry(country);
  return primary === "USD" ? ["USD"] : [primary, "USD"];
}

export async function createAutopartsListing(body: Record<string, unknown>, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/me`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ listing?: AutopartsListing } | AutopartsListing>(
    res,
    "Failed to create product",
  );
  return normalizeListing((data as { listing?: AutopartsListing }).listing ?? (data as AutopartsListing));
}

export async function updateAutopartsListing(
  id: number | string,
  body: Record<string, unknown>,
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/me/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ listing?: AutopartsListing } | AutopartsListing>(
    res,
    "Failed to update product",
  );
  return normalizeListing((data as { listing?: AutopartsListing }).listing ?? (data as AutopartsListing));
}

export async function publishAutopartsListing(id: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/${id}/publish`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ listing?: AutopartsListing } | AutopartsListing>(
    res,
    "Failed to publish product",
  );
  return normalizeListing((data as { listing?: AutopartsListing }).listing ?? (data as AutopartsListing));
}

export async function scanAutopartsProductImageUri(
  uri: string,
  opts: AuthOpts & {
    language?: string;
    notes?: string;
    title?: string;
    description?: string;
    filename?: string;
    mimeType?: string;
  } = {},
) {
  const form = new FormData();
  form.append("image", {
    uri,
    name: opts.filename || "part.jpg",
    type: opts.mimeType || "image/jpeg",
  } as any);
  form.append("module", "auto-parts");
  if (opts.language) form.append("language", opts.language);
  if (opts.notes) form.append("notes", opts.notes);
  if (opts.title) form.append("title", opts.title);
  if (opts.description) form.append("description", opts.description);
  const res = await fetch(`${getApiBase()}/flexa-ai/autoparts-scan`, {
    method: "POST",
    headers: headers(opts.token, false),
    body: form,
    signal: opts.signal,
  });
  const data = await parseJson<{ suggestion?: any; provider?: string; note?: string }>(
    res,
    "AI identification unavailable",
  );
  return {
    suggestion: data.suggestion || {},
    provider: data.provider,
    note: data.note,
  };
}

/** Haversine distance in km; returns null when either coordinate pair is missing. */
export function distanceKmBetween(
  a: { latitude?: number | null; longitude?: number | null },
  b: { latitude?: number | null; longitude?: number | null },
): number | null {
  const lat1 = Number(a.latitude);
  const lon1 = Number(a.longitude);
  const lat2 = Number(b.latitude);
  const lon2 = Number(b.longitude);
  if (![lat1, lon1, lat2, lon2].every((n) => Number.isFinite(n))) return null;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
}

export async function fetchAutopartsVehicleMakes(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/vehicles/makes`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ makes?: AutopartsVehicleMake[] }>(res, "Failed to load makes");
  return data.makes ?? [];
}

export async function fetchAutopartsVehicleModels(make: string, opts: AuthOpts = {}) {
  const qs = new URLSearchParams({ make });
  const res = await fetch(`${getApiBase()}/autoparts/vehicles/models?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ models?: AutopartsVehicleModel[] }>(res, "Failed to load models");
  return data.models ?? [];
}

export async function fetchAutopartsVehicleYears(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/vehicles/years`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ years?: number[] }>(res, "Failed to load years");
  return data.years ?? [];
}

export async function fetchAutopartsVehicleTrims(
  params: { make: string; model: string; year: number },
  opts: AuthOpts = {},
) {
  const qs = new URLSearchParams({
    make: params.make,
    model: params.model,
    year: String(params.year),
  });
  const res = await fetch(`${getApiBase()}/autoparts/vehicles/trims?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    trims: AutopartsVehicleTrim[];
    freeText?: boolean;
    note?: string;
    source?: string;
  }>(res, "Failed to load trims");
}

export async function fetchAutopartsGarage(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/garage`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ vehicles?: AutopartsGarageVehicle[] } | AutopartsGarageVehicle[]>(
    res,
    "Failed to load garage",
  );
  return Array.isArray(data) ? data : data.vehicles ?? [];
}

export async function addAutopartsGarageVehicle(body: Record<string, unknown>, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/garage`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ vehicle?: AutopartsGarageVehicle } | AutopartsGarageVehicle>(
    res,
    "Failed to add vehicle",
  );
  return (data as { vehicle?: AutopartsGarageVehicle }).vehicle ?? (data as AutopartsGarageVehicle);
}

export async function fetchAutopartsRequests(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/part-requests/me`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ requests?: AutopartsPartRequest[] }>(
    res,
    "Failed to load requests",
  );
  return data.requests ?? [];
}

export async function createAutopartsRequest(body: Record<string, unknown>, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/part-requests`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ request?: AutopartsPartRequest } | AutopartsPartRequest>(
    res,
    "Failed to create request",
  );
  return (data as { request?: AutopartsPartRequest }).request ?? (data as AutopartsPartRequest);
}
