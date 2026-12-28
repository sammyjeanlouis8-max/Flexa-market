/**
 * Cross-module global search — same DigitalOcean API as the website.
 * Returns authoritative module metadata and canonical detail routes.
 */
import { getApiBase } from "./api";

export type GlobalSearchModule =
  | "market"
  | "auto-parts"
  | "wholesale"
  | "services"
  | "digital-services"
  | "restaurant"
  | "beauty";

export type GlobalSearchHit = {
  id: number | string;
  module: GlobalSearchModule;
  title: string;
  description?: string | null;
  price?: number | null;
  currency?: string | null;
  image?: string | null;
  country?: string | null;
  city?: string | null;
  sellerId?: number | null;
  sellerName?: string | null;
  canonicalRoute: string;
  matchReason?: string;
};

export type GlobalSearchResponse = {
  query: string;
  country?: string | null;
  total: number;
  groups: Partial<Record<GlobalSearchModule, GlobalSearchHit[]>>;
  results: GlobalSearchHit[];
  error?: string;
  code?: string;
};

type AuthOpts = { token?: string | null; signal?: AbortSignal };

/** Map API canonical web routes to native Expo Router paths. */
export function nativeRouteForHit(hit: GlobalSearchHit): string {
  const id = String(hit.id);
  switch (hit.module) {
    case "market":
      return `/listing/${id}`;
    case "auto-parts":
      return `/autoparts/product/${id}`;
    case "wholesale":
      return `/wholesale/products/${id}`;
    case "services":
      return `/services/${id}`;
    case "digital-services":
      return `/services/digital/${id}`;
    case "restaurant":
      return `/restaurant/${id}`;
    case "beauty":
      return `/beauty/${id}`;
    default:
      return hit.canonicalRoute.replace(/^\/listings\//, "/listing/") || "/";
  }
}

export function moduleLabel(module: GlobalSearchModule): string {
  switch (module) {
    case "market":
      return "Flexa Market";
    case "auto-parts":
      return "Auto Parts";
    case "wholesale":
      return "Flexa Wholesale";
    case "services":
      return "Flexa Services";
    case "digital-services":
      return "Digital Services";
    case "restaurant":
      return "Flexa Restaurant";
    case "beauty":
      return "Séduire Beauty";
    default:
      return module;
  }
}

export async function fetchGlobalSearch(
  input: { q: string; country?: string | null; limit?: number },
  opts: AuthOpts = {},
): Promise<GlobalSearchResponse> {
  const params = new URLSearchParams();
  params.set("q", input.q.trim());
  if (input.country) params.set("country", input.country);
  if (input.limit) params.set("limit", String(input.limit));
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${getApiBase()}/search/global?${params.toString()}`, {
    headers,
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      query: input.q,
      total: 0,
      groups: {},
      results: [],
      error: data.error || `Search failed (${res.status})`,
      code: data.code,
    };
  }
  return {
    query: String(data.query || input.q),
    country: data.country ?? input.country ?? null,
    total: Number(data.total || 0),
    groups: data.groups || {},
    results: Array.isArray(data.results) ? data.results : [],
  };
}
