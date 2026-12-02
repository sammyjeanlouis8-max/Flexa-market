/**
 * Cross-module global search client (Market, Auto Parts, Wholesale, etc.).
 */

import { getCurrentSessionToken } from "@/lib/sessionToken";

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

/** Modules shown under marketplace listing results (market is already listed above). */
export const GLOBAL_SEARCH_CROSS_MODULES: GlobalSearchModule[] = [
  "auto_parts",
  "wholesale",
  "restaurant",
  "beauty",
  "services",
  "digital_services",
];

const MODULE_FALLBACK_LABELS: Record<GlobalSearchModule, string> = {
  market: "Flexa Market",
  auto_parts: "Auto Parts",
  wholesale: "Wholesale",
  restaurant: "Restaurant",
  beauty: "Beauty",
  services: "Services",
  digital_services: "Digital Services",
};

export function globalSearchModuleLabel(module: GlobalSearchModule, apiLabel?: string): string {
  return (apiLabel && apiLabel.trim()) || MODULE_FALLBACK_LABELS[module] || module;
}

/**
 * Normalize API hrefs so Digital Services results land under the nested
 * Services hub (`/services/digital/...`) while preserving other modules.
 */
export function canonicalizeGlobalSearchHref(href: string, module?: GlobalSearchModule): string {
  const raw = String(href || "").trim();
  if (!raw) return raw;
  if (module === "digital_services" || raw.startsWith("/digital-services/")) {
    const id = raw.replace(/^\/digital-services\//, "").replace(/^\/services\/digital\//, "");
    if (id && !id.includes("/")) return `/services/digital/${id}`;
  }
  return raw;
}

function buildUrl(path: string): string {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function fetchGlobalSearch(opts: {
  q: string;
  country?: string | null;
  modules?: GlobalSearchModule[];
  limit?: number;
  type?: "text" | "barcode" | "qr";
  barcode?: string;
}): Promise<GlobalSearchResponse> {
  const q = opts.q.trim();
  const params = new URLSearchParams();
  params.set("q", q);
  if (opts.country) params.set("country", opts.country);
  if (opts.limit != null) params.set("limit", String(opts.limit));
  if (opts.type) params.set("type", opts.type);
  if (opts.barcode) params.set("barcode", opts.barcode);
  const modules = opts.modules?.length ? opts.modules : GLOBAL_SEARCH_CROSS_MODULES;
  params.set("modules", modules.join(","));

  const token = getCurrentSessionToken();
  const headers: HeadersInit = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(buildUrl(`/api/search/global?${params.toString()}`), { headers });
  const data = (await res.json().catch(() => ({}))) as GlobalSearchResponse & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    const err = new Error(data.error || `Global search failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data.code;
    throw err;
  }

  return {
    query: data.query ?? q,
    type: data.type ?? "text",
    total: data.total ?? 0,
    sections: (data.sections ?? []).map((section) => ({
      ...section,
      results: (section.results ?? []).map((r) => ({
        ...r,
        href: canonicalizeGlobalSearchHref(r.href, section.module),
      })),
    })),
  };
}
