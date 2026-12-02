/**
 * Digital Services browse client — /api/digital-services/*
 * Checkout stays gated via digitalServicesAccess (Phase 10).
 */
import { getApiBase } from "./api";
import {
  DIGITAL_SERVICES_CHECKOUT_ENABLED,
  DIGITAL_SERVICES_PUBLIC_LAUNCH,
  isDigitalServicesCheckoutEnabled,
} from "./digitalServicesAccess";

export type DigitalServiceCategory = {
  id: number;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  sortOrder?: number;
  isActive?: boolean;
};

export type DigitalServicePackage = {
  id: number;
  listingId: number;
  tier: string;
  title: string;
  description?: string | null;
  priceMinor: number;
  currency: string;
  deliveryDays?: number | null;
  revisions?: number | null;
  sortOrder?: number;
};

export type DigitalServiceListing = {
  id: number;
  freelancerId: number;
  categoryId: number;
  title: string;
  description: string;
  tags?: string[] | null;
  status: string;
  isSinglePrice?: boolean;
  currency: string;
  coverImageUrl?: string | null;
  galleryUrls?: string[] | null;
  avgRating?: number | null;
  ratingCount?: number | null;
  orderCount?: number | null;
  publishedAt?: string | null;
  packages?: DigitalServicePackage[];
  freelancer?: {
    id: number;
    displayName: string;
    headline?: string | null;
    avgRating?: number | null;
    ratingCount?: number | null;
    country?: string | null;
    identityStatus?: string | null;
  } | null;
  shippingAddressRequired?: boolean;
};

export type DigitalServicesLaunch = {
  native: boolean;
  publicLaunch: boolean;
  checkoutEnabled: boolean;
  section: string;
  parentMenu: string;
  shippingAddressRequired: boolean;
  note?: string | null;
};

type FetchOpts = {
  token?: string | null;
  signal?: AbortSignal;
};

async function apiFetch(path: string, opts: FetchOpts = {}) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  return fetch(`${getApiBase()}${path}`, { headers, signal: opts.signal });
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchDigitalServicesLaunch(
  opts: FetchOpts = {},
): Promise<DigitalServicesLaunch> {
  const res = await apiFetch("/digital-services/launch", opts);
  const data = await readJson(res);
  if (!res.ok) {
    // Soft fallback so browse UI still works offline of API shape.
    return {
      native: true,
      publicLaunch: DIGITAL_SERVICES_PUBLIC_LAUNCH,
      checkoutEnabled: DIGITAL_SERVICES_CHECKOUT_ENABLED,
      section: "digital",
      parentMenu: "services",
      shippingAddressRequired: false,
      note: isDigitalServicesCheckoutEnabled()
        ? null
        : "Checkout disabled until compliance Phase 10 review completes",
    };
  }
  return {
    native: Boolean(data.native ?? true),
    publicLaunch: Boolean(data.publicLaunch ?? DIGITAL_SERVICES_PUBLIC_LAUNCH),
    checkoutEnabled: Boolean(data.checkoutEnabled ?? DIGITAL_SERVICES_CHECKOUT_ENABLED),
    section: String(data.section || "digital"),
    parentMenu: String(data.parentMenu || "services"),
    shippingAddressRequired: Boolean(data.shippingAddressRequired),
    note: data.note ?? null,
  };
}

export async function fetchDigitalServiceCategories(
  opts: FetchOpts = {},
): Promise<DigitalServiceCategory[]> {
  const res = await apiFetch("/digital-services/categories", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Categories failed (${res.status})`);
  return Array.isArray(data.categories) ? data.categories : Array.isArray(data) ? data : [];
}

export async function fetchDigitalServiceListings(
  params: {
    q?: string;
    categorySlug?: string;
    categoryId?: number;
    limit?: number;
    offset?: number;
  } = {},
  opts: FetchOpts = {},
): Promise<{ listings: DigitalServiceListing[]; total: number }> {
  const q = new URLSearchParams();
  if (params.q) q.set("q", params.q);
  if (params.categorySlug) q.set("categorySlug", params.categorySlug);
  if (params.categoryId != null) q.set("categoryId", String(params.categoryId));
  if (params.limit != null) q.set("limit", String(params.limit));
  if (params.offset != null) q.set("offset", String(params.offset));
  const qs = q.toString();
  const res = await apiFetch(`/digital-services/listings${qs ? `?${qs}` : ""}`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Listings failed (${res.status})`);
  return {
    listings: Array.isArray(data.listings) ? data.listings : [],
    total: Number(data.total ?? 0),
  };
}

export async function fetchDigitalServiceListing(
  id: number | string,
  opts: FetchOpts = {},
): Promise<DigitalServiceListing> {
  const res = await apiFetch(`/digital-services/listings/${id}`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Listing ${id} failed (${res.status})`);
  return (data.listing ?? data) as DigitalServiceListing;
}

export function formatDigitalMoney(priceMinor: number, currency = "USD"): string {
  const amount = Number(priceMinor || 0) / 100;
  const cur = currency === "HTG" ? "G" : currency === "DOP" ? "RD$" : "$";
  return `${cur}${amount.toLocaleString(undefined, {
    minimumFractionDigits: amount % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}
