/** Digital Services client — reuses DO API; checkout always disabled. */
import { getApiBase } from "./api";

type AuthOpts = { token?: string | null };

function authHeaders(token?: string | null, json = true): HeadersInit {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || fallback);
  }
  return data as T;
}

export type DigitalListing = {
  id: number;
  sellerId?: number;
  sellerName?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
  coverImage?: string | null;
  gallery?: string[];
  country?: string | null;
  language?: string | null;
  status?: string;
  checkoutEnabled?: boolean;
  updatedAt?: string;
};

export async function fetchDigitalListings(
  params: { q?: string; country?: string; mine?: boolean; limit?: number } = {},
  opts: AuthOpts = {},
): Promise<DigitalListing[]> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.country) qs.set("country", params.country);
  if (params.mine) qs.set("mine", "1");
  if (params.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`${getApiBase()}/services/digital/listings?${qs}`, {
    headers: authHeaders(opts.token),
  });
  const data = await parseJson<{ listings?: DigitalListing[] }>(res, "Failed to load digital services");
  return data.listings ?? [];
}

export async function fetchDigitalListing(
  id: number | string,
  opts: AuthOpts = {},
): Promise<{ listing: DigitalListing; packages: unknown[] }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings/${id}`, {
    headers: authHeaders(opts.token),
  });
  return parseJson(res, "Listing not found");
}

export async function createDigitalListing(
  body: Record<string, unknown>,
  opts: AuthOpts = {},
): Promise<{ id: number; status: string }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings`, {
    method: "POST",
    headers: authHeaders(opts.token),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not create listing");
}

export async function assistDigitalListing(
  notes: string,
  language: string,
  opts: AuthOpts = {},
): Promise<{ suggestion?: Record<string, unknown> }> {
  const res = await fetch(`${getApiBase()}/services/digital/ai/listing-assist`, {
    method: "POST",
    headers: authHeaders(opts.token),
    body: JSON.stringify({ notes, language }),
  });
  return parseJson(res, "AI assist unavailable");
}
