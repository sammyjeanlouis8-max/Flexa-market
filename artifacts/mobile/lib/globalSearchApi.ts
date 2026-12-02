/**
 * Cross-module global search — GET /search/global
 * Maps API hrefs onto Expo Router paths used in this app.
 */
import { getApiBase } from "./api";

export const GLOBAL_SEARCH_MODULES = [
  "market",
  "auto_parts",
  "wholesale",
  "restaurant",
  "beauty",
  "services",
  "digital_services",
] as const;

export type GlobalSearchModule = (typeof GLOBAL_SEARCH_MODULES)[number];

export type GlobalSearchResult = {
  id: string;
  recordId: number;
  title: string;
  price: number | null;
  currency: string;
  inventory?: number | null;
  seller?: string | null;
  country: string | null;
  imageUrl?: string | null;
  href: string;
  module: GlobalSearchModule;
};

export type GlobalSearchSection = {
  module: GlobalSearchModule;
  label: string;
  results: GlobalSearchResult[];
};

export type GlobalSearchResponse = {
  query: string;
  type: "text" | "barcode" | "qr";
  sections: GlobalSearchSection[];
  total: number;
};

type FetchOpts = {
  token?: string | null;
  signal?: AbortSignal;
};

/**
 * Convert API href (+ module) to an Expo Router pathname.
 * API uses `/listings/:id`; mobile uses `/listing/:id`.
 * Beauty/services offering-only hrefs fall back to module hubs when no detail route exists.
 */
export function mapGlobalSearchHrefToRoute(
  href: string,
  module?: GlobalSearchModule | string | null,
): string {
  const raw = String(href || "").trim();
  if (!raw) return "/search";

  const path = raw.startsWith("http")
    ? (() => {
        try {
          return new URL(raw).pathname;
        } catch {
          return raw;
        }
      })()
    : raw;
  const clean = path.split("?")[0].replace(/\/+$/, "") || "/";

  const listing = clean.match(/^\/listings?\/(\d+)$/i);
  if (listing) return `/listing/${listing[1]}`;

  const wholesale = clean.match(/^\/wholesale\/products\/(\d+)$/i);
  if (wholesale) return `/wholesale/products/${wholesale[1]}`;

  const restaurant = clean.match(/^\/restaurant\/(\d+)$/i);
  if (restaurant) return `/restaurant/${restaurant[1]}`;

  const beautyBiz = clean.match(/^\/beauty\/(\d+)$/i);
  if (beautyBiz) return `/beauty/${beautyBiz[1]}`;

  const beautySvc = clean.match(/^\/beauty\/service\/(\d+)$/i);
  if (beautySvc) {
    // No native beauty/service/:id screen — open beauty hub.
    return "/beauty";
  }

  const servicesBiz = clean.match(/^\/services\/(\d+)$/i);
  if (servicesBiz) return `/services/${servicesBiz[1]}`;

  const servicesOffering = clean.match(/^\/services\/service\/(\d+)$/i);
  if (servicesOffering) return "/services";

  const digital = clean.match(/^\/digital-services\/(\d+)$/i);
  if (digital) return `/digital-services/${digital[1]}`;

  if (clean === "/digital-services" || module === "digital_services") {
    return clean.startsWith("/digital-services") ? clean : "/digital-services";
  }

  // Already an app-native path we know about
  if (
    clean.startsWith("/wholesale") ||
    clean.startsWith("/restaurant") ||
    clean.startsWith("/beauty") ||
    clean.startsWith("/services") ||
    clean.startsWith("/listing") ||
    clean.startsWith("/digital-services") ||
    clean.startsWith("/search")
  ) {
    return clean;
  }

  switch (module) {
    case "wholesale":
      return "/wholesale";
    case "restaurant":
      return "/restaurant";
    case "beauty":
      return "/beauty";
    case "services":
      return "/services";
    case "digital_services":
      return "/digital-services";
    case "auto_parts":
    case "market":
    default:
      return "/search";
  }
}

export async function fetchGlobalSearch(
  params: {
    q: string;
    country?: string | null;
    limit?: number;
    modules?: GlobalSearchModule[] | string;
    type?: "text" | "barcode" | "qr";
    barcode?: string | null;
  },
  opts: FetchOpts = {},
): Promise<GlobalSearchResponse> {
  const q = new URLSearchParams();
  q.set("q", params.q.trim());
  if (params.country) q.set("country", params.country);
  if (params.limit) q.set("limit", String(params.limit));
  if (params.type) q.set("type", params.type);
  if (params.barcode) q.set("barcode", params.barcode);
  if (params.modules) {
    q.set(
      "modules",
      Array.isArray(params.modules) ? params.modules.join(",") : params.modules,
    );
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  const res = await fetch(`${getApiBase()}/search/global?${q}`, {
    headers,
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Global search failed (${res.status})`);
  }
  return data as GlobalSearchResponse;
}
