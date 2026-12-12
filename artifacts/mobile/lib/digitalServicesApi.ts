/**
 * Flexa Digital Services — native REST client (same DigitalOcean API as website).
 * Checkout remains disabled until store billing is enabled platform-wide.
 */
import { getApiBase } from "./api";

export type DigitalListing = {
  id: number;
  sellerId?: number;
  sellerName?: string | null;
  sellerAvatar?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
  subcategory?: string | null;
  keywords?: string[];
  coverImage?: string | null;
  gallery?: string[];
  country?: string | null;
  language?: string | null;
  status?: string;
  checkoutEnabled?: boolean;
  updatedAt?: string;
  startingPriceCents?: number | null;
  startingCurrency?: string | null;
};

export type DigitalPackage = {
  id: number;
  tier: string;
  title: string;
  description?: string | null;
  price_cents?: number;
  price?: number;
  currency?: string;
  delivery_days?: number;
  revisions?: number;
  features?: string[];
};

type AuthOpts = { token?: string | null; signal?: AbortSignal };

function headers(token?: string | null): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export async function fetchDigitalListings(
  params: { q?: string; country?: string; limit?: number; mine?: boolean } = {},
  opts: AuthOpts = {},
): Promise<DigitalListing[]> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.country) qs.set("country", params.country);
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.mine) qs.set("mine", "1");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${getApiBase()}/services/digital/listings${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ listings?: Array<DigitalListing & Record<string, unknown>>; error?: string }>(
    res,
    "Failed to load digital listings",
  );
  return (data.listings ?? []).map((raw) => ({
    id: Number(raw.id),
    sellerId: Number(raw.sellerId ?? raw.seller_id) || undefined,
    sellerName: (raw.sellerName ?? raw.seller_name) as string | null | undefined,
    title: String(raw.title ?? ""),
    description: (raw.description as string | null | undefined) ?? null,
    category: (raw.category as string | null | undefined) ?? null,
    subcategory: (raw.subcategory as string | null | undefined) ?? null,
    coverImage: (raw.coverImage ?? raw.cover_image) as string | null | undefined,
    gallery: (raw.gallery as string[] | undefined) ?? [],
    country: (raw.country as string | null | undefined) ?? null,
    language: (raw.language as string | null | undefined) ?? null,
    status: (raw.status as string | undefined) ?? undefined,
    checkoutEnabled: false,
    updatedAt: (raw.updatedAt ?? raw.updated_at) as string | undefined,
    startingPriceCents:
      raw.startingPriceCents != null || raw.starting_price_cents != null
        ? Number(raw.startingPriceCents ?? raw.starting_price_cents)
        : null,
    startingCurrency: (raw.startingCurrency ?? raw.starting_currency ?? "USD") as string,
  }));
}

export async function fetchDigitalListing(
  id: number,
  opts: AuthOpts = {},
): Promise<{ listing: DigitalListing; packages: DigitalPackage[] }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    listing?: DigitalListing & Record<string, unknown>;
    packages?: DigitalPackage[];
    error?: string;
  }>(res, "Listing not found");
  if (!data.listing) throw new Error("Listing not found");
  const raw = data.listing;
  const listing: DigitalListing = {
    id: Number(raw.id),
    sellerId: Number(raw.seller_id ?? raw.sellerId) || undefined,
    sellerName: (raw.sellerName ?? raw.seller_name) as string | null | undefined,
    sellerAvatar: (raw.sellerAvatar ?? raw.seller_avatar) as string | null | undefined,
    title: String(raw.title ?? ""),
    description: (raw.description as string | null | undefined) ?? null,
    category: (raw.category as string | null | undefined) ?? null,
    subcategory: (raw.subcategory as string | null | undefined) ?? null,
    coverImage: (raw.coverImage ?? raw.cover_image) as string | null | undefined,
    gallery: (raw.gallery as string[] | undefined) ?? [],
    country: (raw.country as string | null | undefined) ?? null,
    language: (raw.language as string | null | undefined) ?? null,
    status: (raw.status as string | undefined) ?? undefined,
    checkoutEnabled: false,
    startingPriceCents:
      raw.startingPriceCents != null || raw.starting_price_cents != null
        ? Number(raw.startingPriceCents ?? raw.starting_price_cents)
        : null,
    startingCurrency: (raw.startingCurrency ?? raw.starting_currency ?? "USD") as string,
  };
  return { listing, packages: data.packages ?? [] };
}

export function formatDigitalStartingPrice(listing: DigitalListing): string | null {
  const cents = Number(listing.startingPriceCents);
  if (!Number.isFinite(cents) || cents <= 0) return null;
  const currency = listing.startingCurrency || "USD";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(0)} ${currency}`;
  }
}

export async function createDigitalListing(
  body: {
    title: string;
    description?: string;
    category?: string;
    language?: string;
    coverImage?: string;
    gallery?: string[];
    country?: string;
    status?: string;
  },
  opts: AuthOpts,
): Promise<{ id?: number; status?: string }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not create listing");
}

export async function updateDigitalListing(
  id: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<{ ok?: boolean; status?: string }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not update listing");
}

export async function assistDigitalListing(
  body: { language?: string; notes: string },
  opts: AuthOpts,
): Promise<{
  suggestion?: {
    title?: string;
    description?: string;
    category?: string;
  };
  title?: string;
  description?: string;
  category?: string;
}> {
  const res = await fetch(`${getApiBase()}/services/digital/ai/listing-assist`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "AI assist unavailable");
}

export function formatDigitalPackagePrice(pkg: DigitalPackage): string {
  const cents = Number(pkg.price_cents ?? (pkg.price != null ? Number(pkg.price) * 100 : 0));
  const amount = cents / 100;
  const currency = pkg.currency || "USD";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
