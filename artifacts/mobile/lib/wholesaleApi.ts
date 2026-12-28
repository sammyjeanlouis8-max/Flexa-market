/**
 * Native Flexa Wholesale API client — same Market JWT session as the rest of the app.
 * No WebView. Chat-only wholesale (no cart / checkout).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApiBase } from "./api";
import { isWholesaleQaListing } from "./wholesaleTaxonomy";
import { isWholesaleConfigComplete } from "./wholesalePackaging";

export type WholesaleTier = {
  id?: number;
  minQuantity: number;
  maxQuantity: number | null;
  unitPrice: number;
};

export type WholesaleWarehouse = {
  id: number;
  sellerId: number;
  sellerName?: string | null;
  name: string;
  country: string;
  region: string | null;
  city: string;
  address: string | null;
  postalCode?: string | null;
  placeId?: string | null;
  addressSource?: "manual" | "suggestion" | string | null;
  email?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  description?: string | null;
  photos?: string[];
  latitude: number | null;
  longitude: number | null;
  warehouseType?: "commercial" | "private" | string;
  addressVisibility?: "public" | "private" | string;
  acceptsCustomers?: boolean;
  documents?: string[];
  verificationStatus: string;
  verificationMethod?: string | null;
  verificationReason?: string | null;
  verificationEvidence?: Record<string, unknown> | null;
  verifiedAt: string | null;
  rejectionReason?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WholesaleProduct = {
  favorited?: boolean;
  id: number;
  title: string;
  description: string;
  unitPrice: number;
  currency: string;
  images: string[];
  videos: string[];
  featured?: boolean;
  category: string | null;
  country: string | null;
  city: string | null;
  warehouseId: number | null;
  warehouseName: string | null;
  warehouseCity: string | null;
  warehouse?: WholesaleWarehouse | null;
  minOrderQty: number;
  wholesaleUnitType: string;
  itemsPerPackage: number;
  quantityIncrement: number;
  wholesaleConfigComplete?: boolean;
  stockQuantity: number;
  stockVisible?: boolean;
  sku: string | null;
  status: string;
  reviewStatus?: string | null;
  autoApproveAt?: string | null;
  contactOnly: boolean;
  offersLocalDelivery: boolean;
  offersWarehousePickup: boolean;
  sellerId: number;
  sellerName: string | null;
  sellerAvatar: string | null;
  /** Server-authoritative: viewer owns or manages this listing. */
  viewerIsOwner?: boolean;
  tiers: WholesaleTier[];
  createdAt: string;
  updatedAt: string;
};

export type WholesaleSellerProfile = {
  id: number;
  userId: number;
  businessName: string;
  bio: string;
  phone: string | null;
  website: string | null;
  plan: string;
  onboardingComplete: boolean;
  verificationStatus: string;
  hours: Record<string, unknown>;
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type WholesaleInquiryDetail = {
  id: number;
  buyerId: number;
  sellerId: number;
  productId: number | null;
  qty: number;
  message: string;
  status: string;
  quotedUnitPrice: number | null;
  conversationId: number | null;
  createdAt: string;
  updatedAt: string;
  product?: WholesaleProduct | null;
  buyer?: { id: number; name: string; avatar: string | null } | null;
  seller?: { id: number; name: string; avatar: string | null } | null;
};

export type WholesaleInventoryRow = {
  id: number;
  warehouseId: number;
  warehouseName: string;
  warehouseCountry: string;
  productId: number;
  productTitle: string;
  sku: string | null;
  stockQuantity: number;
  productStatus: string;
  updatedAt: string;
};

export type WholesaleSellerStats = {
  listings: { active: number; draft: number; archived: number };
  warehouses: { total: number; verified: number; pending?: number; rejected?: number; active?: number };
  openInquiries: number;
  sellableCountries: string[];
};

export type WholesalePagination = {
  limit: number;
  offset: number;
  total: number;
  hasMore: boolean;
};

type AuthOpts = { token?: string | null; signal?: AbortSignal };

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function headers(token?: string | null): HeadersInit {
  const h: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export async function fetchWholesaleProductsPage(
  params: {
    q?: string;
    country?: string;
    city?: string;
    category?: string;
    warehouseId?: number;
    featured?: boolean;
    mine?: boolean;
    status?: string;
    minPrice?: number;
    maxPrice?: number;
    maxMoq?: number;
    inStockOnly?: boolean;
    limit?: number;
    offset?: number;
    page?: number;
  } | undefined,
  opts: AuthOpts,
): Promise<{ products: WholesaleProduct[]; pagination: WholesalePagination; countryFilter?: string | null }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.country) qs.set("country", params.country);
  if (params?.city) qs.set("city", params.city);
  if (params?.category) qs.set("category", params.category);
  if (params?.warehouseId) qs.set("warehouseId", String(params.warehouseId));
  if (params?.featured) qs.set("featured", "1");
  if (params?.mine) qs.set("mine", "1");
  if (params?.status) qs.set("status", params.status);
  for (const key of ["minPrice", "maxPrice", "maxMoq"] as const) {
    if (params?.[key] != null) {
      qs.set(key, String(params[key]));
    }
  }
  if (params?.inStockOnly) {
    qs.set("inStockOnly", "1");
  }
  if (params?.limit != null) qs.set("limit", String(params.limit));
  if (params?.offset != null) qs.set("offset", String(params.offset));
  if (params?.page != null) qs.set("page", String(params.page));
  const res = await fetch(`${getApiBase()}/wholesale/products?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load wholesale products");
  const raw: WholesaleProduct[] = data.products ?? [];
  // Belt-and-suspenders: Accueil never shows QA fixtures or retail MOQ=1, even for Super Admin.
  const products = params?.mine
    ? raw
    : raw.filter(
        (p) =>
          isWholesaleConfigComplete(p) &&
          !isWholesaleQaListing({
            title: p.title,
            description: p.description,
            sellerName: p.sellerName,
            sku: p.sku,
          }),
      );
  return {
    products,
    pagination: data.pagination ?? {
      limit: params?.limit ?? 20,
      offset: params?.offset ?? 0,
      total: products.length,
      hasMore: false,
    },
    countryFilter: data.countryFilter ?? params?.country ?? null,
  };
}

export async function fetchAdminWholesaleProducts(
  params: { country?: string; status?: string; q?: string; page: number },
  opts: AuthOpts,
): Promise<{ rows: WholesaleProduct[]; hasMore: boolean }> {
  const qs = new URLSearchParams({ limit: "30", offset: String((params.page - 1) * 30) });
  if (params.country) qs.set("country", params.country);
  if (params.status) qs.set("status", params.status);
  if (params.q) qs.set("q", params.q);
  const res = await fetch(`${getApiBase()}/wholesale/admin/products?${qs}`, {
    headers: headers(opts.token), signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok || !Array.isArray(data.products)) throw new Error(data.error || "Failed to load admin products");
  return { rows: data.products, hasMore: data.pagination?.hasMore === true };
}

export async function fetchWholesaleProducts(
  params: {
    q?: string;
    country?: string;
    category?: string;
    warehouseId?: number;
    mine?: boolean;
    status?: string;
    limit?: number;
    offset?: number;
  } | undefined,
  opts: AuthOpts,
): Promise<WholesaleProduct[]> {
  const page = await fetchWholesaleProductsPage(params, opts);
  return page.products;
}

export async function fetchWholesaleProduct(
  id: number,
  opts: AuthOpts & { country?: string; admin?: boolean },
): Promise<WholesaleProduct> {
  const qs = new URLSearchParams();
  if (opts.admin) qs.set("admin", "1");
  if (opts.country) qs.set("country", opts.country);
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`${getApiBase()}/wholesale/products/${id}${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Product not found");
  return data.product;
}

export async function createWholesaleProduct(
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<WholesaleProduct> {
  const res = await fetch(`${getApiBase()}/wholesale/products`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not create product");
  return data.product;
}

export async function patchWholesaleProduct(
  id: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<WholesaleProduct> {
  const res = await fetch(`${getApiBase()}/wholesale/products/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    const err = new Error(data.error || "Could not update product") as Error & {
      status?: number;
      body?: unknown;
    };
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data.product;
}


export async function publishWholesaleProduct(id: number, opts: AuthOpts): Promise<WholesaleProduct> {
  return patchWholesaleProduct(id, { status: "active" }, opts);
}

export async function unpublishWholesaleProduct(id: number, opts: AuthOpts): Promise<WholesaleProduct> {
  return patchWholesaleProduct(id, { status: "hidden" }, opts);
}

export async function archiveWholesaleProduct(id: number, opts: AuthOpts): Promise<WholesaleProduct> {
  return patchWholesaleProduct(id, { status: "archived" }, opts);
}

export async function restoreWholesaleProduct(id: number, opts: AuthOpts): Promise<WholesaleProduct> {
  return patchWholesaleProduct(id, { status: "draft" }, opts);
}

export async function fetchWarehouseById(
  id: number,
  opts: AuthOpts & { country?: string },
): Promise<WholesaleWarehouse> {
  const qs = new URLSearchParams();
  if (opts.country) qs.set("country", opts.country);
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/${id}${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Warehouse not found");
  return data.warehouse;
}

export async function fetchWarehousesPage(
  params: {
    mine?: boolean;
    country?: string;
    verified?: boolean;
    admin?: boolean;
    status?: string;
    limit?: number;
    offset?: number;
  } | undefined,
  opts: AuthOpts,
): Promise<{ warehouses: WholesaleWarehouse[]; pagination: WholesalePagination }> {
  const qs = new URLSearchParams();
  if (params?.mine) qs.set("mine", "1");
  if (params?.country) qs.set("country", params.country);
  if (params?.verified === false) qs.set("verified", "0");
  if (params?.admin) qs.set("admin", "1");
  if (params?.status) qs.set("status", params.status);
  if (params?.limit != null) qs.set("limit", String(params.limit));
  if (params?.offset != null) qs.set("offset", String(params.offset));
  const res = await fetch(`${getApiBase()}/wholesale/warehouses?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load warehouses");
  return { warehouses: data.warehouses ?? [], pagination: data.pagination ?? { limit: 20, offset: 0, total: 0, hasMore: false } };
}

export async function fetchWarehouses(
  params: Parameters<typeof fetchWarehousesPage>[0],
  opts: AuthOpts,
): Promise<WholesaleWarehouse[]> {
  return (await fetchWarehousesPage(params, opts)).warehouses;
}

export type WholesaleMapPin = {
  id: number;
  sellerId: number;
  sellerName: string | null;
  name: string;
  country: string;
  city: string;
  latitude: number;
  longitude: number;
  approximate?: boolean;
};

/** Map-only pins (rounded GPS / city approx) — does not leak street coords on list APIs. */
export async function fetchWarehouseMapPins(
  params: { country?: string } | undefined,
  opts: AuthOpts,
): Promise<WholesaleMapPin[]> {
  const qs = new URLSearchParams();
  if (params?.country) qs.set("country", params.country);
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/map-pins?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load map pins");
  return Array.isArray(data.pins) ? data.pins : [];
}

export async function searchWarehouseAddresses(
  query: string,
  country: string,
  opts: AuthOpts,
): Promise<Array<{ id: string; label: string; country: string }>> {
  const qs = new URLSearchParams({ q: query, country });
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/address-search?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Address search unavailable");
  return Array.isArray(data.results) ? data.results : [];
}

export async function resolveWarehouseAddress(
  id: string,
  country: string,
  opts: AuthOpts,
): Promise<{
  country: string;
  address: string;
  postalCode: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
}> {
  const qs = new URLSearchParams({ id, country });
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/address-resolve?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Address resolve failed");
  return data.details;
}

export async function createWarehouse(
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<WholesaleWarehouse> {
  const res = await fetch(`${getApiBase()}/wholesale/warehouses`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw warehouseSaveError(data, "Could not create warehouse");
  return data.warehouse;
}

export async function patchWarehouse(
  id: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<WholesaleWarehouse> {
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw warehouseSaveError(data, "Could not update warehouse");
  return data.warehouse;
}

function warehouseSaveError(data: { error?: string; message?: string; fields?: Record<string, string> }, fallback: string): Error {
  const field = data.fields ? Object.values(data.fields).find((value) => typeof value === "string" && value) : "";
  if (field) return new Error(field);
  if (typeof data.message === "string" && data.message.trim()) return new Error(data.message);
  return new Error(data.error || fallback);
}

export async function fetchInventory(opts: AuthOpts & { warehouseId?: number }): Promise<{
  inventory: WholesaleInventoryRow[];
  warehouses: WholesaleWarehouse[];
}> {
  const qs = new URLSearchParams();
  if (opts.warehouseId) qs.set("warehouseId", String(opts.warehouseId));
  const res = await fetch(`${getApiBase()}/wholesale/inventory?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load inventory");
  return { inventory: data.inventory ?? [], warehouses: data.warehouses ?? [] };
}

export async function patchInventoryStock(
  id: number,
  stockQuantity: number,
  opts: AuthOpts,
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/inventory/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ stockQuantity }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not update stock");
}

export async function fetchSellerStats(opts: AuthOpts): Promise<WholesaleSellerStats> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/stats`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load seller stats");
  return data as WholesaleSellerStats;
}

export async function fetchFavorites(
  opts: AuthOpts & { country?: string; limit?: number; offset?: number },
): Promise<{ products: WholesaleProduct[]; pagination: WholesalePagination }> {
  const qs = new URLSearchParams();
  if (opts.country) qs.set("country", opts.country);
  if (opts.limit != null) qs.set("limit", String(opts.limit));
  if (opts.offset != null) qs.set("offset", String(opts.offset));
  const res = await fetch(`${getApiBase()}/wholesale/favorites?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load favorites");
  return {
    products: (data.favorites ?? []).map((f: any) => f.product),
    pagination: data.pagination ?? { limit: 20, offset: 0, total: 0, hasMore: false },
  };
}

export async function addFavorite(
  productId: number,
  opts: AuthOpts & { country?: string },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/favorites`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ productId, country: opts.country }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not favorite");
}

export async function removeFavorite(productId: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/favorites/${productId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not unfavorite");
}

export type WholesaleSocialComment = {
  id: number;
  body: string;
  createdAt: string;
  updatedAt?: string;
  user: { id: number; name: string; avatar: string | null };
  canDelete?: boolean;
};

export type WholesaleProductSocial = {
  likes: number;
  liked: boolean;
  count: number;
  comments: WholesaleSocialComment[];
  next: number | null;
};

export function emptyWholesaleProductSocial(): WholesaleProductSocial {
  return { likes: 0, liked: false, count: 0, comments: [], next: null };
}

export async function fetchWholesaleProductSocial(
  productId: number,
  opts: AuthOpts & { country?: string; offset?: number; limit?: number } = {},
): Promise<WholesaleProductSocial> {
  const qs = new URLSearchParams();
  if (opts.country) qs.set("country", opts.country);
  if (opts.offset != null) qs.set("offset", String(opts.offset));
  if (opts.limit != null) qs.set("limit", String(opts.limit));
  const q = qs.toString();
  const res = await fetch(
    `${getApiBase()}/wholesale/products/${productId}/social${q ? `?${q}` : ""}`,
    { headers: headers(opts.token), signal: opts.signal },
  );
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load social");
  return {
    likes: Number(data.likes ?? 0),
    liked: !!data.liked,
    count: Number(data.count ?? 0),
    comments: Array.isArray(data.comments) ? data.comments : [],
    next: data.next == null ? null : Number(data.next),
  };
}

export async function postWholesaleProductSocial(
  productId: number,
  body:
    | { action: "like" }
    | { action: "unlike" }
    | { action: "comment"; body: string }
    | { action: "delete" | "report"; commentId: number },
  opts: AuthOpts & { country?: string },
): Promise<WholesaleProductSocial> {
  const res = await fetch(`${getApiBase()}/wholesale/products/${productId}/social`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ ...body, country: opts.country }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not update social");
  return {
    likes: Number(data.likes ?? 0),
    liked: !!data.liked,
    count: Number(data.count ?? 0),
    comments: Array.isArray(data.comments) ? data.comments : [],
    next: data.next == null ? null : Number(data.next),
  };
}

export async function fetchInquiries(
  role: "buyer" | "seller",
  opts: AuthOpts,
): Promise<Array<{
  id: number;
  productId: number | null;
  productTitle: string | null;
  productImageUrl?: string | null;
  qty: number;
  message: string;
  status: string;
  quotedUnitPrice: number | null;
  conversationId: number | null;
  createdAt: string;
  updatedAt?: string;
}>> {
  const res = await fetch(`${getApiBase()}/wholesale/inquiries?role=${role}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load inquiries");
  return data.inquiries ?? [];
}

export async function fetchAdminOverview(opts: AuthOpts & { country?: string }): Promise<{
  products: { active: number; draft: number; total: number };
  warehouses: { pending: number; verified: number; total: number };
  sellers: number;
  publicLaunch: boolean;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/overview?${new URLSearchParams(opts.country ? { country: opts.country } : {})}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load admin overview");
  return data;
}

/** Start / reuse a wholesale chat (conversationType=wholesale). Seeds "From Flexa Wholesale". */
export async function startWholesaleChat(
  input: { sellerId: number; productId: number; productTitle: string; qty?: number },
  opts: AuthOpts,
): Promise<{ id: number }> {
  const res = await fetch(`${getApiBase()}/wholesale/conversations`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(input),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not start wholesale chat");
  return { id: Number(data.id) };
}

/** Buyer quotation request → existing buyer-seller wholesale conversation. */
export async function requestWholesaleQuote(
  input: {
    sellerId: number;
    productId: number;
    qty: number;
    deliveryLocation?: string;
    preferredDeliveryDate?: string;
    additionalRequirements?: string;
  },
  opts: AuthOpts,
): Promise<{ conversationId: number; inquiry: { id: number } }> {
  const res = await fetch(`${getApiBase()}/wholesale/quote-requests`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(input),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not send quotation request");
  return { conversationId: Number(data.conversationId), inquiry: data.inquiry };
}

export async function fetchWholesaleQuotation(id: number, opts: AuthOpts): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/quotations/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Quotation not found");
  return data;
}

export async function respondWholesaleQuotation(
  id: number,
  body: { action: "accept" | "decline" | "request_changes"; note?: string; acceptTerms?: boolean; expectedVersion?: number },
  opts: AuthOpts,
): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/quotations/${id}/respond`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    throw new Error(
      data.code === "QUOTE_CHANGED" && data.total != null
        ? `${data.error || "Quotation changed"} New total: ${data.total} ${data.currency || ""}`.trim()
        : (data.error || "Could not respond"),
    );
  }
  return data.quotation;
}

export async function checkoutWholesalePayment(
  id: number,
  body: { method: "stripe" | "fm_card"; acceptTerms: boolean },
  opts: AuthOpts,
): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/payment-requests/${id}/checkout`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Checkout failed");
  return data;
}

export async function fetchWholesalePaymentRequest(id: number, opts: AuthOpts): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/payment-requests/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Payment request not found");
  return data.paymentRequest;
}

export async function fetchWholesaleOrders(
  role: "buyer" | "seller" | "all",
  opts: AuthOpts,
  page = 1,
): Promise<{ orders: any[]; hasMore: boolean }> {
  const res = await fetch(`${getApiBase()}/wholesale/orders?role=${role}&page=${page}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load orders");
  if (!Array.isArray(data?.orders)) throw new Error("Invalid order list");
  return { orders: data.orders, hasMore: data.hasMore === true };
}

export async function fetchWholesaleOrder(id: number, opts: AuthOpts): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/orders/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Order not found");
  return data;
}

export async function patchWholesaleOrderStatus(
  id: number,
  body: { status: string; note?: string; trackingRef?: string },
  opts: AuthOpts,
): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/orders/${id}/status`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not update order");
  return data.order;
}

export async function shipWholesaleOrder(
  id: number,
  body: { carrier?: string; trackingNumber?: string },
  opts: AuthOpts,
): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/orders/${id}/ship`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not ship order");
  return data.order;
}

export async function confirmWholesaleOrderDelivered(id: number, opts: AuthOpts): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/orders/${id}/confirm-delivered`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not confirm delivery");
  return data.order;
}

export async function submitWholesaleOrderReview(
  id: number,
  body: { overallRating: number; comment?: string },
  opts: AuthOpts,
): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/orders/${id}/review`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not submit review");
  return data.review;
}

export async function fetchWholesaleSellerReviews(opts: AuthOpts): Promise<any[]> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/reviews`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load reviews");
  return data.reviews ?? [];
}

export async function replyWholesaleReview(
  id: number,
  reply: string,
  opts: AuthOpts,
): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/reviews/${id}/reply`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ reply }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not reply");
  return data.review;
}

export async function sendWholesalePaymentRequest(quotationId: number, opts: AuthOpts): Promise<any> {
  const res = await fetch(`${getApiBase()}/wholesale/quotations/${quotationId}/payment-request`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not create payment request");
  return data;
}

export function priceForQty(product: WholesaleProduct, qty: number): number {
  const sorted = [...(product.tiers ?? [])].sort((a, b) => b.minQuantity - a.minQuantity);
  for (const tier of sorted) {
    const inMin = qty >= tier.minQuantity;
    const inMax = tier.maxQuantity == null || qty <= tier.maxQuantity;
    if (inMin && inMax) return tier.unitPrice;
  }
  return product.unitPrice;
}

export {
  WHOLESALE_PACKAGING_TYPES,
  clampWholesaleQty,
  totalItemsForQty,
  isWholesaleConfigComplete,
  normalizePackagingType,
} from "./wholesalePackaging";

export function formatMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export type WholesaleSellerSettings = {
  company: string;
  chatAuto: boolean;
  showStock: boolean;
  logoUrl?: string | null;
  coverUrl?: string | null;
  hours?: Record<string, string>;
};

/** Real SoT: GET/PUT /wholesale/seller/settings (not /seller/profile). */
export async function fetchSellerSettings(opts: AuthOpts): Promise<WholesaleSellerSettings> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/settings`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load seller settings");
  return data.settings as WholesaleSellerSettings;
}

export async function putSellerSettings(
  body: {
    company: string;
    chatAuto: boolean;
    showStock: boolean;
    logoUrl?: string | null;
    coverUrl?: string | null;
    hours?: Record<string, string>;
  },
  opts: AuthOpts,
): Promise<WholesaleSellerSettings> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/settings`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not update settings");
  return data.settings as WholesaleSellerSettings;
}

/** Compatibility: map settings → profile-shaped object for older screens. */
export async function fetchSellerProfile(opts: AuthOpts): Promise<WholesaleSellerProfile> {
  const settings = await fetchSellerSettings(opts);
  const now = new Date().toISOString();
  return {
    id: 0,
    userId: 0,
    businessName: settings.company || "",
    bio: "",
    phone: null,
    website: null,
    plan: "free",
    onboardingComplete: !!settings.company,
    verificationStatus: "unverified",
    hours: settings.hours || {},
    settings: {
      notifyQuotes: true,
      notifyChat: true,
      autoReply: false,
      showStock: settings.showStock,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export async function patchSellerProfile(
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<WholesaleSellerProfile> {
  const current = await fetchSellerSettings(opts);
  const company =
    typeof body.businessName === "string"
      ? body.businessName
      : typeof body.company === "string"
        ? body.company
        : current.company;
  const showStock =
    typeof (body as any).showStock === "boolean"
      ? (body as any).showStock
      : typeof (body.settings as any)?.showStock === "boolean"
        ? (body.settings as any).showStock
        : current.showStock;
  const hours =
    body.hours && typeof body.hours === "object" && !Array.isArray(body.hours)
      ? (body.hours as Record<string, string>)
      : current.hours || {};
  await putSellerSettings(
    {
      company: String(company || "").trim().slice(0, 160),
      chatAuto: false,
      showStock: !!showStock,
      logoUrl: current.logoUrl ?? null,
      coverUrl: current.coverUrl ?? null,
      hours,
    },
    opts,
  );
  return fetchSellerProfile(opts);
}

export async function fetchSellerAnalytics(opts: AuthOpts): Promise<{
  products: { active: number; draft: number; featured: number; totalStock: number };
  inquiries: { open: number; quoted: number; closed: number; total: number };
  warehouses: { total: number; verified: number; pending: number };
  plan: string;
  verificationStatus: string;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/analytics`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load analytics");
  return {
    products: data.products,
    inquiries: data.inquiries,
    warehouses: data.warehouses,
    plan: data.plan ?? "free",
    verificationStatus: data.verificationStatus ?? "unverified",
  };
}

export async function fetchSellerCustomers(opts: AuthOpts): Promise<
  Array<{
    buyerId: number;
    buyerName: string | null;
    buyerAvatar: string | null;
    inquiries: number;
    lastAt: string;
  }>
> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/customers`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load customers");
  return data.customers ?? [];
}

export async function fetchSellerEarnings(opts: AuthOpts): Promise<{
  estimatedTotal: number;
  currency?: string;
  totals: Array<{ currency: string; total: number; totalMinor: number; orderCount: number }>;
  closedDeals: number;
  deals: Array<{
    id: number;
    publicRef?: string;
    status?: string;
    total?: number;
    currency?: string;
    fulfillmentMode?: string;
    paidAt?: string | null;
    createdAt?: string;
    productId?: number | null;
    qty?: number;
    quotedUnitPrice?: number | null;
    estimatedTotal?: number;
    updatedAt?: string;
  }>;
  connectReady: boolean;
  payoutsClaimed?: boolean | null;
  note: string;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/earnings`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load earnings");
  if (!Array.isArray(data.deals) || !Array.isArray(data.totals) || !Number.isInteger(data.closedDeals)) {
    throw new Error("Invalid earnings response");
  }
  return data;
}

export async function fetchSellerDocuments(opts: AuthOpts): Promise<
  Array<{ id: number; title: string; docType: string; fileUrl: string; status: string; createdAt: string }>
> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/documents`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load documents");
  return data.documents ?? [];
}

export async function createSellerDocument(
  body: { title: string; fileUrl: string; docType?: string },
  opts: AuthOpts,
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/documents`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not upload document");
}

export async function deleteSellerDocument(id: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/documents/${id}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not delete document");
}

export async function fetchSellerTeam(opts: AuthOpts): Promise<
  Array<{ id: number; email: string; role: string; status: string; memberUserId: number | null; createdAt: string }>
> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/team`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load team");
  return data.members ?? [];
}

export async function acceptSellerTeamInvite(
  opts: AuthOpts & { inviteId?: number },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/team/accept`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ inviteId: opts.inviteId }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not accept team invite");
}

export async function inviteSellerTeamMember(
  body: { email: string; role?: string },
  opts: AuthOpts,
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/team`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not invite member");
}

export async function removeSellerTeamMember(id: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/team/${id}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not remove member");
}

const COMPARE_KEY = "flexa_wholesale_compare_v1";
const COMPARE_LIMIT = 4;

async function readCompareIds(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(COMPARE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
  } catch {
    return [];
  }
}

async function writeCompareIds(ids: number[]): Promise<void> {
  await AsyncStorage.setItem(COMPARE_KEY, JSON.stringify(ids.slice(0, COMPARE_LIMIT)));
}

export async function fetchCompare(opts: AuthOpts & { country?: string }): Promise<WholesaleProduct[]> {
  const ids = await readCompareIds();
  const products: WholesaleProduct[] = [];
  for (const id of ids) {
    try {
      products.push(await fetchWholesaleProduct(id, opts));
    } catch {
      /* Drop products that are no longer visible. */
    }
  }
  return products;
}

export async function addCompare(productId: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/compare`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ productId }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not add to compare");
  const ids = await readCompareIds();
  if (!ids.includes(productId)) {
    if (ids.length >= COMPARE_LIMIT) throw new Error("Compare holds up to 4 products");
    ids.push(productId);
    await writeCompareIds(ids);
  }
}

export async function removeCompare(productId: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/compare/${productId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not remove from compare");
  const ids = (await readCompareIds()).filter((id) => id !== productId);
  await writeCompareIds(ids);
}

export async function fetchBlocks(opts: AuthOpts): Promise<
  Array<{
    id: number;
    blockedId: number;
    reason: string;
    createdAt: string;
    blockedName: string | null;
    blockedAvatar: string | null;
  }>
> {
  const res = await fetch(`${getApiBase()}/wholesale/blocks`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load blocked sellers");
  return data.blocks ?? [];
}

export async function unblockSeller(blockedId: number, opts: AuthOpts): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/blocks/${blockedId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not unblock");
}

export async function fetchDisputes(opts: AuthOpts): Promise<
  Array<{
    id: number;
    openerId: number;
    againstId: number;
    productId: number | null;
    inquiryId: number | null;
    reason: string;
    status: string;
    createdAt: string;
  }>
> {
  const res = await fetch(`${getApiBase()}/wholesale/disputes`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load disputes");
  return data.disputes ?? [];
}

export async function createDispute(
  body: { againstId?: number; orderId?: number; reason: string; productId?: number; inquiryId?: number },
  opts: AuthOpts,
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/disputes`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not open dispute");
}

const NOTIFICATION_READ_KEY = "flexa_wholesale_notification_reads_v1";

async function readNotificationReads(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(NOTIFICATION_READ_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(Number).filter((id) => Number.isFinite(id)) : [];
  } catch {
    return [];
  }
}

export async function fetchWholesaleNotifications(
  opts: AuthOpts & { limit?: number; offset?: number },
): Promise<{
  notifications: Array<{
    id: number;
    title: string;
    body: string;
    kind: string;
    href: string | null;
    readAt: string | null;
    createdAt: string;
  }>;
  pagination: WholesalePagination;
}> {
  const qs = new URLSearchParams();
  if (opts.limit != null) qs.set("limit", String(opts.limit));
  if (opts.offset != null) qs.set("offset", String(opts.offset));
  const res = await fetch(`${getApiBase()}/wholesale/notifications?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load notifications");
  const readIds = new Set(await readNotificationReads());
  const notifications = (data.notifications ?? []).map((item: { id: number; readAt: string | null }) =>
    readIds.has(item.id) ? { ...item, readAt: item.readAt || new Date().toISOString() } : item,
  );
  return {
    notifications,
    pagination: data.pagination ?? { limit: 20, offset: 0, total: 0, hasMore: false },
  };
}

export async function markWholesaleNotificationsRead(
  opts: AuthOpts & { ids?: number[] },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/wholesale/notifications/read`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ ids: opts.ids }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not mark read");
  if (opts.ids?.length) {
    const current = new Set(await readNotificationReads());
    for (const id of opts.ids) current.add(id);
    await AsyncStorage.setItem(NOTIFICATION_READ_KEY, JSON.stringify([...current]));
    return;
  }
  const page = await fetchWholesaleNotifications({ token: opts.token, limit: 50 });
  const current = new Set(await readNotificationReads());
  for (const item of page.notifications) current.add(item.id);
  await AsyncStorage.setItem(NOTIFICATION_READ_KEY, JSON.stringify([...current]));
}

export async function fetchInquiry(
  id: number,
  opts: AuthOpts,
): Promise<WholesaleInquiryDetail> {
  const res = await fetch(`${getApiBase()}/wholesale/inquiries/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Inquiry not found");
  return data.inquiry;
}

export async function patchInquiry(
  id: number,
  body: { status?: string; quotedUnitPrice?: number },
  opts: AuthOpts,
): Promise<WholesaleInquiryDetail> {
  const res = await fetch(`${getApiBase()}/wholesale/inquiries/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Could not update inquiry");
  return data.inquiry;
}

export async function fetchStore(
  sellerId: number,
  opts: AuthOpts & { limit?: number; offset?: number; country?: string },
): Promise<{
  seller: { id: number; name: string; avatar: string | null; country: string | null };
  ratings?: { stars: number; count: number }[];
  profile: WholesaleSellerProfile | null;
  warehouses: WholesaleWarehouse[];
  products: WholesaleProduct[];
  pagination: WholesalePagination;
}> {
  const qs = new URLSearchParams();
  if (opts.limit != null) qs.set("limit", String(opts.limit));
  if (opts.offset != null) qs.set("offset", String(opts.offset));
  if (opts.country) qs.set("country", opts.country);
  const res = await fetch(`${getApiBase()}/wholesale/stores/${sellerId}?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Store not found");
  return {
    seller: data.seller,
    ratings: data.ratings,
    profile: data.profile,
    warehouses: data.warehouses ?? [],
    products: data.products ?? [],
    pagination: data.pagination ?? { limit: 20, offset: 0, total: 0, hasMore: false },
  };
}

export async function fetchSellerMedia(opts: AuthOpts): Promise<{
  photos: Array<{ productId: number; title: string; url: string; status: string }>;
  videos: Array<{ productId: number; title: string; url: string; status: string }>;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/seller/media`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load media");
  return { photos: data.photos ?? [], videos: data.videos ?? [] };
}

export async function fetchAdminCategories(opts: AuthOpts & { page: number }): Promise<{
  rows: Array<{ category: string | null; count: number; active: number }>;
  hasMore: boolean;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/categories?page=${opts.page}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load categories");
  if (!Array.isArray(data?.categories)) throw new Error("Invalid categories response");
  return { rows: data.categories, hasMore: data.hasMore === true };
}

export async function fetchAdminCountries(opts: AuthOpts): Promise<
  Array<{ country: string; products: number; warehouses: number; verified: number }>
> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/countries`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load countries");
  return data.countries ?? [];
}

export async function fetchAdminSellers(opts: AuthOpts & { page: number; country?: string }): Promise<{
  rows: Array<{
    sellerId: number;
    sellerName: string | null;
    sellerAvatar: string | null;
    warehouses: number;
    verified: number;
    plan: string;
    verificationStatus: string;
    onboardingComplete: boolean;
  }>;
  hasMore: boolean;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/sellers?page=${opts.page}${opts.country ? "&country=" + encodeURIComponent(opts.country) : ""}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load sellers");
  if (!Array.isArray(data?.sellers)) throw new Error("Invalid sellers response");
  return { rows: data.sellers, hasMore: data.hasMore === true };
}

export async function fetchAdminChats(opts: AuthOpts & { page: number; country?: string }): Promise<{
  rows: Array<{
    id: number;
    buyerId: number;
    sellerId: number;
    lastMessage: string | null;
    lastMessageAt: string | null;
    conversationType: string | null;
  }>;
  hasMore: boolean;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/chats?page=${opts.page}${opts.country ? "&country="+encodeURIComponent(opts.country) : ""}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load chats");
  if (!Array.isArray(data?.conversations)) throw new Error("Invalid conversations response");
  return { rows: data.conversations, hasMore: data.hasMore === true };
}

export async function fetchAdminFlags(opts: AuthOpts & { page: number; country?: string }): Promise<{ products: WholesaleProduct[]; hasMore: boolean }> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/flags?page=${opts.page}${opts.country ? "&country="+encodeURIComponent(opts.country) : ""}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load flagged products");
  if (!Array.isArray(data.products)) throw new Error("Invalid flagged products response");
  return { products: data.products, hasMore: !!data.hasMore };
}

export async function fetchAdminReports(opts: AuthOpts & { page?: number; country?: string }): Promise<{
  pageSize: number;
  overview: { openDisputes: number; totalDisputes: number; openReports: number; totalReports: number };
  reports: Array<{
    id: number;
    productId: number | null;
    reviewId: number | null;
    orderId: number | null;
    sellerId: number | null;
    reason: string;
    details: string;
    status: string;
    createdAt: string;
  }>;
  disputes: Array<{
    id: number;
    raisedBy: number;
    orderId: number;
    reason: string;
    status: string;
    createdAt: string;
  }>;
}> {
  const res = await fetch(`${getApiBase()}/wholesale/admin/reports?page=${opts.page ?? 1}${opts.country ? "&country="+encodeURIComponent(opts.country) : ""}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || "Failed to load reports");
  if (!data.overview || !Array.isArray(data.disputes) || !Array.isArray(data.reports)) {
    throw new Error("Invalid reports response");
  }
  return data;
}
