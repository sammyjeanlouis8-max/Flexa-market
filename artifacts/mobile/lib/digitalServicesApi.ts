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
  rejectionReason?: string | null;
  checkoutEnabled?: boolean;
  updatedAt?: string;
  startingPriceCents?: number | null;
  startingCurrency?: string | null;
  avgRating?: number;
  reviewCount?: number;
  sellerLevel?: string | null;
  sellerCompletedOrders?: number;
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

export type DigitalReview = {
  id: number;
  rating: number;
  comment?: string | null;
  createdAt?: string;
  reviewerName?: string | null;
  listingTitle?: string | null;
};

export type DigitalPortfolioProject = {
  id: number;
  userId?: number;
  title: string;
  description?: string;
  images: string[];
  status?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type DigitalProviderProfile = {
  userId: number;
  displayName: string;
  username?: string | null;
  headline?: string | null;
  bio?: string | null;
  skills?: string[];
  languages?: string[];
  country?: string | null;
  professionalCategory?: string | null;
  locationPublic?: string | null;
  availability?: string | null;
  experienceText?: string | null;
  portfolioUrls?: string[];
  avatarUrl?: string | null;
  coverPhotoUrl?: string | null;
  coverPosition?: number;
  isPublic?: boolean;
  isOwner?: boolean;
  sellerLevel?: string | null;
  sellerCompletedOrders?: number;
  avgRating?: number;
  reviewCount?: number;
  memberSince?: string;
  updatedAt?: string;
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

function mapListing(raw: DigitalListing & Record<string, unknown>): DigitalListing {
  return {
    id: Number(raw.id),
    sellerId: Number(raw.sellerId ?? raw.seller_id) || undefined,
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
    rejectionReason: (raw.rejectionReason as string | null | undefined) ?? null,
    checkoutEnabled: false,
    updatedAt: (raw.updatedAt ?? raw.updated_at) as string | undefined,
    startingPriceCents:
      raw.startingPriceCents != null || raw.starting_price_cents != null
        ? Number(raw.startingPriceCents ?? raw.starting_price_cents)
        : null,
    startingCurrency: (raw.startingCurrency ?? raw.starting_currency ?? "USD") as string,
    avgRating: Number(raw.avgRating ?? raw.avg_rating ?? 0) || 0,
    reviewCount: Number(raw.reviewCount ?? raw.review_count ?? 0) || 0,
    sellerLevel: (raw.sellerLevel ?? raw.seller_level ?? "New") as string,
    sellerCompletedOrders: Number(raw.sellerCompletedOrders ?? raw.seller_completed_orders ?? 0) || 0,
  };
}

export async function fetchDigitalProviderProfile(
  userIdOrUsername: number | string,
  opts: AuthOpts = {},
): Promise<DigitalProviderProfile> {
  const key = encodeURIComponent(String(userIdOrUsername).replace(/^@/, ""));
  const res = await fetch(`${getApiBase()}/services/digital/profiles/${key}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson(res, "Provider profile not found");
}

export async function fetchDigitalProviderReviews(
  userIdOrUsername: number | string,
  opts: AuthOpts = {},
): Promise<{
  avgRating: number;
  reviewCount: number;
  distribution: Record<string, number>;
  reviews: DigitalReview[];
}> {
  const key = encodeURIComponent(String(userIdOrUsername).replace(/^@/, ""));
  const res = await fetch(`${getApiBase()}/services/digital/profiles/${key}/reviews`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    avgRating?: number;
    reviewCount?: number;
    distribution?: Record<string, number>;
    reviews?: DigitalReview[];
  }>(res, "Could not load reviews");
  return {
    avgRating: Number(data.avgRating) || 0,
    reviewCount: Number(data.reviewCount) || 0,
    distribution: data.distribution ?? {},
    reviews: data.reviews ?? [],
  };
}

export async function fetchDigitalProviderPortfolio(
  userIdOrUsername: number | string,
  opts: AuthOpts = {},
): Promise<DigitalPortfolioProject[]> {
  const key = encodeURIComponent(String(userIdOrUsername).replace(/^@/, ""));
  const res = await fetch(`${getApiBase()}/services/digital/profiles/${key}/portfolio`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ projects?: DigitalPortfolioProject[] }>(
    res,
    "Could not load portfolio",
  );
  return (data.projects || []).map((p) => ({
    id: Number(p.id),
    userId: p.userId != null ? Number(p.userId) : undefined,
    title: String(p.title || ""),
    description: p.description || "",
    images: Array.isArray(p.images) ? p.images.filter(Boolean) : [],
    status: p.status,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  }));
}

export async function createDigitalPortfolioProject(
  body: { title: string; description?: string; images?: string[] },
  opts: AuthOpts,
): Promise<DigitalPortfolioProject> {
  const res = await fetch(`${getApiBase()}/services/digital/portfolio`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ project?: DigitalPortfolioProject }>(res, "Could not create project");
  if (!data.project) throw new Error("Could not create project");
  return data.project;
}

export async function updateDigitalPortfolioProject(
  id: number,
  body: { title: string; description?: string; images?: string[]; status?: string },
  opts: AuthOpts,
): Promise<DigitalPortfolioProject> {
  const res = await fetch(`${getApiBase()}/services/digital/portfolio/${id}`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ project?: DigitalPortfolioProject }>(res, "Could not update project");
  if (!data.project) throw new Error("Could not update project");
  return data.project;
}

export async function deleteDigitalPortfolioProject(id: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/services/digital/portfolio/${id}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  await parseJson(res, "Could not delete project");
}

export async function upsertDigitalProviderProfile(
  body: {
    displayName: string;
    headline?: string;
    bio?: string;
    skills?: string[];
    languages?: string[];
    country?: string;
    professionalCategory?: string;
    locationPublic?: string;
    availability?: string;
    experienceText?: string;
    portfolioUrls?: string[];
    avatarUrl?: string | null;
    coverPhotoUrl?: string | null;
    coverPosition?: number;
    username?: string;
    isPublic?: boolean;
  },
  opts: AuthOpts,
): Promise<{ profile?: Record<string, unknown> }> {
  const res = await fetch(`${getApiBase()}/services/digital/profile`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not save profile");
}

export async function updateDigitalProviderCover(
  coverPhotoUrl: string,
  opts: AuthOpts,
): Promise<{ profile?: Record<string, unknown> }> {
  const res = await fetch(`${getApiBase()}/services/digital/profile/cover`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ coverPhotoUrl }),
    signal: opts.signal,
  });
  return parseJson(res, "Could not update cover");
}

export async function fetchDigitalProviderFavorites(
  opts: AuthOpts,
): Promise<number[]> {
  const res = await fetch(`${getApiBase()}/services/digital/favorites/providers`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { providerIds?: number[] };
  return (data.providerIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

export async function setDigitalProviderFavorite(
  providerId: number,
  favorited: boolean,
  opts: AuthOpts,
): Promise<void> {
  const res = await fetch(`${getApiBase()}/services/digital/providers/${providerId}/favorite`, {
    method: favorited ? "POST" : "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  if (!res.ok && res.status !== 404) {
    await parseJson(res, "Could not update favorite");
  }
}

export async function fetchDigitalListings(
  params: {
    q?: string;
    country?: string;
    category?: string;
    limit?: number;
    offset?: number;
    mine?: boolean;
    sellerId?: number;
  } = {},
  opts: AuthOpts = {},
): Promise<DigitalListing[]> {
  const page = await fetchDigitalListingsPage(params, opts);
  return page.listings;
}

export async function fetchDigitalListingsPage(
  params: {
    q?: string;
    country?: string;
    category?: string;
    limit?: number;
    offset?: number;
    mine?: boolean;
    sellerId?: number;
  } = {},
  opts: AuthOpts = {},
): Promise<{ listings: DigitalListing[]; hasMore: boolean; offset: number; limit: number }> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.country) qs.set("country", params.country);
  if (params.category?.trim()) qs.set("category", params.category.trim());
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.offset != null) qs.set("offset", String(params.offset));
  if (params.mine) qs.set("mine", "1");
  if (params.sellerId != null) qs.set("sellerId", String(params.sellerId));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${getApiBase()}/services/digital/listings${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    listings?: Array<DigitalListing & Record<string, unknown>>;
    hasMore?: boolean;
    offset?: number;
    limit?: number;
    error?: string;
  }>(res, "Failed to load digital listings");
  const listings = (data.listings ?? []).map(mapListing);
  const limit = Number(data.limit ?? params.limit ?? 20) || 20;
  return {
    listings,
    hasMore: data.hasMore != null ? !!data.hasMore : listings.length >= limit,
    offset: Number(data.offset ?? params.offset ?? 0) || 0,
    limit,
  };
}

export async function fetchDigitalListing(
  id: number,
  opts: AuthOpts = {},
): Promise<{ listing: DigitalListing; packages: DigitalPackage[]; reviews: DigitalReview[] }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    listing?: DigitalListing & Record<string, unknown>;
    packages?: DigitalPackage[];
    reviews?: Array<Record<string, unknown>>;
    error?: string;
  }>(res, "Listing not found");
  if (!data.listing) throw new Error("Listing not found");
  return {
    listing: mapListing(data.listing),
    packages: data.packages ?? [],
    reviews: (data.reviews ?? []).map((r) => ({
      id: Number(r.id),
      rating: Number(r.rating) || 0,
      comment: (r.comment as string | null | undefined) ?? null,
      createdAt: (r.createdAt ?? r.created_at) as string | undefined,
      reviewerName: (r.reviewerName ?? r.reviewer_name) as string | null | undefined,
    })),
  };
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
    price?: number;
    deliveryDays?: number;
    revisions?: number;
    includes?: string;
    packages?: Array<Record<string, unknown>>;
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

/** Soft-delete a gig (owner only). Hidden from public browse afterward. */
export async function deleteDigitalListing(id: number, opts: AuthOpts): Promise<void> {
  await updateDigitalListing(id, { status: "deleted" }, opts);
}

export async function putDigitalPackages(
  listingId: number,
  packages: Array<Record<string, unknown>>,
  opts: AuthOpts,
): Promise<{ ok?: boolean }> {
  const res = await fetch(`${getApiBase()}/services/digital/listings/${listingId}/packages`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify({ packages }),
    signal: opts.signal,
  });
  return parseJson(res, "Could not save packages");
}

export async function createDigitalOrder(
  body: { listingId: number; packageId: number; requirements?: string },
  opts: AuthOpts & { idempotencyKey?: string },
): Promise<{ id?: number; status?: string }> {
  const res = await fetch(`${getApiBase()}/services/digital/orders`, {
    method: "POST",
    headers: {
      ...headers(opts.token),
      ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not create order");
}

/** Open (or resume) a digital-services chat — never uses market listing conversations. */
export async function startDigitalServicesConversation(
  body: { sellerId: number; listingId?: number | null },
  opts: AuthOpts,
): Promise<{ id: number }> {
  const res = await fetch(`${getApiBase()}/services/digital/conversations`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({
      sellerId: body.sellerId,
      listingId: body.listingId ?? undefined,
    }),
    signal: opts.signal,
  });
  return parseJson(res, "Could not start conversation");
}

export type DigitalOrder = {
  id: number;
  status: string;
  amount_cents?: number;
  amountCents?: number;
  currency?: string;
  listing_title?: string;
  listingTitle?: string;
  requirements?: string | null;
  seller_id?: number;
  sellerId?: number;
  buyer_id?: number;
  buyerId?: number;
};

export type DigitalOrderFile = {
  id: number;
  fileName?: string;
  file_name?: string;
  downloadUrl?: string | null;
  kind?: string;
};

export async function fetchDigitalOrders(
  role: "buyer" | "seller",
  opts: AuthOpts,
): Promise<DigitalOrder[]> {
  const res = await fetch(`${getApiBase()}/services/digital/orders?role=${role}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ orders?: DigitalOrder[] }>(res, "Could not load orders");
  return data.orders ?? [];
}

export async function fetchDigitalOrder(
  orderId: number,
  opts: AuthOpts,
): Promise<DigitalOrder> {
  const res = await fetch(`${getApiBase()}/services/digital/orders/${orderId}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ order?: DigitalOrder }>(res, "Order not found");
  if (!data.order) throw new Error("Order not found");
  return data.order;
}

export async function fetchDigitalOrderFiles(
  orderId: number,
  opts: AuthOpts,
): Promise<DigitalOrderFile[]> {
  const res = await fetch(`${getApiBase()}/services/digital/orders/${orderId}/files`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ files?: DigitalOrderFile[] }>(res, "Could not load files");
  return data.files ?? [];
}

export async function patchDigitalOrder(
  orderId: number,
  body: { status: string },
  opts: AuthOpts,
): Promise<DigitalOrder> {
  const res = await fetch(`${getApiBase()}/services/digital/orders/${orderId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ order?: DigitalOrder }>(res, "Could not update order");
  return data.order ?? ({ id: orderId, status: body.status } as DigitalOrder);
}

export async function postDigitalOrderFile(
  orderId: number,
  body: { objectPath: string; fileName: string; mimeType?: string; kind?: string },
  opts: AuthOpts,
): Promise<void> {
  const res = await fetch(`${getApiBase()}/services/digital/orders/${orderId}/files`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  await parseJson(res, "Could not upload delivery file");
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
