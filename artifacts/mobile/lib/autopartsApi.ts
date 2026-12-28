/**
 * Mobile REST client for Flexa Autoparts — DigitalOcean API (same as website).
 */
import { getApiBase } from "./api";
import {
  allowedCurrenciesForCountry,
  localCurrencyForCountry,
} from "./flexaCurrency";

export type AutopartsCategory = {
  id: number;
  slug: string;
  nameEn: string;
  nameFr?: string | null;
  nameHt?: string | null;
  nameEs?: string | null;
  imageUrl?: string | null;
  sortOrder?: number | null;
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
  businessType?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  photos?: string[];
  phone?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  country: string;
  region?: string | null;
  city: string;
  streetAddress?: string | null;
  address?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  hours?: Record<string, unknown>;
  offersDelivery?: boolean;
  offersPickup?: boolean;
  specialties?: string[];
  vehicleBrands?: string[];
  vehicleTypes?: string[];
  partsConditions?: string[];
  onboardingStep?: number;
  privacyConsentAt?: string | null;
  termsAcceptedAt?: string | null;
  docsPrivateKeys?: string[];
  status: string;
  reviewStatus?: string;
  underReview?: boolean;
  reviewSubmittedAt?: string | null;
  autoApproveAt?: string | null;
  rejectionReason?: string | null;
  adminNotes?: string | null;
  subscriptionPlan?: string | null;
  subscriptionTrialStartedAt?: string | null;
  identityStatus?: string;
  identityVerifiedBadge?: boolean;
  featured?: boolean;
  avgRating?: number;
  ratingCount?: number;
  productThumbs?: AutopartsProductThumb[];
  currency?: string;
  /** Client-computed when GPS available — never invented. */
  distanceKm?: number | null;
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
  make?: string | null;
  model?: string | null;
  year?: number | null;
  oem?: string | null;
  oemNumber?: string | null;
  status: string;
  offerCount?: number;
};

export type AutopartsPartOffer = {
  id: number;
  requestId: number;
  storeId: number;
  merchantId?: number;
  listingId?: number | null;
  message?: string | null;
  priceMinor?: number | null;
  currency?: string | null;
  status: string;
  createdAt?: string;
};

export type AutopartsListingFitment = {
  id?: number;
  make: string;
  model: string;
  yearFrom?: number | null;
  yearTo?: number | null;
  year?: number | null;
  engine?: string | null;
  trim?: string | null;
  status?: string | null;
};

export type AutopartsGarageVehicle = {
  id: number;
  make: string;
  model: string;
  year: number;
  nickname?: string | null;
  trim?: string | null;
  engine?: string | null;
  vin?: string | null;
};

export type AutopartsVinDecode = {
  vin: string;
  make: string | null;
  model: string | null;
  year: number | null;
  trim: string | null;
  engine: string | null;
  plant?: string | null;
  error?: string;
  source?: string;
  note?: string;
};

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
  params: { country?: string; allCountries?: boolean; city?: string; q?: string; limit?: number } = {},
  opts: AuthOpts = {},
) {
  const qs = new URLSearchParams();
  if (params.allCountries) qs.set("allCountries", "1");
  else if (params.country) qs.set("country", params.country);
  if (params.city) qs.set("city", params.city);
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

export async function fetchAutopartsStore(id: number | string, opts: AuthOpts & { country?: string | null } = {}) {
  const detail = await fetchAutopartsStoreDetail(id, opts);
  return detail.store;
}

export async function fetchAutopartsStoreDetail(id: number | string, opts: AuthOpts & { country?: string | null } = {}) {
  const query = opts.country ? `?country=${encodeURIComponent(opts.country)}` : "";
  const res = await fetch(`${getApiBase()}/autoparts/stores/${encodeURIComponent(String(id))}${query}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore; listings?: AutopartsListing[] } | AutopartsStore>(
    res,
    "Failed to load store",
  );
  const store = (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
  const listings = Array.isArray((data as { listings?: AutopartsListing[] }).listings)
    ? (data as { listings: AutopartsListing[] }).listings.map(normalizeListing)
    : [];
  return { store, listings };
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
  const data = await parseJson<{
    listings?: any[];
    stores?: AutopartsStore[];
    pagination?: { limit?: number; offset?: number; hasMore?: boolean };
  }>(res, "Search failed");
  return {
    listings: (data.listings ?? []).map(normalizeListing),
    stores: data.stores,
    pagination: {
      limit: Number(data.pagination?.limit) || Number(params.limit) || 20,
      offset: Number(data.pagination?.offset) || Number(params.offset) || 0,
      hasMore: Boolean(data.pagination?.hasMore),
    },
  };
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
  const data = await parseJson<{ store?: AutopartsStore } | AutopartsStore>(res, "Failed to save store");
  return (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
}

export async function submitMyAutopartsStore(storeId: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/${storeId}/submit`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({}),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: AutopartsStore } | AutopartsStore>(res, "Submit failed");
  return (data as { store?: AutopartsStore }).store ?? (data as AutopartsStore);
}

export async function fetchAutopartsLaunch(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/launch`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    publicLaunch?: boolean;
    module?: string;
    subscription?: {
      sellerSubscriptionsEnabled?: boolean;
      freeTrialDays?: number;
      paymentGraceDays?: number;
      freeTrialStartsOn?: string;
      authorizedLaunchPromotionNote?: string;
    };
  }>(res, "Failed to load launch");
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

export async function fetchAutopartsListing(
  id: number | string,
  opts: AuthOpts & { country?: string | null } = {},
) {
  const qs = new URLSearchParams();
  if (opts.country) qs.set("country", opts.country);
  const q = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`${getApiBase()}/autoparts/listings/${id}${q}`, {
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
  return localCurrencyForCountry(country);
}

export function allowedAutopartsCurrencies(country: string | null | undefined): string[] {
  return allowedCurrenciesForCountry(country);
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


export async function searchAutopartsStoreAddresses(
  query: string,
  country: string,
  opts: AuthOpts = {},
): Promise<Array<{ id: string; label: string; country: string }>> {
  const qs = new URLSearchParams({ q: query, country });
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/address-search?${qs}`, {
    headers: {
      Accept: "application/json",
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return Array.isArray(data.results) ? data.results.slice(0, 5) : [];
}

export async function resolveAutopartsStoreAddress(
  id: string,
  country: string,
  opts: AuthOpts = {},
): Promise<{
  address?: string;
  postalCode?: string;
  city?: string;
  region?: string;
  latitude?: number | null;
  longitude?: number | null;
} | null> {
  const qs = new URLSearchParams({ id, country });
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/address-resolve?${qs}`, {
    headers: {
      Accept: "application/json",
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return data.details ?? null;
}

export async function deleteAutopartsListing(id: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/me/${id}`, {
    method: "DELETE",
    headers: {
      Accept: "application/json",
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  // Backend soft-hides listings that already have orders and returns 409.
  // Treat that as success so sellers do not think the product is still public.
  if (res.status === 409) {
    return {
      ok: true,
      hidden: true,
      deletedId: null,
      message:
        (typeof data?.error === "string" && data.error) ||
        "Listing has orders and was hidden instead of deleted",
      ...data,
    };
  }
  if (!res.ok) throw new Error(data.error || "Could not delete listing");
  return data;
}

export async function unpublishAutopartsListing(id: number | string, opts: AuthOpts = {}) {
  return updateAutopartsListing(id, { status: "unpublished" }, opts);
}

export async function activateAutopartsListing(id: number | string, opts: AuthOpts = {}) {
  return publishAutopartsListing(id, opts);
}

export async function deactivateAutopartsListing(id: number | string, opts: AuthOpts = {}) {
  return updateAutopartsListing(id, { status: "unpublished" }, opts);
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

/** Distinct make/model/year options from verified fitment rows only — never invented. */
export async function fetchAutopartsFitmentVehicles(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/fitment/vehicles`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    makes?: string[];
    modelsByMake?: Record<string, string[]>;
    yearsByMakeModel?: Record<string, number[]>;
  }>(res, "Failed to load vehicle fitment options");
  return {
    makes: data.makes ?? [],
    modelsByMake: data.modelsByMake ?? {},
    yearsByMakeModel: data.yearsByMakeModel ?? {},
  };
}

export type AutopartsFitmentInput = {
  make: string;
  model: string;
  yearFrom?: number | null;
  yearTo?: number | null;
  year?: number | null;
  engine?: string | null;
  trim?: string | null;
  transmission?: string | null;
  drivetrain?: string | null;
  status?: "verified" | "possible" | "unknown";
};

/** Seller-confirmed fitment write — never send AI-only guesses as verified. */
export async function createAutopartsListingFitment(
  listingId: number | string,
  body: AutopartsFitmentInput,
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/me/${listingId}/fitment`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ fitment: any; note?: string }>(res, "Failed to save fitment");
}

export async function deleteAutopartsFitment(fitmentId: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/fitment/${fitmentId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean }>(res, "Failed to delete fitment");
}

/** Public seller-declared fitment for a listing — never AI-invented. */
export async function fetchAutopartsListingFitment(
  listingId: number | string,
  opts: AuthOpts & { country?: string } = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/listings/${listingId}/fitment${opts.country ? "?country="+encodeURIComponent(opts.country) : ""}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ fitment?: AutopartsListingFitment[]; note?: string }>(
    res,
    "Failed to load fitment",
  );
  return { fitment: data.fitment ?? [], note: data.note };
}

export async function fetchAutopartsRequestOffers(
  requestId: number | string,
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/part-requests/${requestId}/offers`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    request?: AutopartsPartRequest;
    offers?: AutopartsPartOffer[];
  }>(res, "Failed to load offers");
  return { request: data.request, offers: data.offers ?? [] };
}

export async function deleteAutopartsGarageVehicle(id: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/garage/${id}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok?: boolean }>(res, "Failed to remove vehicle");
}

/** Haversine distance in km; returns null if coords missing. */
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

/** NHTSA VIN decode via API proxy — never invents OEM part numbers. */
export async function decodeAutopartsVin(vin: string, opts: AuthOpts = {}): Promise<AutopartsVinDecode> {
  const cleaned = String(vin || "").trim();
  const res = await fetch(`${getApiBase()}/autoparts/vehicles/vin/${encodeURIComponent(cleaned)}`, {
    headers: headers(opts.token, false),
    signal: opts.signal,
  });
  return parseJson<AutopartsVinDecode>(res, "Failed to decode VIN");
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

export async function fetchOpenAutopartsRequests(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/part-requests`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ requests?: AutopartsPartRequest[] }>(
    res,
    "Failed to load open requests",
  );
  return data.requests ?? [];
}

export async function createAutopartsOffer(
  requestId: number,
  body: { price: number; currency?: string; message?: string; listingId?: number },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/part-requests/${requestId}/offers`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ offer: AutopartsPartOffer }>(res, "Could not send offer");
  return data.offer;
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

/* ─── Admin ─────────────────────────────────────────────────────────────── */

export async function fetchAutopartsAdminMetrics(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/admin/metrics`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson(res, "Failed to load autoparts metrics");
}

export async function fetchAutopartsAdminStores(opts: AuthOpts = {}, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${getApiBase()}/autoparts/admin/stores${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ stores?: any[] }>(res, "Failed to load stores");
  return data.stores ?? [];
}

export async function reviewAutopartsStore(
  id: number | string,
  body: { decision: string; notes?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/admin/stores/${id}/review`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: any }>(res, "Store review failed");
  return data.store;
}

export async function suspendAutopartsStore(
  id: number | string,
  notes: string,
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/admin/stores/${id}/suspend`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ notes }),
    signal: opts.signal,
  });
  const data = await parseJson<{ store?: any }>(res, "Suspend failed");
  return data.store;
}

export async function fetchAutopartsAdminCatalog(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/admin/catalog`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ products?: any[]; listings?: any[]; items?: any[] }>(res, "Failed to load catalog");
  return data.products ?? data.listings ?? data.items ?? [];
}

export async function moderateAutopartsCatalog(
  id: number | string,
  body: { decision: string; notes?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/admin/catalog/${id}/moderate`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Catalog moderation failed");
}

/* ─── Pro Max: orders / favorites / reviews / admin ─────────────────────── */

export type AutopartsOrder = {
  id: number;
  buyerId: number;
  sellerId: number;
  storeId: number;
  listingId: number;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  unitPrice?: number;
  total?: number;
  currency: string;
  paymentStatus: string;
  status: string;
  fulfillmentMode: string;
  carrier?: string | null;
  trackingNumber?: string | null;
  listingCountry?: string | null;
  deliveryId?: number | null;
  paidAt?: string | null;
  createdAt?: string;
};

export type AutopartsReview = {
  id: number;
  orderId: number;
  storeId: number;
  listingId: number;
  customerId: number;
  overallRating: number;
  comment: string;
  ownerReply?: string | null;
  status: string;
};

export async function createAutopartsOrder(body: Record<string, unknown>, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/orders`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Could not create order");
  return data.order;
}

/** Authoritative paid check — never trust navigation params alone. */
export function isAutopartsPaymentConfirmed(
  verification:
    | {
        order?: AutopartsOrder | null;
        paymentStatus?: string | null;
        reconciled?: boolean;
      }
    | null
    | undefined,
): boolean {
  const status = String(
    verification?.order?.paymentStatus ?? verification?.paymentStatus ?? "",
  ).toLowerCase();
  return status === "paid";
}

export async function payAutopartsOrder(
  id: number,
  body: Record<string, unknown> = {},
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/${id}/pay`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ order: AutopartsOrder; payment: any }>(res, "Payment failed");
}

export async function verifyAutopartsOrderPayment(id: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/${id}/verify-payment`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({}),
    signal: opts.signal,
  });
  return parseJson<{ order: AutopartsOrder | null; paymentStatus?: string; reconciled?: boolean }>(
    res,
    "Could not verify payment",
  );
}

export async function fetchStoreAutopartsOrders(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/store`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ orders?: AutopartsOrder[] }>(res, "Failed to load store orders");
  return data.orders ?? [];
}

export async function fetchMyAutopartsOrders(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/me`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ orders?: AutopartsOrder[] }>(res, "Failed to load orders");
  return data.orders ?? [];
}

export async function fetchAutopartsOrder(id: number | string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Order not found");
  return data.order;
}

export async function shipAutopartsOrder(
  id: number,
  body: { carrier?: string; trackingNumber?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/${id}/ship`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Ship failed");
  return data.order;
}

export async function confirmAutopartsOrderDelivered(id: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/${id}/confirm-delivered`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({}),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Confirm failed");
  return data.order;
}

export async function submitAutopartsOrderReview(
  id: number,
  body: { overallRating: number; comment?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/orders/${id}/review`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ review: AutopartsReview }>(res, "Review failed");
  return data.review;
}

export async function acceptAutopartsOffer(
  id: number,
  body: Record<string, unknown> = {},
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/autoparts/part-offers/${id}/accept`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ order: AutopartsOrder; offer: AutopartsPartOffer }>(res, "Accept failed");
}

export async function declineAutopartsOffer(id: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/part-offers/${id}/decline`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({}),
    signal: opts.signal,
  });
  const data = await parseJson<{ offer: AutopartsPartOffer }>(res, "Decline failed");
  return data.offer;
}

export async function fetchAutopartsFavorites(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/favorites`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ stores?: AutopartsStore[] }>(res, "Failed to load favorites");
  return (data.stores ?? []).filter((store) => !store.status || store.status === "approved");
}

export async function addAutopartsFavoriteStore(id: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/favorites/stores/${id}`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  if (!res.ok) await parseJson(res, "Favorite failed");
}

export async function removeAutopartsFavoriteStore(id: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/favorites/stores/${id}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  if (!res.ok) await parseJson(res, "Unfavorite failed");
}

export async function fetchAutopartsStoreReviews(storeId: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/stores/${storeId}/reviews`, {
    headers: headers(opts.token, false),
    signal: opts.signal,
  });
  const data = await parseJson<{ reviews?: AutopartsReview[] }>(res, "Failed to load reviews");
  return data.reviews ?? [];
}

export async function replyToAutopartsReview(id: number, reply: string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/reviews/${id}/reply`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ reply }),
    signal: opts.signal,
  });
  const data = await parseJson<{ review: AutopartsReview }>(res, "Reply failed");
  return data.review;
}

export type AutopartsCurrencyRevenue = {
  currency: string;
  total: number;
  breakdown?: { collected?: number; outstanding?: number; refunded?: number };
  series: Array<{ day: string; total: number; count: number }>;
};

export async function fetchAutopartsCenterRevenue(storeId: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/center/${storeId}/revenue`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    byCurrency?: AutopartsCurrencyRevenue[];
    currency: string;
    total: number;
    breakdown?: { collected?: number; outstanding?: number; refunded?: number };
    series: Array<{ day: string; total: number; count: number }>;
  }>(res, "Failed to load revenue");
}

export async function fetchAutopartsAdminReports(opts: AuthOpts = {}, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${getApiBase()}/autoparts/admin/reports${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reports?: unknown[] }>(res, "Failed to load reports");
  return data.reports ?? [];
}

export async function fetchAutopartsAdminAudit(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/autoparts/admin/audit`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ logs?: unknown[] }>(res, "Failed to load audit");
  return data.logs ?? [];
}
