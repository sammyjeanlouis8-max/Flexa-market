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
  addressSource?: string | null;
  email?: string | null;
  phone?: string | null;
  coverImageUrl?: string | null;
  description?: string | null;
  latitude: number | null;
  longitude: number | null;
  photos?: string[];
  logoUrl?: string | null;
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
  id: number;
  title: string;
  description: string;
  unitPrice: number;
  currency: string;
  images: string[];
  category: string | null;
  country: string | null;
  city: string | null;
  warehouseId?: number | null;
  warehouseName: string | null;
  warehouseCity: string | null;
  warehouse?: WholesaleWarehouse | null;
  minOrderQty: number;
  wholesaleUnitType: string;
  itemsPerPackage?: number;
  quantityIncrement?: number;
  /** False when packaging is retail "unit" / incomplete — chat quotes blocked. */
  wholesaleConfigComplete?: boolean;
  stockQuantity: number | null;
  stockVisible?: boolean;
  sku: string | null;
  status: string;
  reviewStatus?: string | null;
  contactOnly: boolean;
  offersLocalDelivery: boolean;
  offersWarehousePickup: boolean;
  sellerId: number;
  sellerName: string | null;
  sellerAvatar: string | null;
  featured?: boolean;
  tiers: WholesaleTier[];
  createdAt: string;
  updatedAt: string;
};

/** Guests browse by the selected shopping country. Signed-in buyers stay locked to profile country. */
export function guestShoppingCountry(): string {
  try {
    const raw = localStorage.getItem("flexamarket_shopping_location");
    const country = raw ? String((JSON.parse(raw) as { country?: string }).country || "").trim() : "";
    return country;
  } catch {
    return "";
  }
}

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export type WholesaleProductFilters = {
  q?: string;
  country?: string;
  city?: string;
  category?: string;
  warehouseId?: number;
  supplier?: string;
  warehouse?: string;
  minPrice?: number;
  maxPrice?: number;
  maxMoq?: number;
  inStockOnly?: boolean;
  mine?: boolean;
  status?: string;
  limit?: number;
  offset?: number;
};

export type WholesaleProductPage = {
  products: WholesaleProduct[];
  pagination: { offset: number; limit: number; total: number; hasMore: boolean };
};

export async function fetchWholesaleProductsPage(
  params?: WholesaleProductFilters,
  signal?: AbortSignal,
): Promise<WholesaleProductPage> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  // Owner "mine" lists are multi-country — never force shopping-country.
  const country = params?.country || (params?.mine ? "" : guestShoppingCountry());
  if (country) qs.set("country", country);
  for (const key of ["city", "category", "supplier", "warehouse", "status"] as const) {
    if (params?.[key]) qs.set(key, params[key]!);
  }
  for (const key of ["warehouseId", "minPrice", "maxPrice", "maxMoq", "limit", "offset"] as const) {
    if (params?.[key] != null) qs.set(key, String(params[key]));
  }
  if (params?.mine) qs.set("mine", "1");
  if (params?.inStockOnly) qs.set("inStockOnly", "1");
  const res = await fetch(`/api/wholesale/products?${qs.toString()}`, { headers: authHeaders(), signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load wholesale products");
  if (!Array.isArray(data.products)) throw new Error("Invalid wholesale catalog response");
  return {
    products: data.products,
    pagination: data.pagination ?? {
      offset: params?.offset ?? 0, limit: params?.limit ?? 20,
      total: data.products.length, hasMore: false,
    },
  };
}

/** Advance through empty pages caused by server-side visibility filtering. */
export async function fetchVisibleWholesaleProductsPage(
  params: WholesaleProductFilters,
  signal?: AbortSignal,
): Promise<WholesaleProductPage> {
  let offset = params.offset ?? 0;
  while (true) {
    const page = await fetchWholesaleProductsPage({ ...params, offset }, signal);
    const next = page.pagination.offset + page.pagination.limit;
    if (!page.pagination.hasMore || page.products.length) return page;
    if (!Number.isSafeInteger(next) || next <= offset) throw new Error("Invalid wholesale pagination");
    offset = next;
  }
}

export async function fetchWholesaleProducts(params?: WholesaleProductFilters): Promise<WholesaleProduct[]> {
  return (await fetchWholesaleProductsPage(params)).products;
}

export async function fetchWholesaleNotifications(params?: {
  limit?: number;
}): Promise<{
  notifications: Array<{
    id: number;
    title: string;
    body: string;
    kind: string;
    href: string | null;
    readAt: string | null;
    createdAt: string;
  }>;
}> {
  const qs = new URLSearchParams();
  if (params?.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`/api/wholesale/notifications?${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load notifications");
  return { notifications: data.notifications ?? [] };
}

export async function markWholesaleNotificationsRead(ids?: number[]): Promise<void> {
  const res = await fetch("/api/wholesale/notifications/read", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ ids }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not mark read");
}

export async function fetchWholesaleBlocks(): Promise<
  Array<{
    id: number;
    blockedId: number;
    blockedName: string | null;
    createdAt: string;
  }>
> {
  const res = await fetch("/api/wholesale/blocks", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load blocks");
  return data.blocks ?? [];
}

export async function fetchWholesaleDisputes(): Promise<
  Array<{
    id: number;
    status: string;
    reason?: string;
    orderId?: number;
    createdAt: string;
  }>
> {
  const res = await fetch("/api/wholesale/disputes", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load disputes");
  return data.disputes ?? [];
}

export async function acceptWholesaleTeamInvite(inviteId?: number): Promise<void> {
  const res = await fetch("/api/wholesale/seller/team/accept", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ inviteId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not accept team invite");
}

export async function fetchWholesaleSellerTeam(): Promise<
  Array<{
    id: number;
    email: string;
    role: string;
    status: string;
    memberUserId: number;
    createdAt: string;
  }>
> {
  const res = await fetch("/api/wholesale/seller/team", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load team");
  return data.members ?? [];
}

export async function fetchWholesaleProduct(id: number, admin = false): Promise<WholesaleProduct> {
  const country = guestShoppingCountry();
  const qs = admin ? "?admin=1" : country ? `?country=${encodeURIComponent(country)}` : "";
  const res = await fetch(`/api/wholesale/products/${id}${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Product not found");
  return data.product;
}

export async function updateWholesaleProduct(
  id: number,
  changes: Record<string, unknown>,
): Promise<WholesaleProduct> {
  const res = await fetch(`/api/wholesale/products/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(changes),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not save product");
  return data.product;
}

export async function fetchWholesaleFavorites(params?: {
  country?: string;
  limit?: number;
}): Promise<WholesaleProduct[]> {
  const qs = new URLSearchParams();
  const country = params?.country || guestShoppingCountry();
  if (country) qs.set("country", country);
  if (params?.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`/api/wholesale/favorites?${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load favorites");
  return (data.favorites ?? []).map((f: { product: WholesaleProduct }) => f.product).filter(Boolean);
}

export async function addWholesaleFavorite(productId: number): Promise<void> {
  const res = await fetch("/api/wholesale/favorites", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ productId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not save favorite");
}

export async function removeWholesaleFavorite(productId: number): Promise<void> {
  const res = await fetch(`/api/wholesale/favorites/${productId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not remove favorite");
}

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

export async function fetchWholesaleInventory(warehouseId?: number): Promise<{
  inventory: WholesaleInventoryRow[];
  warehouses: WholesaleWarehouse[];
}> {
  const qs = new URLSearchParams();
  if (warehouseId) qs.set("warehouseId", String(warehouseId));
  const res = await fetch(`/api/wholesale/inventory?${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load inventory");
  return { inventory: data.inventory ?? [], warehouses: data.warehouses ?? [] };
}

export async function patchWholesaleInventoryStock(id: number, stockQuantity: number): Promise<void> {
  const res = await fetch(`/api/wholesale/inventory/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ stockQuantity }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not update stock");
}

export async function fetchWholesaleInquiry(id: number): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/wholesale/inquiries/${id}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Inquiry not found");
  return data.inquiry;
}

export async function patchWholesaleInquiry(
  id: number,
  body: { status?: string; quotedUnitPrice?: number | null },
): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/wholesale/inquiries/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not update inquiry");
  return data.inquiry;
}

export async function fetchWholesaleStore(
  sellerId: number,
  offset = 0,
  country?: string | null,
): Promise<{
  seller: { id: number; name: string; avatar: string | null; country: string | null };
  ratings?: { stars: number; count: number }[];
  profile: { businessName?: string | null; bio?: string | null; settings?: {
    logoUrl?: string | null; coverUrl?: string | null;
  } } | null;
  pagination: { offset: number; limit: number; total: number; hasMore: boolean };
  warehouses: WholesaleWarehouse[];
  products: WholesaleProduct[];
}> {
  const query = new URLSearchParams({ offset: String(offset), limit: "20" });
  // Pass null/"" to skip country (owner store). Undefined → guest shopping country for buyers.
  const resolvedCountry =
    country === null || country === ""
      ? ""
      : country != null
        ? country
        : guestShoppingCountry();
  if (resolvedCountry) query.set("country", resolvedCountry);
  const res = await fetch(`/api/wholesale/stores/${sellerId}?${query}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Store not found");
  return {
    seller: data.seller,
    ratings: data.ratings,
    pagination: data.pagination,
    profile: data.profile ?? null,
    warehouses: data.warehouses ?? [],
    products: data.products ?? [],
  };
}

export type SellerSettings = {
  company: string;
  chatAuto: boolean;
  showStock: boolean;
  logoUrl: string | null;
  coverUrl: string | null;
  hours?: Record<string, string>;
};

export async function wholesaleSellerSettings(values?: SellerSettings): Promise<SellerSettings> {
  const res = await fetch("/api/wholesale/seller/settings", {
    method: values ? "PUT" : "GET",
    headers: authHeaders(),
    body: values ? JSON.stringify(values) : undefined,
  });
  if (!res.ok) throw new Error("Seller settings request failed");
  return (await res.json()).settings;
}

export async function fetchWholesaleSellerMedia(): Promise<{
  photos: Array<{ productId: number; title: string; url: string; status: string }>;
  videos: Array<{ productId: number; title: string; url: string; status: string }>;
}> {
  const res = await fetch("/api/wholesale/seller/media", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load media");
  return {
    photos: data.photos ?? [],
    videos: data.videos ?? [],
  };
}

export type WholesaleInquiry = {
  id: number;
  buyerId: number;
  sellerId: number;
  productId: number | null;
  productTitle: string | null;
  productCountry?: string | null;
  qty: number;
  message: string;
  status: string;
  conversationId: number | null;
  createdAt: string;
};

export async function fetchWholesaleInquiries(role: "buyer" | "seller" = "buyer"): Promise<WholesaleInquiry[]> {
  const res = await fetch(`/api/wholesale/inquiries?role=${role}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load inquiries");
  return data.inquiries ?? [];
}

export type WholesaleSellerStats = {
  listings: { active: number; draft: number; archived: number };
  warehouses: { total: number; verified: number };
  openInquiries: number;
  sellableCountries: string[];
};

export async function fetchWholesaleSellerStats(): Promise<WholesaleSellerStats> {
  const res = await fetch("/api/wholesale/seller/stats", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load seller stats");
  return data as WholesaleSellerStats;
}

export type WholesaleAdminOverview = {
  products: { active: number; draft: number; total: number };
  warehouses: { pending: number; verified: number; total: number };
  sellers: number;
  publicLaunch: boolean;
};

export async function fetchWholesaleAdminOverview(): Promise<WholesaleAdminOverview> {
  const res = await fetch("/api/wholesale/admin/overview", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load admin overview");
  return data as WholesaleAdminOverview;
}

export async function createWholesaleProduct(body: Record<string, unknown>): Promise<WholesaleProduct> {
  const res = await fetch("/api/wholesale/products", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not create product");
  return data.product;
}

/** Start / reuse wholesale Market chat and ensure a durable product card is present. */
export async function startWholesaleChat(input: {
  sellerId: number;
  productId: number;
  productTitle: string;
  qty?: number;
}): Promise<{ id: number; cardInserted?: boolean }> {
  const res = await fetch("/api/wholesale/conversations", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not start wholesale chat");
  return { id: Number(data.id), cardInserted: data.cardInserted };
}

export async function fetchWarehouses(params?: {
  mine?: boolean;
  country?: string;
  verified?: boolean;
  admin?: boolean;
  status?: string;
}): Promise<WholesaleWarehouse[]> {
  const qs = new URLSearchParams();
  if (params?.mine) qs.set("mine", "1");
  const country = params?.country || (params?.mine || params?.admin ? "" : guestShoppingCountry());
  if (country) qs.set("country", country);
  if (params?.verified === false) qs.set("verified", "0");
  if (params?.admin) qs.set("admin", "1");
  if (params?.status) qs.set("status", params.status);
  const res = await fetch(`/api/wholesale/warehouses?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load warehouses");
  if (params?.admin && !Array.isArray(data.warehouses)) throw new Error("Invalid warehouse response");
  return data.warehouses ?? [];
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

export async function fetchWarehouseMapPins(params?: {
  country?: string;
}): Promise<WholesaleMapPin[]> {
  const qs = new URLSearchParams();
  const country = params?.country || guestShoppingCountry();
  if (country) qs.set("country", country);
  const res = await fetch(`/api/wholesale/warehouses/map-pins?${qs.toString()}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load map pins");
  return Array.isArray(data.pins) ? data.pins : [];
}

export async function searchWarehouseAddresses(
  query: string,
  country: string,
  signal?: AbortSignal,
): Promise<Array<{ id: string; label: string; country: string }>> {
  const qs = new URLSearchParams({ q: query, country });
  const res = await fetch(`/api/wholesale/warehouses/address-search?${qs}`, {
    headers: authHeaders(),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Address search unavailable");
  return Array.isArray(data.results) ? data.results : [];
}

export async function resolveWarehouseAddress(id: string, country: string): Promise<{
  country: string;
  address: string;
  postalCode: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
}> {
  const qs = new URLSearchParams({ id, country });
  const res = await fetch(`/api/wholesale/warehouses/address-resolve?${qs}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Address resolve failed");
  return data.details;
}

export async function createWarehouse(body: Record<string, unknown>): Promise<WholesaleWarehouse> {
  const res = await fetch("/api/wholesale/warehouses", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw warehouseSaveError(data, "Could not create warehouse");
  return data.warehouse;
}

export async function patchWarehouse(id: number, body: Record<string, unknown>): Promise<WholesaleWarehouse> {
  const res = await fetch(`/api/wholesale/warehouses/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw warehouseSaveError(data, "Could not update warehouse");
  return data.warehouse;
}

function warehouseSaveError(
  data: { error?: string; message?: string; fields?: Record<string, string> },
  fallback: string,
): Error {
  const field = data.fields ? Object.values(data.fields).find((value) => typeof value === "string" && value) : "";
  if (field) return new Error(field);
  if (typeof data.message === "string" && data.message.trim()) return new Error(data.message);
  return new Error(data.error || fallback);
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

export function formatMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export async function requestWholesaleQuote(input: {
  sellerId: number;
  productId: number;
  qty: number;
  deliveryLocation?: string;
  preferredDeliveryDate?: string;
  additionalRequirements?: string;
}): Promise<{ conversationId: number; inquiry: { id: number } }> {
  const res = await fetch("/api/wholesale/quote-requests", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not send quotation request");
  return { conversationId: Number(data.conversationId), inquiry: data.inquiry };
}

export async function fetchWholesaleQuotation(id: number): Promise<any> {
  const res = await fetch(`/api/wholesale/quotations/${id}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Quotation not found");
  return data;
}

export async function fetchWholesaleQuotations(role: "buyer" | "seller" | "all" = "all"): Promise<any[]> {
  const res = await fetch(`/api/wholesale/quotations?role=${role}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load quotations");
  return data.quotations ?? [];
}

export async function createWholesaleQuotation(body: Record<string, unknown>): Promise<any> {
  const res = await fetch("/api/wholesale/quotations", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not create quotation");
  return data.quotation;
}

export async function duplicateWholesaleQuotation(id: number): Promise<any> {
  const res = await fetch(`/api/wholesale/quotations/${id}/duplicate`, {
    method: "POST",
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not duplicate quotation");
  return data.quotation;
}

export async function respondWholesaleQuotation(
  id: number,
  body: { action: "accept" | "decline" | "request_changes"; note?: string; acceptTerms?: boolean; expectedVersion?: number },
): Promise<any> {
  const res = await fetch(`/api/wholesale/quotations/${id}/respond`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.code === "QUOTE_CHANGED" && data.total != null
        ? `${data.error || "Quotation changed"} New total: ${data.total} ${data.currency || ""}`.trim()
        : (data.error || "Could not respond"),
    ) as Error & { code?: string; total?: number; currency?: string; version?: number };
    err.code = data.code;
    err.total = data.total;
    err.currency = data.currency;
    err.version = data.version;
    throw err;
  }
  return data.quotation;
}

export async function sendWholesalePaymentRequest(quotationId: number): Promise<any> {
  const res = await fetch(`/api/wholesale/quotations/${quotationId}/payment-request`, {
    method: "POST",
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not create payment request");
  return data;
}

export async function fetchWholesalePaymentRequest(id: number): Promise<any> {
  const res = await fetch(`/api/wholesale/payment-requests/${id}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Payment request not found");
  return data.paymentRequest;
}

export async function checkoutWholesalePayment(
  id: number,
  body: { method: "stripe" | "fm_card"; acceptTerms: boolean },
): Promise<any> {
  const res = await fetch(`/api/wholesale/payment-requests/${id}/checkout`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Checkout failed");
  return data;
}

export async function fetchWholesaleOrders(role: "buyer" | "seller" | "all" = "all", page = 1): Promise<{ orders: any[]; hasMore: boolean }> {
  const res = await fetch(`/api/wholesale/orders?role=${role}&page=${page}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load orders");
  if (!Array.isArray(data?.orders)) throw new Error("Invalid order list");
  return { orders: data.orders, hasMore: data.hasMore === true };
}

export async function fetchWholesaleOrder(id: number): Promise<any> {
  const res = await fetch(`/api/wholesale/orders/${id}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Order not found");
  return data;
}

export async function patchWholesaleOrderStatus(
  id: number,
  body: { status: string; note?: string; trackingRef?: string; shippingNote?: string },
): Promise<any> {
  const res = await fetch(`/api/wholesale/orders/${id}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not update order");
  return data.order;
}

export async function shipWholesaleOrder(
  id: number,
  body: { carrier?: string; trackingNumber?: string } = {},
): Promise<any> {
  const res = await fetch(`/api/wholesale/orders/${id}/ship`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not ship order");
  return data.order;
}

export async function confirmWholesaleOrderDelivered(id: number): Promise<any> {
  const res = await fetch(`/api/wholesale/orders/${id}/confirm-delivered`, {
    method: "POST",
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not confirm delivery");
  return data.order;
}

export async function submitWholesaleOrderReview(
  id: number,
  body: { overallRating: number; comment?: string },
): Promise<any> {
  const res = await fetch(`/api/wholesale/orders/${id}/review`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not submit review");
  return data.review;
}

export async function fetchWholesaleSellerReviews(): Promise<any[]> {
  const res = await fetch("/api/wholesale/seller/reviews", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load reviews");
  return data.reviews ?? [];
}

export async function replyWholesaleReview(id: number, reply: string): Promise<any> {
  const res = await fetch(`/api/wholesale/reviews/${id}/reply`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ reply }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not reply");
  return data.review;
}

export async function fetchWholesaleSellerEarnings(): Promise<{
  estimatedTotal: number;
  currency?: string;
  totals: Array<{ currency: string; total: number; totalMinor: number; orderCount: number }>;
  closedDeals: number;
  deals: Array<{
    id: number;
    publicRef: string;
    status: string;
    total: number;
    currency: string;
    fulfillmentMode?: string;
    paidAt: string | null;
    createdAt: string;
  }>;
  connectReady: boolean;
  payoutsClaimed?: boolean | null;
  note?: string;
}> {
  const res = await fetch("/api/wholesale/seller/earnings", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load earnings");
  if (!Array.isArray(data.deals) || !Array.isArray(data.totals) || !Number.isInteger(data.closedDeals)) {
    throw new Error("Invalid earnings response");
  }
  return data;
}

export async function fetchWholesaleAdminCategories(page: number): Promise<{
  rows: Array<{ category: string; count: number; active: number }>;
  hasMore: boolean;
}> {
  const res = await fetch(`/api/wholesale/admin/categories?page=${page}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load categories");
  if (!Array.isArray(data?.categories)) throw new Error("Invalid categories response");
  return { rows: data.categories, hasMore: data.hasMore === true };
}

export async function fetchWholesaleAdminCountries(): Promise<
  Array<{ country: string; products: number; warehouses: number; verified: number }>
> {
  const res = await fetch("/api/wholesale/admin/countries", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load countries");
  if (!Array.isArray(data.countries)) throw new Error("Invalid countries response");
  return data.countries;
}

export async function fetchWholesaleAdminSellers(page: number): Promise<{
  rows: Array<{
    sellerId: number;
    sellerName: string | null;
    warehouses: number;
    verified: number;
    verificationStatus: string;
  }>;
  hasMore: boolean;
}> {
  const res = await fetch(`/api/wholesale/admin/sellers?page=${page}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load sellers");
  if (!Array.isArray(data?.sellers)) throw new Error("Invalid sellers response");
  return { rows: data.sellers, hasMore: data.hasMore === true };
}

export async function fetchWholesaleAdminChats(page: number): Promise<{
  rows: Array<{
    id: number;
    buyerId: number;
    sellerId: number;
    lastMessage: string | null;
    lastMessageAt: string | null;
  }>;
  hasMore: boolean;
}> {
  const res = await fetch(`/api/wholesale/admin/chats?page=${page}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load chats");
  if (!Array.isArray(data?.conversations)) throw new Error("Invalid conversations response");
  return { rows: data.conversations, hasMore: data.hasMore === true };
}

export async function fetchWholesaleAdminReports(page = 1): Promise<{
  pageSize: number;
  overview: {
    openDisputes: number;
    totalDisputes: number;
    openReports: number;
    totalReports: number;
  };
  disputes: Array<{
    id: number;
    orderId: number;
    reason: string;
    status: string;
  }>;
  reports: Array<{ id: number; reason: string; status: string }>;
  note?: string;
}> {
  const res = await fetch(`/api/wholesale/admin/reports?page=${page}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load reports");
  if (!data.overview || !Array.isArray(data.disputes) || !Array.isArray(data.reports)) {
    throw new Error("Invalid reports response");
  }
  return data;
}

export async function fetchWholesalePaymentMethods(listingCountry?: string): Promise<any> {
  const qs = listingCountry ? `?listingCountry=${encodeURIComponent(listingCountry)}` : "";
  const res = await fetch(`/api/wholesale/payment-methods${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load payment methods");
  return data;
}

export type WholesaleDiscussion = {
  likes: number;
  liked: boolean;
  count: number;
  next: number | null;
  comments: Array<{
    id: number;
    body: string;
    user: { id: number; name: string };
    canDelete?: boolean;
  }>;
};

export type DiscussionAction =
  | { action: "like" | "unlike" }
  | { action: "comment"; body: string }
  | { action: "delete" | "report"; commentId: number };

export async function blockWholesaleAuthor(id: number) {
  const response = await fetch(`/api/users/${id}/block`, { method: "POST", headers: authHeaders() });
  if (!response.ok) throw new Error(String(response.status));
}

export async function wholesaleDiscussion(
  id: number, country: string, offset = 0, action?: DiscussionAction,
): Promise<WholesaleDiscussion> {
  const query = new URLSearchParams({ country, offset: String(offset) });
  const res = await fetch(`/api/wholesale/products/${id}/social?${query}`, {
    headers: authHeaders(),
    method: action ? "POST" : "GET",
    body: action ? JSON.stringify({ ...action, country }) : undefined,
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

// Share one paginated list across the store, rather than requesting each heart separately.
export async function wholesaleFavoriteIds(country: string): Promise<number[]> {
  const ids: number[] = [];
  let offset = 0;
  while (true) {
    const query = new URLSearchParams({ country, offset: String(offset), limit: "60" });
    const res = await fetch(`/api/wholesale/favorites?${query}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(String(res.status));
    const { favorites, pagination } = await res.json();
    for (const row of favorites) if (row.product) ids.push(row.product.id);
    if (!pagination?.hasMore || !(pagination.limit > 0)) return ids;
    offset += Number(pagination.limit);
  }
}

export async function fetchWholesaleAdminFlags(page: number, signal: AbortSignal): Promise<{
  products: Array<{ id: number; title: string; images: string[]; warehouseId: number | null }>;
  hasMore: boolean;
}> {
  const res = await fetch(`/api/wholesale/admin/flags?page=${page}`, { headers: authHeaders(), signal });
  if (!res.ok) throw new Error("Could not load flagged products");
  const data = await res.json();
  if (!Array.isArray(data.products)) throw new Error("Invalid flagged products response");
  return data;
}
