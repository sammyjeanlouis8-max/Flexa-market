/** Flexa Autoparts client API — aligned with api-server `/api/autoparts/*`. */

export type AutopartsCategory = {
  id: number;
  slug: string;
  nameEn: string;
  nameFr?: string | null;
  nameHt?: string | null;
  nameEs?: string | null;
  descriptionEn?: string;
  imageUrl?: string | null;
  parentId?: number | null;
  sortOrder?: number;
  isActive?: boolean;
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
  ownerId: number;
  name: string;
  slug: string | null;
  description: string;
  logoUrl: string | null;
  coverUrl: string | null;
  photos?: string[];
  phone: string | null;
  email?: string | null;
  whatsapp: string | null;
  country: string;
  region: string | null;
  city: string;
  streetAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  hours?: Record<string, unknown>;
  currency: string;
  status: string;
  identityStatus: string;
  identityVerifiedBadge?: boolean;
  verified?: boolean;
  featured?: boolean;
  avgRating: number;
  ratingCount: number;
  productThumbs?: AutopartsProductThumb[];
  productCount?: number;
  distanceKm?: number | null;
  createdAt?: string;
  updatedAt?: string;
};

export type AutopartsListing = {
  id: number;
  storeId: number;
  categoryId?: number | null;
  categoryAttributes?: Record<string, unknown>;
  title: string;
  description: string;
  imageUrls?: string[];
  imageUrl?: string | null;
  price: number;
  priceMinor?: number;
  currency: string;
  condition?: string | null;
  barcode?: string | null;
  oemNumber?: string | null;
  brand?: string | null;
  stockQuantity?: number | null;
  status: string;
  compatibleVehicles?: string[];
  store?: AutopartsStore | null;
  avgRating?: number;
  ratingCount?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type AutopartsPartRequest = {
  id: number;
  userId: number;
  title: string;
  description?: string;
  vehicleMake?: string | null;
  vehicleModel?: string | null;
  vehicleYear?: number | null;
  oemNumber?: string | null;
  status: string;
  offerCount?: number;
  createdAt?: string;
};

export type AutopartsGarageVehicle = {
  id: number;
  userId: number;
  make: string;
  model: string;
  year: number;
  trim?: string | null;
  engine?: string | null;
  vin?: string | null;
  nickname?: string | null;
  imageUrl?: string | null;
  createdAt?: string;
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

export type AutopartsAdminOverview = {
  stores: {
    total: number;
    approved: number;
    submitted: number;
    suspended: number;
  };
  listings: { total: number; active: number; published?: number };
  requests: { open: number };
  catalog?: { total: number; unverified: number };
  publicLaunch: boolean;
};

function authHeaders(json = true): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const body = data as { error?: string; code?: string; message?: string };
    const err = new Error(body.error || body.message || fallbackMsg) as Error & {
      code?: string;
      status?: number;
    };
    err.code = body.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

function normalizeStore(raw: any): AutopartsStore {
  const photos = Array.isArray(raw.photos) ? raw.photos.filter((p: unknown) => typeof p === "string") : [];
  return {
    ...raw,
    identityVerifiedBadge: raw.identityVerifiedBadge ?? raw.verified ?? false,
    avgRating: Number(raw.avgRating ?? 0),
    ratingCount: Number(raw.ratingCount ?? 0),
    description: raw.description ?? "",
    logoUrl: raw.logoUrl ?? null,
    coverUrl: raw.coverUrl ?? null,
    photos,
    phone: raw.phone ?? null,
    email: raw.email ?? null,
    whatsapp: raw.whatsapp ?? null,
    region: raw.region ?? null,
    streetAddress: raw.streetAddress ?? null,
    latitude: raw.latitude ?? null,
    longitude: raw.longitude ?? null,
    hours: raw.hours && typeof raw.hours === "object" ? raw.hours : {},
    currency: raw.currency ?? "USD",
    identityStatus: raw.identityStatus ?? raw.status ?? "",
    slug: raw.slug ?? null,
    ownerId: raw.ownerId ?? 0,
  } as AutopartsStore;
}

function normalizeListing(raw: any): AutopartsListing {
  const photos = Array.isArray(raw.photos) ? raw.photos : null;
  const imageUrls =
    raw.imageUrls ??
    photos ??
    (raw.imageUrl ? [raw.imageUrl] : []);
  const price =
    raw.price != null
      ? Number(raw.price)
      : raw.priceMinor != null
        ? Number(raw.priceMinor) / 100
        : 0;
  return {
    ...raw,
    price,
    currency: raw.currency ?? "USD",
    description: raw.description ?? "",
    oemNumber: raw.oemNumber ?? raw.oem ?? null,
    brand: raw.brand ?? null,
    stockQuantity: raw.stockQuantity ?? raw.quantity ?? null,
    imageUrl: raw.imageUrl ?? imageUrls?.[0] ?? null,
    imageUrls,
    store: raw.store ? normalizeStore(raw.store) : raw.store === null ? null : undefined,
  } as AutopartsListing;
}

export function formatAutopartsPrice(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export async function fetchAutopartsCategories(): Promise<AutopartsCategory[]> {
  const res = await fetch("/api/autoparts/categories", { headers: authHeaders() });
  const data = await parseJson<{ categories?: AutopartsCategory[] }>(res, "Failed to load categories");
  return data.categories ?? [];
}

export async function fetchAutopartsStores(params?: {
  country?: string;
  city?: string;
  q?: string;
  limit?: number;
}): Promise<{ stores: AutopartsStore[]; total?: number; message?: string }> {
  const qs = new URLSearchParams();
  if (params?.country) qs.set("country", params.country);
  if (params?.city) qs.set("city", params.city);
  if (params?.q) qs.set("q", params.q);
  if (params?.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`/api/autoparts/stores?${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ stores?: any[]; message?: string }>(res, "Failed to load stores");
  return {
    stores: (data.stores ?? []).map(normalizeStore),
    message: data.message,
  };
}

export async function fetchAutopartsStore(id: number | string, country?: string | null): Promise<AutopartsStore> {
  const detail = await fetchAutopartsStoreDetail(id, country);
  return detail.store;
}

export async function fetchAutopartsStoreDetail(
  id: number | string,
  country?: string | null,
): Promise<{ store: AutopartsStore; listings: AutopartsListing[] }> {
  const qs = country ? `?country=${encodeURIComponent(country)}` : "";
  const res = await fetch(`/api/autoparts/stores/${encodeURIComponent(String(id))}${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ store?: any; listings?: any[] }>(res, "Failed to load store");
  return {
    store: normalizeStore(data.store ?? data),
    listings: Array.isArray(data.listings) ? data.listings.map(normalizeListing) : [],
  };
}

export async function fetchAutopartsSearch(params: {
  q?: string;
  barcode?: string;
  oem?: string;
  brand?: string;
  category?: string;
  storeId?: number;
  country?: string;
  vehicleMake?: string;
  vehicleModel?: string;
  vehicleYear?: number;
  vehicleTrim?: string;
  vehicleEngine?: string;
  listingId?: number;
  limit?: number;
}): Promise<{ listings: AutopartsListing[]; stores?: AutopartsStore[] }> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== "") qs.set(k, String(v));
  });
  const res = await fetch(`/api/autoparts/products/search?${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ listings?: any[]; products?: any[]; stores?: any[] }>(
    res,
    "Search failed",
  );
  const rows = data.listings ?? data.products ?? [];
  return {
    listings: rows.map(normalizeListing),
    stores: (data.stores ?? []).map(normalizeStore),
  };
}

export async function registerAutopartsStore(body: Record<string, unknown>): Promise<AutopartsStore> {
  const res = await fetch("/api/autoparts/stores/me", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ store?: any }>(res, "Registration failed");
  return normalizeStore(data.store ?? data);
}

export async function updateMyAutopartsStore(body: Record<string, unknown>): Promise<AutopartsStore> {
  const res = await fetch("/api/autoparts/stores/me", {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ store?: any }>(res, "Failed to update store");
  return normalizeStore(data.store ?? data);
}

export async function submitMyAutopartsStore(storeId: number): Promise<AutopartsStore> {
  const res = await fetch(`/api/autoparts/stores/${storeId}/submit`, {
    method: "POST",
    headers: authHeaders(),
  });
  const data = await parseJson<{ store?: any }>(res, "Failed to submit store");
  return normalizeStore(data.store ?? data);
}

export async function fetchMyAutopartsStores(): Promise<AutopartsStore[]> {
  const res = await fetch("/api/autoparts/stores/me", { headers: authHeaders() });
  const data = await parseJson<{ store?: any | null; stores?: any[] }>(
    res,
    "Failed to load registration status",
  );
  if (Array.isArray(data.stores)) return data.stores.map(normalizeStore);
  return data.store ? [normalizeStore(data.store)] : [];
}

export async function fetchAutopartsListings(params?: {
  storeId?: number;
  status?: string;
  q?: string;
  limit?: number;
}): Promise<AutopartsListing[]> {
  // Merchant inventory uses /listings/me; public store products come from store detail / search.
  if (params?.storeId != null) {
    const qs = new URLSearchParams({ storeId: String(params.storeId) });
    if (params.limit != null) qs.set("limit", String(params.limit));
    const search = await fetchAutopartsSearch({
      storeId: params.storeId,
      limit: params.limit,
      q: params.q,
    }).catch(() => ({ listings: [] as AutopartsListing[] }));
    if (search.listings.length) return search.listings;
  }
  const res = await fetch("/api/autoparts/listings/me", { headers: authHeaders() });
  const data = await parseJson<{ listings?: any[] }>(res, "Failed to load listings");
  return (data.listings ?? []).map(normalizeListing);
}

export async function fetchAutopartsListing(id: number | string): Promise<AutopartsListing> {
  const res = await fetch(`/api/autoparts/listings/${id}`, { headers: authHeaders() });
  const data = await parseJson<{ listing?: any; store?: any }>(res, "Failed to load product");
  const listing = normalizeListing(data.listing ?? data);
  if (data.store) listing.store = normalizeStore(data.store);
  return listing;
}

/** Start / reuse Auto Parts Market chat and ensure a durable product card is present. */
export async function startAutopartsChat(input: {
  listingId: number;
  sellerId?: number;
}): Promise<{ id: number; cardInserted?: boolean; sourceLabel?: string }> {
  const res = await fetch("/api/autoparts/conversations", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not start Auto Parts chat");
  return {
    id: Number(data.id),
    cardInserted: data.cardInserted,
    sourceLabel: data.sourceLabel,
  };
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

export async function createAutopartsListing(
  body: Record<string, unknown>,
): Promise<AutopartsListing> {
  const res = await fetch("/api/autoparts/listings/me", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ listing?: any }>(res, "Failed to create product");
  return normalizeListing(data.listing ?? data);
}

export async function updateAutopartsListing(
  id: number | string,
  body: Record<string, unknown>,
): Promise<AutopartsListing> {
  const res = await fetch(`/api/autoparts/listings/me/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ listing?: any }>(res, "Failed to update product");
  return normalizeListing(data.listing ?? data);
}

export async function publishAutopartsListing(id: number | string): Promise<AutopartsListing> {
  const res = await fetch(`/api/autoparts/listings/${id}/publish`, {
    method: "POST",
    headers: authHeaders(),
  });
  const data = await parseJson<{ listing?: any }>(res, "Failed to publish product");
  return normalizeListing(data.listing ?? data);
}

/** Gemini-backed Auto Parts suggestions — never auto-applied. */
export async function scanAutopartsProductImage(
  file: Blob,
  opts?: { language?: string; notes?: string; title?: string; description?: string; filename?: string },
): Promise<{
  suggestion: {
    title?: string | null;
    description?: string | null;
    category?: string | null;
    partCategory?: string | null;
    brand?: string | null;
    manufacturer?: string | null;
    oemNumber?: string | null;
    barcodeOrQr?: string | null;
    confidence?: string | null;
    notes?: string[] | null;
  };
  provider?: string;
  note?: string;
}> {
  const form = new FormData();
  form.append("image", file, opts?.filename || "part.jpg");
  form.append("module", "auto-parts");
  if (opts?.language) form.append("language", opts.language);
  if (opts?.notes) form.append("notes", opts.notes);
  if (opts?.title) form.append("title", opts.title);
  if (opts?.description) form.append("description", opts.description);
  const res = await fetch("/api/flexa-ai/autoparts-scan", {
    method: "POST",
    headers: authHeaders(false),
    body: form,
  });
  const data = await parseJson<{
    suggestion?: any;
    provider?: string;
    note?: string;
    error?: string;
  }>(res, "AI identification unavailable");
  return {
    suggestion: data.suggestion || {},
    provider: data.provider,
    note: data.note,
  };
}

export async function deleteAutopartsListing(id: number | string): Promise<void> {
  const res = await fetch(`/api/autoparts/listings/me/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok && res.status !== 404) await parseJson(res, "Failed to delete product");
}

export async function fetchAutopartsGarage(): Promise<AutopartsGarageVehicle[]> {
  const res = await fetch("/api/autoparts/garage", { headers: authHeaders() });
  const data = await parseJson<{ vehicles?: AutopartsGarageVehicle[] }>(res, "Failed to load garage");
  return data.vehicles ?? [];
}

export async function addAutopartsGarageVehicle(
  body: Record<string, unknown>,
): Promise<AutopartsGarageVehicle> {
  const res = await fetch("/api/autoparts/garage", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ vehicle?: AutopartsGarageVehicle }>(res, "Failed to add vehicle");
  return data.vehicle as AutopartsGarageVehicle;
}

export async function deleteAutopartsGarageVehicle(id: number | string): Promise<void> {
  const res = await fetch(`/api/autoparts/garage/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) await parseJson(res, "Failed to remove vehicle");
}

export async function fetchAutopartsRequests(): Promise<AutopartsPartRequest[]> {
  const res = await fetch("/api/autoparts/part-requests/me", { headers: authHeaders() });
  const data = await parseJson<{ requests?: AutopartsPartRequest[] }>(res, "Failed to load requests");
  return data.requests ?? [];
}

export async function createAutopartsRequest(
  body: Record<string, unknown>,
): Promise<AutopartsPartRequest> {
  const res = await fetch("/api/autoparts/part-requests", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ request?: AutopartsPartRequest }>(res, "Failed to create request");
  return data.request as AutopartsPartRequest;
}

export type AutopartsVehicleMake = { id: number | null; name: string };
export type AutopartsVehicleModel = { id: number | null; name: string };

/** Haversine distance in km; null when coords missing. */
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

export async function fetchAutopartsVehicleMakes(): Promise<AutopartsVehicleMake[]> {
  const res = await fetch("/api/autoparts/vehicles/makes", { headers: authHeaders(false) });
  const data = await parseJson<{ makes?: AutopartsVehicleMake[] }>(res, "Failed to load makes");
  return data.makes ?? [];
}

export async function fetchAutopartsVehicleModels(make: string): Promise<AutopartsVehicleModel[]> {
  const qs = new URLSearchParams({ make });
  const res = await fetch(`/api/autoparts/vehicles/models?${qs}`, { headers: authHeaders(false) });
  const data = await parseJson<{ models?: AutopartsVehicleModel[] }>(res, "Failed to load models");
  return data.models ?? [];
}

export async function fetchAutopartsVehicleYears(): Promise<number[]> {
  const res = await fetch("/api/autoparts/vehicles/years", { headers: authHeaders(false) });
  const data = await parseJson<{ years?: number[] }>(res, "Failed to load years");
  return data.years ?? [];
}

/** NHTSA VIN decode via API proxy — never invents OEM part numbers. */
export async function decodeAutopartsVin(vin: string): Promise<AutopartsVinDecode> {
  const cleaned = String(vin || "").trim();
  const res = await fetch(`/api/autoparts/vehicles/vin/${encodeURIComponent(cleaned)}`, {
    headers: authHeaders(false),
  });
  return parseJson<AutopartsVinDecode>(res, "Failed to decode VIN");
}

export async function fetchAutopartsAdminOverview(): Promise<AutopartsAdminOverview> {
  const res = await fetch("/api/autoparts/admin/metrics", { headers: authHeaders() });
  const data = await parseJson<any>(res, "Failed to load admin overview");
  return {
    stores: data.stores ?? { total: 0, approved: 0, submitted: 0, suspended: 0 },
    listings: {
      total: data.listings?.total ?? 0,
      active: data.listings?.published ?? data.listings?.active ?? 0,
      published: data.listings?.published,
    },
    requests: { open: data.requests?.open ?? 0 },
    catalog: data.catalog,
    publicLaunch: !!data.publicLaunch,
  };
}

export async function fetchAutopartsAdminStores(status?: string): Promise<AutopartsStore[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`/api/autoparts/admin/stores${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ stores?: any[] }>(res, "Failed to load admin stores");
  return (data.stores ?? []).map(normalizeStore);
}

export async function decideAutopartsStore(
  id: number,
  body: { decision: string; notes?: string },
): Promise<void> {
  const res = await fetch(`/api/autoparts/admin/stores/${id}/review`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseJson(res, "Decision failed");
}

/* ─── Pro Max: orders / favorites / reviews / admin ─────────────────────── */

export type AutopartsOrder = {
  id: number;
  buyerId: number;
  sellerId: number;
  storeId: number;
  listingId: number;
  offerId?: number | null;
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
  shippingName?: string | null;
  shippingPhone?: string | null;
  shippingCity?: string | null;
  shippingAddress?: string | null;
  listingCountry?: string | null;
  deliveryId?: number | null;
  buyerNote?: string | null;
  paidAt?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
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
  ownerRepliedAt?: string | null;
  status: string;
  createdAt?: string;
};

export type AutopartsPartOffer = {
  id: number;
  requestId: number;
  storeId: number;
  merchantId: number;
  listingId?: number | null;
  message: string;
  priceMinor?: number | null;
  currency: string;
  status: string;
  createdAt?: string;
};

export async function createAutopartsOrder(body: Record<string, unknown>): Promise<AutopartsOrder> {
  const res = await fetch("/api/autoparts/orders", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Could not create order");
  return data.order;
}

export async function payAutopartsOrder(
  id: number,
  body?: { idempotencyKey?: string },
): Promise<{ order: AutopartsOrder; payment: unknown }> {
  const res = await fetch(`/api/autoparts/orders/${id}/pay`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body ?? {}),
  });
  return parseJson(res, "Payment failed");
}

export async function verifyAutopartsOrderPayment(id: number): Promise<{
  order: AutopartsOrder | null;
  paymentStatus?: string;
  orderStatus?: string;
  reconciled?: boolean;
}> {
  const res = await fetch(`/api/autoparts/orders/${id}/verify-payment`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  return parseJson(res, "Could not verify payment");
}

export async function fetchMyAutopartsOrders(): Promise<AutopartsOrder[]> {
  const res = await fetch("/api/autoparts/orders/me", { headers: authHeaders() });
  const data = await parseJson<{ orders?: AutopartsOrder[] }>(res, "Failed to load orders");
  return data.orders ?? [];
}

export async function fetchStoreAutopartsOrders(): Promise<AutopartsOrder[]> {
  const res = await fetch("/api/autoparts/orders/store", { headers: authHeaders() });
  const data = await parseJson<{ orders?: AutopartsOrder[] }>(res, "Failed to load store orders");
  return data.orders ?? [];
}

export async function fetchAutopartsOrder(id: number | string): Promise<AutopartsOrder> {
  const res = await fetch(`/api/autoparts/orders/${id}`, { headers: authHeaders() });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Order not found");
  return data.order;
}

export async function shipAutopartsOrder(
  id: number,
  body: { carrier?: string; trackingNumber?: string },
): Promise<AutopartsOrder> {
  const res = await fetch(`/api/autoparts/orders/${id}/ship`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Ship failed");
  return data.order;
}

export async function confirmAutopartsOrderDelivered(id: number): Promise<AutopartsOrder> {
  const res = await fetch(`/api/autoparts/orders/${id}/confirm-delivered`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  const data = await parseJson<{ order: AutopartsOrder }>(res, "Confirm failed");
  return data.order;
}

export async function submitAutopartsOrderReview(
  id: number,
  body: { overallRating: number; comment?: string },
): Promise<AutopartsReview> {
  const res = await fetch(`/api/autoparts/orders/${id}/review`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ review: AutopartsReview }>(res, "Review failed");
  return data.review;
}

export async function acceptAutopartsOffer(
  id: number,
  body?: Record<string, unknown>,
): Promise<{ order: AutopartsOrder; offer: AutopartsPartOffer }> {
  const res = await fetch(`/api/autoparts/part-offers/${id}/accept`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body ?? {}),
  });
  return parseJson(res, "Accept failed");
}

export async function declineAutopartsOffer(id: number): Promise<AutopartsPartOffer> {
  const res = await fetch(`/api/autoparts/part-offers/${id}/decline`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  const data = await parseJson<{ offer: AutopartsPartOffer }>(res, "Decline failed");
  return data.offer;
}

export async function fetchAutopartsRequestOffers(requestId: number): Promise<{
  request: AutopartsPartRequest;
  offers: AutopartsPartOffer[];
}> {
  const res = await fetch(`/api/autoparts/part-requests/${requestId}/offers`, { headers: authHeaders() });
  return parseJson(res, "Failed to load offers");
}

export async function addAutopartsFavoriteStore(id: number): Promise<void> {
  const res = await fetch(`/api/autoparts/favorites/stores/${id}`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) await parseJson(res, "Favorite failed");
}

export async function removeAutopartsFavoriteStore(id: number): Promise<void> {
  const res = await fetch(`/api/autoparts/favorites/stores/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) await parseJson(res, "Unfavorite failed");
}

export async function fetchAutopartsFavorites(): Promise<AutopartsStore[]> {
  const res = await fetch("/api/autoparts/favorites", { headers: authHeaders() });
  const data = await parseJson<{ stores?: any[] }>(res, "Failed to load favorites");
  return (data.stores ?? [])
    .map(normalizeStore)
    .filter((store) => !store.status || store.status === "approved");
}

export async function fetchOpenAutopartsRequests(): Promise<AutopartsPartRequest[]> {
  const res = await fetch("/api/autoparts/part-requests", { headers: authHeaders() });
  const data = await parseJson<{ requests?: AutopartsPartRequest[] }>(res, "Failed to load open requests");
  return data.requests ?? [];
}

export async function createAutopartsOffer(
  requestId: number,
  body: { price: number; currency?: string; message?: string; listingId?: number },
): Promise<AutopartsPartOffer> {
  const res = await fetch(`/api/autoparts/part-requests/${requestId}/offers`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ offer: AutopartsPartOffer }>(res, "Could not send offer");
  return data.offer;
}

export async function createAutopartsListingFitment(
  listingId: number | string,
  body: { make: string; model: string; yearFrom?: number | null; yearTo?: number | null; engine?: string | null; status?: string },
) {
  const res = await fetch(`/api/autoparts/listings/me/${listingId}/fitment`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Failed to save fitment");
}

export async function fetchAutopartsStoreReviews(storeId: number): Promise<AutopartsReview[]> {
  const res = await fetch(`/api/autoparts/stores/${storeId}/reviews`, { headers: authHeaders(false) });
  const data = await parseJson<{ reviews?: AutopartsReview[] }>(res, "Failed to load reviews");
  return data.reviews ?? [];
}

export async function replyToAutopartsReview(id: number, reply: string): Promise<AutopartsReview> {
  const res = await fetch(`/api/autoparts/reviews/${id}/reply`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ reply }),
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

export async function fetchAutopartsCenterRevenue(
  storeId: number,
  params?: { from?: string; to?: string },
): Promise<{
  byCurrency?: AutopartsCurrencyRevenue[];
  currency: string;
  total: number;
  totalMinor?: number;
  breakdown?: { collected?: number; outstanding?: number; refunded?: number };
  series: Array<{ day: string; total: number; count: number }>;
}> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  const res = await fetch(`/api/autoparts/center/${storeId}/revenue?${qs}`, { headers: authHeaders() });
  return parseJson(res, "Failed to load revenue");
}

export async function fetchAutopartsAdminReports(status?: string): Promise<unknown[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`/api/autoparts/admin/reports${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ reports?: unknown[] }>(res, "Failed to load reports");
  return data.reports ?? [];
}

export async function fetchAutopartsAdminAudit(storeId?: number): Promise<unknown[]> {
  const qs = storeId != null ? `?storeId=${storeId}` : "";
  const res = await fetch(`/api/autoparts/admin/audit${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ logs?: unknown[] }>(res, "Failed to load audit");
  return data.logs ?? [];
}

export async function decideAutopartsReport(
  id: number,
  body: { decision: string },
): Promise<void> {
  const res = await fetch(`/api/autoparts/admin/reports/${id}/decide`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseJson(res, "Decision failed");
}

export async function createAutopartsReport(body: Record<string, unknown>): Promise<void> {
  const res = await fetch("/api/autoparts/reports", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseJson(res, "Report failed");
}
