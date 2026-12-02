/**
 * Digital Services client — remote freelance marketplace nested under Flexa Services.
 * Checkout remains gated by DIGITAL_SERVICES_CHECKOUT_ENABLED.
 */

import {
  DIGITAL_SERVICES_CHECKOUT_ENABLED,
  DIGITAL_SERVICES_PUBLIC_LAUNCH,
} from "@/lib/digitalServicesAccess";
import { getCurrentSessionToken } from "@/lib/sessionToken";

export type DigitalServiceCategory = {
  id: number;
  slug: string;
  nameEn: string;
  nameFr?: string | null;
  nameHt?: string | null;
  nameEs?: string | null;
  sortOrder?: number;
  isActive?: boolean;
};

export type DigitalServicePackage = {
  id: number;
  listingId: number;
  tier: string;
  priceMinor: number;
  description: string;
  deliverables?: string[] | null;
  deliveryDays?: number | null;
  revisions?: number | null;
  features?: string[] | null;
  extras?: unknown;
  sortOrder?: number;
};

export type DigitalFreelancerProfile = {
  id: number;
  userId?: number;
  displayName: string;
  headline?: string | null;
  bio?: string | null;
  skills?: string[];
  languages?: Array<{ code: string; level?: string }>;
  portfolio?: Array<{ title?: string; url?: string; imageUrl?: string; description?: string }>;
  country?: string | null;
  status?: string;
  avgRating?: number | null;
  ratingCount?: number | null;
  identityStatus?: string | null;
};

export type DigitalServiceListing = {
  id: number;
  freelancerId: number;
  categoryId: number | null;
  title: string;
  description: string;
  tags?: string[];
  status: string;
  isSinglePrice?: boolean;
  currency: string;
  coverImageUrl?: string | null;
  galleryUrls?: string[];
  avgRating?: number | null;
  ratingCount?: number | null;
  orderCount?: number | null;
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  packages?: DigitalServicePackage[];
  freelancer?: Pick<
    DigitalFreelancerProfile,
    "id" | "displayName" | "headline" | "avgRating" | "ratingCount" | "country" | "identityStatus"
  > | null;
};

export type DigitalServicesLaunchInfo = {
  native: boolean;
  publicLaunch: boolean;
  checkoutEnabled: boolean;
  section: string;
  parentMenu: string;
  shippingAddressRequired: boolean;
  note: string | null;
};

function authHeaders(json = true): HeadersInit {
  const token = getCurrentSessionToken();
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

export function formatDigitalPrice(priceMinor: number, currency = "USD"): string {
  const amount = Number(priceMinor || 0) / 100;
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

export async function fetchDigitalServicesLaunch(): Promise<DigitalServicesLaunchInfo> {
  try {
    const res = await fetch("/api/digital-services/launch", { headers: authHeaders() });
    return parseJson(res, "Failed to load digital services launch info");
  } catch {
    return {
      native: true,
      publicLaunch: DIGITAL_SERVICES_PUBLIC_LAUNCH,
      checkoutEnabled: DIGITAL_SERVICES_CHECKOUT_ENABLED,
      section: "digital",
      parentMenu: "services",
      shippingAddressRequired: false,
      note: DIGITAL_SERVICES_CHECKOUT_ENABLED
        ? null
        : "Checkout disabled until compliance Phase 10 review completes",
    };
  }
}

export async function fetchDigitalServiceCategories(): Promise<DigitalServiceCategory[]> {
  const res = await fetch("/api/digital-services/categories", { headers: authHeaders() });
  const data = await parseJson<{ categories?: DigitalServiceCategory[] }>(
    res,
    "Failed to load categories",
  );
  return data.categories ?? [];
}

export async function fetchDigitalServiceListings(params?: {
  q?: string;
  categorySlug?: string;
  categoryId?: number;
  limit?: number;
  offset?: number;
}): Promise<{ listings: DigitalServiceListing[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.categorySlug) qs.set("categorySlug", params.categorySlug);
  if (params?.categoryId != null) qs.set("categoryId", String(params.categoryId));
  if (params?.limit != null) qs.set("limit", String(params.limit));
  if (params?.offset != null) qs.set("offset", String(params.offset));
  const res = await fetch(`/api/digital-services/listings?${qs.toString()}`, {
    headers: authHeaders(),
  });
  const data = await parseJson<{ listings?: DigitalServiceListing[]; total?: number }>(
    res,
    "Failed to load digital listings",
  );
  return { listings: data.listings ?? [], total: data.total ?? 0 };
}

export async function fetchDigitalServiceListing(
  id: number,
): Promise<{ listing: DigitalServiceListing }> {
  const res = await fetch(`/api/digital-services/listings/${id}`, { headers: authHeaders() });
  return parseJson(res, "Failed to load listing");
}

export async function fetchMyDigitalFreelancerProfile(): Promise<DigitalFreelancerProfile | null> {
  const res = await fetch("/api/digital-services/freelancer/me", { headers: authHeaders() });
  if (res.status === 404) return null;
  const data = await parseJson<{ profile: DigitalFreelancerProfile }>(
    res,
    "Failed to load freelancer profile",
  );
  return data.profile;
}

export async function registerDigitalFreelancer(body: {
  displayName: string;
  headline?: string;
  bio?: string;
  skills?: string[];
  languages?: Array<{ code: string; level?: string }>;
  country?: string | null;
  termsAccepted?: boolean;
}): Promise<{ profile: DigitalFreelancerProfile; deduped?: boolean }> {
  const res = await fetch("/api/digital-services/freelancer/register", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Failed to register freelancer");
}
