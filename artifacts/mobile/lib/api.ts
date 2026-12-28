/**
 * Shared Flexa Market API helpers — DigitalOcean production ingress.
 * Never embeds secrets; JWT is passed by callers when needed.
 */
import { getBaseUrl as authBaseUrl } from "../context/AuthContext";
import { withNativeStoreHeaders } from "./nativeStoreUa";

export function getApiBase(): string {
  return authBaseUrl();
}

export type Listing = {
  deliveryMethod?: string | null;
  shippingCarriers?: string[] | null;
  isFavorited?: boolean;
  id: number;
  title: string;
  description?: string;
  price: number | string;
  currency?: string;
  images?: string[];
  city?: string | null;
  location?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number | null;
  category?: string | null;
  categorySlug?: string | null;
  condition?: string | null;
  status?: string | null;
  isBoosted?: boolean;
  favoriteCount?: number;
  viewCount?: number;
  sellerId?: number;
  sellerName?: string | null;
  sellerAvatar?: string | null;
  isOwner?: boolean;
  /** Optional product attribute (e.g. shoe size, clothing size). */
  itemSize?: string | null;
  moderationStatus?: string | null;
  moderationReason?: string | null;
  lifecycleStatus?: string | null;
  sellerIsVerified?: boolean;
  /** 0–5 seller rating from listing detail API */
  sellerRating?: number | null;
  sellerReviewCount?: number | null;
  createdAt?: string;
  stockQuantity?: number | null;
  listingVideoUrl?: string | null;
  boostVideoUrl?: string | null;
  /** Truthful "why this product" reason codes from personalized feed. */
  recommendationReasons?: string[];
};

export type HomeStats = {
  totalListings: number;
  totalUsers: number;
  categoryCounts: { category: string; count: number }[];
  recentListings: Listing[];
  featuredListings: Listing[];
  flexaFamilyListings: Listing[];
};

export type ListingsPage = {
  listings: Listing[];
  total: number;
  page: number;
  totalPages: number;
};

type FetchOpts = {
  token?: string | null;
  signal?: AbortSignal;
};

async function apiFetch(path: string, opts: FetchOpts = {}) {
  const headers = withNativeStoreHeaders({
    Accept: "application/json",
  });
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${getApiBase()}${path}`, {
    headers,
    signal: opts.signal,
  });
  return res;
}

export async function fetchHomeStats(
  country: string | null | undefined,
  opts: FetchOpts & { allCountries?: boolean } = {},
): Promise<HomeStats> {
  const q = new URLSearchParams();
  if (opts.allCountries) {
    /* Super Admin All Countries — omit country so stats are unscoped */
  } else if (country) {
    q.set("country", country);
  }
  const suffix = q.toString() ? `?${q}` : "";
  const res = await apiFetch(`/stats/home${suffix}`, opts);
  if (!res.ok) throw new Error(`Home stats failed (${res.status})`);
  return res.json();
}

export async function fetchListings(
  params: {
    /** Omit / empty with allCountries for Super Admin worldwide browse. */
    country?: string | null;
    allCountries?: boolean;
    q?: string;
    page?: number;
    limit?: number;
    category?: string;
    /** When true, server filters isBoosted (Flexa Picks / boosted feed). */
    boosted?: boolean;
    /** Geographic expansion: nearby → city → state → country. */
    scope?: "nearby" | "city" | "state" | "country";
    /** Stable catalog pagination, without Home discovery pins. */
    catalogBrowse?: boolean;
  },
  opts: FetchOpts = {},
): Promise<ListingsPage> {
  const q = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 20),
  });
  if (params.allCountries) {
    /* admin: no country = all markets */
  } else if (params.country) {
    q.set("country", params.country);
  }
  if (params.q) q.set("q", params.q);
  if (params.category) q.set("category", params.category);
  if (params.boosted) q.set("boosted", "true");
  if (params.scope) q.set("scope", params.scope);
  if (params.catalogBrowse) q.set("catalogBrowse", "1");
  const res = await apiFetch(`/listings?${q}`, opts);
  if (!res.ok) throw new Error(`Listings failed (${res.status})`);
  return res.json();
}

export async function fetchListing(
  id: number | string,
  opts: FetchOpts & { country?: string | null } = {},
): Promise<Listing> {
  // Production gate: GET /listings/:id returns 400 COUNTRY_REQUIRED without ?country=
  const country = (opts.country || "").trim();
  const q = country ? `?${new URLSearchParams({ country }).toString()}` : "";
  const path = `/listings/${id}${q}`;
  let res = await apiFetch(path, opts);
  // Recheck a potentially cached 404 once with the same account and market.
  if (res.status === 404 && !opts.signal?.aborted) {
    res = await apiFetch(`${path}${q ? "&" : "?"}_refresh=${Date.now()}`, opts);
  }
  if (!res.ok) {
    let detail = "";
    let code: string | undefined;
    let listingCountry: string | undefined;
    try {
      const body = (await res.json()) as {
        error?: string;
        code?: string;
        listingCountry?: string;
      };
      detail = body.error || body.code || "";
      code = body.code;
      listingCountry = body.listingCountry;
    } catch {
      /* ignore */
    }
    const err = new Error(
      detail || `Listing ${id} failed (${res.status})`,
    ) as Error & { status?: number; code?: string; listingCountry?: string };
    err.status = res.status;
    if (res.status === 404 && detail === "Listing not found") {
      err.code = "LISTING_NOT_FOUND";
    } else if (code) err.code = code;
    else if (detail.includes("COUNTRY") || detail.toLowerCase().includes("country")) {
      err.code = "COUNTRY_REQUIRED";
    }
    if (listingCountry) err.listingCountry = listingCountry;
    throw err;
  }
  const data = await res.json();
  // Some endpoints wrap as { listing }; others return the row directly.
  return (data?.listing ?? data) as Listing;
}

export async function fetchCategories(opts: FetchOpts = {}) {
  const res = await apiFetch(`/categories`, opts);
  if (!res.ok) throw new Error(`Categories failed (${res.status})`);
  return res.json();
}

export async function fetchHomePicks(token: string, signal: AbortSignal): Promise<Listing[]> {
  const page = await fetchPersonalizedFeed({ limit: 20, mode: "for_you" }, token, signal);
  return page.listings;
}

export type PersonalizedFeedPage = {
  listings: Listing[];
  searches?: string[];
  pagination: {
    nextCursor: string | null;
    hasMore: boolean;
    limit: number;
  };
  personalized: boolean;
  degraded?: boolean;
  feedMode?: string;
};

export async function fetchPersonalizedFeed(
  params: {
    cursor?: string;
    limit?: number;
    mode?: string;
    sessionId?: string;
    category?: string;
    /** Viewer marketplace country — helps when profile country is missing/ISO. */
    country?: string | null;
  },
  token: string,
  signal?: AbortSignal,
): Promise<PersonalizedFeedPage> {
  const qs = new URLSearchParams();
  qs.set("limit", String(params.limit ?? 20));
  qs.set("mode", params.mode ?? "for_you");
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.sessionId) qs.set("sessionId", params.sessionId);
  if (params.category) qs.set("category", params.category);
  if (params.country) qs.set("country", params.country);

  const res = await apiFetch(`/listings/personalized?${qs.toString()}`, {
    token,
    signal,
  });
  if (!res.ok) {
    throw new Error("PERSONALIZED_FEED_UNAVAILABLE");
  }
  const data = await res.json();
  return {
    listings: Array.isArray(data.listings) ? data.listings : [],
    searches: Array.isArray(data.searches) ? data.searches : [],
    pagination: {
      nextCursor: data.pagination?.nextCursor ?? null,
      hasMore: data.pagination?.hasMore === true,
      limit: data.pagination?.limit ?? 20,
    },
    personalized: data.personalized === true,
    degraded: data.degraded === true,
    feedMode: data.feedMode,
  };
}

export async function postRecommendationFeedback(
  token: string,
  body: { listingId: number; action: "not_interested" | "hide_listing" | "hide_seller" | "undo" },
  signal?: AbortSignal,
): Promise<void> {
  const headers = withNativeStoreHeaders({
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  });
  const res = await fetch(`${getApiBase()}/recommendations/feedback`, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("FEEDBACK_FAILED");
}

export async function recordHomeSearch(
  token: string,
  query: string,
  category: string | null,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(getApiBase() + "/listings/search-history", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: query.trim().slice(0, 120),
        category,
      }),
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Best-effort boost impression — mirrors web Home /listings/:id/impression. */
export async function recordListingBoostImpression(
  listingId: number,
  opts: FetchOpts = {},
): Promise<void> {
  try {
    const headers = withNativeStoreHeaders({ Accept: "application/json" });
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    await fetch(`${getApiBase()}/listings/${listingId}/impression`, {
      method: "POST",
      headers,
      signal: opts.signal,
    });
  } catch {
    /* ignore */
  }
}

/** Best-effort boost analytics event (impression / click / …). */
export async function recordBoostAnalyticsEvent(
  listingId: number,
  type: string,
  opts: FetchOpts & { source?: string; country?: string | null } = {},
): Promise<void> {
  try {
    const headers = withNativeStoreHeaders({
      Accept: "application/json",
      "Content-Type": "application/json",
    });
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    await fetch(`${getApiBase()}/boost-analytics/events`, {
      method: "POST",
      headers,
      signal: opts.signal,
      body: JSON.stringify({
        listingId,
        type,
        source: opts.source ?? "home_hero",
        device: "mobile",
        country: opts.country ?? null,
      }),
    });
  } catch {
    /* ignore */
  }
}
