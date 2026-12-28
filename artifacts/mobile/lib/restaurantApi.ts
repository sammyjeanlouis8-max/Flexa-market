/**
 * Mobile REST client for Flexa Restaurant — DigitalOcean API (same as website).
 * Never trusts client prices for orders; server recomputes.
 */
import { getApiBase } from "./api";

export type MenuPreviewItem = {
  id: number;
  restaurantId?: number;
  dishModelId?: number | null;
  name: string;
  photos: string[];
  price: number;
  currency: string;
  availableFrom: string;
  availableUntil: string;
  recurringWeekdays?: number[];
  availableWeekdays?: number[];
  soldOut: boolean;
  availability?: string;
  orderableNow?: boolean;
  acceptsReservations?: boolean;
  restaurantName?: string;
  category?: string | null;
};

export type HomeFeedDish = MenuPreviewItem & {
  restaurantId: number;
  restaurantName: string;
};

export type Restaurant = {
  id: number;
  ownerId?: number;
  name: string;
  city: string;
  country: string;
  description: string;
  cuisineTags: string[];
  businessType?: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  galleryPhotos?: string[];
  phone?: string | null;
  whatsapp?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  streetAddress?: string | null;
  showPublicAddress?: boolean;
  acceptsReservations?: boolean;
  reservationFee?: number;
  status: string;
  reviewStatus?: string;
  underReview?: boolean;
  reviewSubmittedAt?: string | null;
  autoApproveAt?: string | null;
  rejectionReason?: string | null;
  identityStatus: string;
  foodSafetyCompleted?: boolean;
  openNow?: boolean;
  isOpenNow?: boolean;
  avgRating?: number;
  ratingCount?: number;
  publicPickupAddress?: string | null;
  serviceArea?: string | null;
  fulfillment?: string;
  deliveryFee?: number;
  minOrderAmount?: number;
  estimatedPrepMinutes?: number;
  estimatedDeliveryMinutes?: number | null;
  deliveryAvailable?: boolean;
  pickupAvailable?: boolean;
  deliverySuspended?: boolean;
  deliveryDisclaimer?: string;
  ownerManagedDelivery?: boolean;
  usesFlexaDrivers?: boolean;
  temporarilyClosed?: boolean;
  deliveryZones?: string[];
  hours?: Array<{ weekday: number; isClosed: boolean; openTime: string; closeTime: string }>;
  menuPreview?: MenuPreviewItem[];
  timezone?: string;
  distanceKm?: number | null;
};

export type DailyMenuItem = {
  id: number;
  dishModelId: number | null;
  name: string;
  description: string;
  photos: string[];
  price: number;
  currency: string;
  category: string | null;
  ingredients?: string;
  allergens?: string;
  soldOut: boolean;
  availableFrom: string;
  availableUntil: string;
  recurringWeekdays?: number[];
  availableWeekdays?: number[];
  orderableNow?: boolean;
  acceptsReservations?: boolean;
  availability?: string;
};

export type DishOptionGroup = {
  id: number;
  name: string;
  kind: string;
  required: boolean;
  minSelect: number;
  maxSelect: number;
  options: Array<{
    id: number;
    name: string;
    priceDelta: number;
    priceDeltaMinor: number;
    soldOut: boolean;
    allergens: string;
  }>;
};

export type Order = {
  id: number;
  restaurantId: number;
  customerId: number;
  status: string;
  fulfillment: string;
  deliveryMethod?: "pickup" | "merchant" | "flexa" | string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string;
  specialInstructions: string;
  deliveryAddress: string | null;
  paymentNote?: string;
  paymentStatus?: string;
  confirmationPin?: string | null;
  pinConfirmedAt?: string | null;
  assignedStaffId?: number | null;
  estimatedDeliveryMinutes?: number | null;
  merchantDeliveryFeeMinor?: number;
  flexaDeliveryFeeMinor?: number;
  restaurantName?: string;
  createdAt: string;
  updatedAt: string;
  items?: Array<{ id: number; name: string; quantity: number; unitPrice: number; lineTotal: number }>;
};

export function deliveryMethodCustomerLabel(method?: string | null, fulfillment?: string | null, t?: (key: string) => string): string {
  const m = String(method || (fulfillment === "delivery" ? "merchant" : "pickup")).toLowerCase();
  if (m === "merchant" || m === "restaurant") return t?.("restaurant_merchantDeliveryLabel") || "Delivered by Restaurant";
  if (m === "flexa") return t?.("restaurant_flexaDeliveryLabel") || "Delivered by Flexa";
  return t?.("restaurant_pickup") || "Customer Pickup";
}

export type DishModel = {
  categoryAttributes?: Record<string, unknown>;
  id: number;
  restaurantId: number;
  name: string;
  description: string;
  photos: string[];
  price: number;
  currency: string;
  allergens: string;
  category?: string | null;
  defaultAvailable: boolean;
};

export type OwnerStats = {
  restaurantId?: number;
  orders?: { new: number; preparing: number; ready: number; outForDelivery: number; completed: number; total: number };
  reservations?: { pending: number; confirmed: number; total: number };
  ordersToday?: number;
  revenueToday?: number;
  openOrders?: number;
  rating?: number;
  [key: string]: unknown;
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
  if (!res.ok) {
    const body = data as { error?: string; code?: string; message?: string };
    const code =
      body.code ||
      (typeof body.error === "string" && /^[A-Z0-9_]+$/.test(body.error) ? body.error : undefined);
    const message = body.message || body.error || fallback;
    const err = new Error(message) as Error & { code?: string; status?: number };
    err.code = code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function formatMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `$${Number(amount).toFixed(2)}`;
  }
}

export async function fetchRestaurantLaunch(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/restaurants/launch`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    publicLaunch: boolean;
    flexaDriverForbidden: boolean;
    fulfillmentDisclaimer: string;
    driverPolicy: string;
    countryPolicy?: { defaultDeny: boolean; countries: Array<{ countryCode: string; status: string; enabled: boolean; publiclyActive: boolean }> };
  }>(res, "Launch config failed");
}

export async function fetchRestaurantBrowseCategories(
  country?: string,
  opts?: AuthOpts,
): Promise<Array<{
  slug: string;
  query: string;
  kind?: string;
  labelEn: string;
  labelFr: string;
  labelHt: string;
  labelEs: string;
  image: string;
}>> {
  const qs = new URLSearchParams();
  if (country) qs.set("country", country);
  const res = await fetch(`${getApiBase()}/restaurants/browse-categories?${qs.toString()}`, {
    headers: headers(opts?.token),
    signal: opts?.signal,
  });
  const data = await parseJson<{ categories?: Array<{
    slug: string;
    query: string;
    kind?: string;
    labelEn: string;
    labelFr: string;
    labelHt: string;
    labelEs: string;
    image: string;
  }> }>(res, "Failed to load restaurant categories");
  return data.categories ?? [];
}

export async function fetchRestaurantHomeFeed(
  params: {
    q?: string;
    country?: string;
    allCountries?: boolean;
    cuisine?: string;
    openNow?: boolean;
    fulfillment?: string;
    nearby?: boolean;
    radiusKm?: number;
    lat?: number;
    lng?: number;
    restaurantLimit?: number;
    dishLimit?: number;
  },
  opts: AuthOpts,
): Promise<{ restaurants: Restaurant[]; dailyMenu: HomeFeedDish[] }> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.allCountries) qs.set("allCountries", "1");
  else if (params.country) qs.set("country", params.country);
  if (params.cuisine) qs.set("cuisine", params.cuisine);
  if (params.openNow) qs.set("openNow", "1");
  if (params.fulfillment) qs.set("fulfillment", params.fulfillment);
  if (params.nearby) qs.set("nearby", "1");
  if (params.radiusKm != null) qs.set("radiusKm", String(params.radiusKm));
  if (params.lat != null) qs.set("lat", String(params.lat));
  if (params.lng != null) qs.set("lng", String(params.lng));
  if (params.restaurantLimit != null) qs.set("restaurantLimit", String(params.restaurantLimit));
  if (params.dishLimit != null) qs.set("dishLimit", String(params.dishLimit));
  const res = await fetch(`${getApiBase()}/restaurants/home-feed?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{
    restaurants?: Restaurant[];
    dailyMenu?: HomeFeedDish[];
  }>(res, "Failed to load restaurant home feed");
  const restaurants = (data.restaurants ?? []).filter((r) => {
    const name = String(r.name || "").trim();
    if (/^QA-ISO-[0-9]+(?:\s|$)/i.test(name)) return false;
    if (/^E2E\b/i.test(name)) return false;
    if (/^QA[-_\s]/i.test(name)) return false;
    return true;
  });
  return {
    restaurants,
    dailyMenu: data.dailyMenu ?? [],
  };
}

export async function fetchRestaurants(
  params: {
    q?: string;
    country?: string;
    allCountries?: boolean;
    businessType?: string;
    cuisine?: string;
    openNow?: boolean;
    menuPreview?: boolean;
    fulfillment?: string;
    mine?: boolean;
    status?: string;
    nearby?: boolean;
    radiusKm?: number;
    lat?: number;
    lng?: number;
    sortBy?: "rating" | "distance" | "name";
    /** Super Admin ops: include every application status */
    adminView?: boolean;
    includeAllStatuses?: boolean;
    skipDistance?: boolean;
    /** Super Admin sees catalog exactly as customers do */
    previewAsCustomer?: boolean;
    enforceRadius?: boolean;
  },
  opts: AuthOpts,
): Promise<Restaurant[]> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.allCountries) qs.set("allCountries", "1");
  else if (params.country) qs.set("country", params.country);
  if (params.businessType) qs.set("businessType", params.businessType);
  if (params.cuisine) qs.set("cuisine", params.cuisine);
  if (params.openNow) qs.set("openNow", "1");
  if (params.menuPreview) qs.set("menuPreview", "1");
  if (params.fulfillment) qs.set("fulfillment", params.fulfillment);
  if (params.mine) qs.set("mine", "1");
  if (params.status) qs.set("status", params.status);
  if (params.nearby) qs.set("nearby", "1");
  if (params.radiusKm != null) qs.set("radiusKm", String(params.radiusKm));
  if (params.lat != null) qs.set("lat", String(params.lat));
  if (params.lng != null) qs.set("lng", String(params.lng));
  if (params.sortBy) qs.set("sortBy", params.sortBy);
  if (params.adminView) qs.set("adminView", "1");
  if (params.includeAllStatuses) qs.set("includeAllStatuses", "1");
  if (params.skipDistance) qs.set("skipDistance", "1");
  if (params.previewAsCustomer) qs.set("previewAsCustomer", "1");
  if (params.enforceRadius) qs.set("enforceRadius", "1");
  const path = params.mine ? `/restaurants/mine` : `/restaurants?${qs.toString()}`;
  const res = await fetch(`${getApiBase()}${path}`, { headers: headers(opts.token), signal: opts.signal });
  const data = await parseJson<{ restaurants?: Restaurant[] }>(res, "Failed to load restaurants");
  const rows = data.restaurants ?? [];
  // Never show QA-ISO / E2E seed fixtures on Accueil / Découvrir (admin screens use /admin).
  if (params.mine) return rows;
  return rows.filter((r) => {
    const name = String(r.name || "").trim();
    if (/^QA-ISO-[0-9]+(?:\s|$)/i.test(name)) return false;
    if (/^E2E\b/i.test(name)) return false;
    if (/^QA[-_\s]/i.test(name)) return false;
    return true;
  });
}

export async function fetchRestaurant(
  id: number,
  opts: AuthOpts & { country?: string | null },
): Promise<Restaurant> {
  const country = String(opts.country || "").trim();
  const qs = !opts.token && country ? `?country=${encodeURIComponent(country)}` : "";
  const res = await fetch(`${getApiBase()}/restaurants/${id}${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  if (res.ok) {
    const data = await parseJson<{ restaurant: Restaurant }>(res, "Not found");
    return data.restaurant;
  }
  // Owner fallback: production GET /restaurants/:id can 404 for the real owner when
  // JWT userId and DB ownerId types differ. /restaurants/mine uses eq(ownerId) and works.
  if (res.status === 404 && opts.token) {
    try {
      const mine = await fetchRestaurants({ mine: true }, opts);
      const owned = mine.find((r) => Number(r.id) === Number(id));
      if (owned) return owned;
    } catch {
      /* fall through to original error */
    }
  }
  const data = await parseJson<{ restaurant: Restaurant }>(res, "Not found");
  return data.restaurant;
}

export async function fetchDailyMenu(
  restaurantId: number,
  menuDate: string | undefined,
  opts: AuthOpts & { country?: string | null },
) {
  const params = new URLSearchParams();
  if (menuDate) params.set("date", menuDate);
  const country = String(opts.country || "").trim();
  if (!opts.token && country) params.set("country", country);
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/daily-menu${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ menuDate: string; items: DailyMenuItem[] }>(res, "Failed to load menu");
}

export async function fetchDishOptions(restaurantId: number, dishId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-models/${dishId}/options`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ groups?: DishOptionGroup[] }>(res, "Failed to load options");
  return data.groups ?? [];
}

export async function createRestaurant(
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<Restaurant> {
  const res = await fetch(`${getApiBase()}/restaurants`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ restaurant: Restaurant }>(res, "Could not create restaurant");
  return data.restaurant;
}

export async function updateRestaurant(
  id: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<Restaurant> {
  const res = await fetch(`${getApiBase()}/restaurants/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ restaurant: Restaurant }>(res, "Could not save restaurant");
  return data.restaurant;
}

export async function updateFoodTruckLocation(
  restaurantId: number,
  body: { locationLabel?: string; city?: string; latitude?: number; longitude?: number },
  opts: AuthOpts,
): Promise<Restaurant> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/operating-location`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ restaurant: Restaurant }>(res, "Could not update location");
  return data.restaurant;
}

export async function addDailyMenuItem(
  restaurantId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/daily-menu/items`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not add menu item");
}

export async function patchDailyMenuItem(
  restaurantId: number,
  itemId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<DailyMenuItem> {
  const res = await fetch(
    `${getApiBase()}/restaurants/${restaurantId}/daily-menu/items/${itemId}`,
    {
      method: "PATCH",
      headers: headers(opts.token),
      body: JSON.stringify(body),
      signal: opts.signal,
    },
  );
  const data = await parseJson<{ item?: DailyMenuItem; ok?: boolean; deleted?: boolean }>(
    res,
    "Could not update menu item",
  );
  if (data.deleted) {
    return { id: itemId } as DailyMenuItem;
  }
  if (!data.item) {
    throw new Error("Could not update menu item");
  }
  return data.item;
}

export async function cancelMyReservation(id: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/restaurants/me/reservations/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ status: "cancelled" }),
    signal: opts.signal,
  });
  return parseJson<{ reservation: { id: number; status: string } }>(res, "Could not cancel reservation");
}

export async function fetchMyReservations(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/restaurants/me/reservations`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reservations?: Array<Record<string, unknown>> }>(
    res,
    "Failed to load reservations",
  );
  return data.reservations ?? [];
}

export async function createRestaurantReservation(
  restaurantId: number,
  body: {
    dailyMenuItemId: number;
    quantity: number;
    fulfillment?: "pickup" | "delivery";
    paymentMode?: "deposit" | "full";
    deliveryAddress?: string;
    specialInstructions?: string;
  },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/reservations`, {
    method: "POST",
    headers: { ...headers(opts.token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJson<{ reservation: { id: number }; payment?: { clientSecret?: string | null } | null }>(
    res,
    "Could not create reservation",
  );
}

export async function fetchRestaurantReservations(restaurantId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/reservations`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reservations?: Array<Record<string, unknown>> }>(
    res,
    "Failed to load reservations",
  );
  return data.reservations ?? [];
}

export async function putAdminCountry(
  countryCode: string,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/countries/${encodeURIComponent(countryCode)}`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not update country availability");
}

export async function saveRestaurantDelivery(
  restaurantId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/delivery`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not save delivery settings");
}

export async function saveRestaurantHours(
  restaurantId: number,
  hours: Array<Record<string, unknown>>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/hours`, {
    method: "PUT",
    headers: headers(opts.token),
    body: JSON.stringify({ hours }),
    signal: opts.signal,
  });
  return parseJson(res, "Could not save hours");
}

export async function fetchOwnerStats(restaurantId: number, opts: AuthOpts): Promise<OwnerStats> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/owner-stats`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  if (!res.ok) return {};
  return (await res.json().catch(() => ({}))) as OwnerStats;
}

export async function fetchRestaurantOrders(
  params: { restaurantId?: number; mine?: boolean },
  opts: AuthOpts,
): Promise<Order[]> {
  const path =
    params.mine || params.restaurantId == null
      ? `/restaurants/me/orders`
      : `/restaurants/${params.restaurantId}/orders`;
  const res = await fetch(`${getApiBase()}${path}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ orders?: Order[] }>(res, "Failed to load orders");
  return data.orders ?? [];
}

/** Customer-side order lookup for payment verification after Stripe / hosted checkout. */
export async function fetchMyRestaurantOrder(
  orderId: number,
  opts: AuthOpts,
): Promise<Order | null> {
  const orders = await fetchRestaurantOrders({ mine: true }, opts);
  return orders.find((o) => Number(o.id) === Number(orderId)) ?? null;
}

export function isRestaurantOrderPaid(
  order: { paymentStatus?: string | null; status?: string | null } | null | undefined,
): boolean {
  if (!order) return false;
  const pay = String(order.paymentStatus || "").toLowerCase();
  if (pay === "paid") return true;
  if (["requires_payment", "failed", "canceled", "expired", "processing"].includes(pay)) {
    return false;
  }
  const status = String(order.status || "").toLowerCase();
  if (status === "pending_payment") return false;
  // Pay-later / cash paths may confirm without a Stripe paymentStatus.
  return !pay && ["order_placed", "confirmed", "preparing", "ready", "completed"].includes(status);
}

export async function patchOrderStatus(
  orderId: number,
  status: string,
  opts: AuthOpts,
  rejectionReason?: string,
): Promise<Order> {
  const res = await fetch(`${getApiBase()}/restaurants/me/orders/${orderId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ status, rejectionReason }),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: Order }>(res, "Could not update order");
  return data.order;
}

export type OrderStatusHistoryEntry = {
  id: number;
  orderId: number;
  fromStatus: string | null;
  toStatus: string;
  actorId: number | null;
  note: string;
  createdAt: string;
};

export async function fetchOrderStatusHistory(
  orderId: number,
  opts: AuthOpts,
): Promise<OrderStatusHistoryEntry[]> {
  const res = await fetch(`${getApiBase()}/restaurants/orders/${orderId}/status-history`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ history?: OrderStatusHistoryEntry[] }>(res, "Failed to load order history");
  return data.history ?? [];
}

export type DishComment = {
  id: number;
  restaurantId: number;
  customerId: number;
  orderId: number | null;
  dishModelId: number | null;
  dailyMenuItemId: number | null;
  body: string;
  ownerReply?: string | null;
  ownerRepliedAt?: string | null;
  createdAt: string;
  customerName?: string | null;
  customerAvatar?: string | null;
};

export type DishPagePayload = {
  item: DailyMenuItem;
  menuDate: string;
  restaurant: {
    id: number;
    name: string;
    ownerId?: number;
    status: string;
    temporarilyClosed?: boolean;
    acceptsReservations?: boolean;
  };
  likeCount: number;
  liked: boolean;
};

export async function fetchDishPage(
  restaurantId: number,
  itemId: number,
  opts: AuthOpts & { country?: string | null },
): Promise<DishPagePayload> {
  const country = String(opts.country || "").trim();
  const qs = !opts.token && country ? `?country=${encodeURIComponent(country)}` : "";
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/menu-items/${itemId}${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<DishPagePayload>(res, "Dish not found");
}

export async function toggleDishLike(
  restaurantId: number,
  itemId: number,
  opts: AuthOpts,
): Promise<{ likeCount: number; liked: boolean }> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/menu-items/${itemId}/like`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ likeCount: number; liked: boolean }>(res, "Could not update like");
}

export async function fetchDishComments(
  restaurantId: number,
  opts: AuthOpts & { dailyMenuItemId?: number; dishModelId?: number | null } = {},
): Promise<DishComment[]> {
  const params = new URLSearchParams();
  if (opts.dailyMenuItemId) params.set("dailyMenuItemId", String(opts.dailyMenuItemId));
  if (opts.dishModelId) params.set("dishModelId", String(opts.dishModelId));
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-comments${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ comments?: DishComment[] }>(res, "Failed to load comments");
  return data.comments ?? [];
}

export async function postDishComment(
  restaurantId: number,
  body: { orderId?: number; body: string; dishModelId?: number; dailyMenuItemId?: number },
  opts: AuthOpts,
): Promise<DishComment> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-comments`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ comment: DishComment }>(res, "Could not post comment");
  return data.comment;
}

export async function reportRestaurant(
  restaurantId: number,
  body: { reason: string; details?: string; orderId?: number; dishCommentId?: number },
  opts: AuthOpts,
): Promise<{ id: number; status: string }> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/reports`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ report: { id: number; status: string } }>(res, "Report failed");
  return data.report;
}

/** Customer-facing order progress steps for tracking UI. */
export function restaurantOrderProgressSteps(status: string): Array<{ key: string; label: string; done: boolean; active: boolean }> {
  const normalized = String(status || "").toLowerCase();
  const pipeline = [
    { key: "placed", label: "Placed", match: ["order_placed", "pending", "pending_payment"] },
    { key: "confirmed", label: "Confirmed", match: ["confirmed"] },
    { key: "preparing", label: "Preparing", match: ["preparing"] },
    { key: "ready", label: "Ready", match: ["ready", "ready_for_pickup", "out_for_delivery"] },
    { key: "completed", label: "Completed", match: ["completed", "delivered"] },
  ];
  if (["canceled", "cancelled", "rejected", "failed"].includes(normalized)) {
    return pipeline.map((s, i) => ({ key: s.key, label: s.label, done: i === 0, active: false }));
  }
  let activeIdx = pipeline.findIndex((s) => s.match.includes(normalized));
  if (activeIdx < 0) activeIdx = 0;
  return pipeline.map((s, i) => ({
    key: s.key,
    label: s.label,
    done: i < activeIdx || (i === activeIdx && ["completed", "delivered"].includes(normalized)),
    active: i === activeIdx && !["completed", "delivered"].includes(normalized),
  }));
}

export async function confirmRestaurantOrderPin(orderId: number, pin: string, opts: AuthOpts): Promise<Order> {
  const res = await fetch(`${getApiBase()}/restaurants/me/orders/${orderId}/confirm-pin`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ pin }),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: Order }>(res, "Invalid confirmation PIN");
  return data.order;
}

export async function refundRestaurantOrder(orderId: number, opts: AuthOpts, reason?: string): Promise<Order> {
  const res = await fetch(`${getApiBase()}/restaurants/me/orders/${orderId}/refund`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ reason }),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: Order }>(res, "Refund failed");
  return data.order;
}

export async function placeRestaurantOrder(
  restaurantId: number,
  body: {
    fulfillment: "pickup" | "delivery";
    deliveryMethod?: "pickup" | "merchant" | "flexa";
    items: Array<{ dailyMenuItemId: number; quantity: number; notes?: string; optionIds?: number[] }>;
    specialInstructions?: string;
    deliveryAddress?: string;
    idempotencyKey?: string;
  },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/orders`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({
      ...body,
      deliveryMethod: body.deliveryMethod || (body.fulfillment === "delivery" ? "merchant" : "pickup"),
    }),
    signal: opts.signal,
  });
  return parseJson<{
    order: Order;
    payment?: { clientSecret?: string | null; paymentIntentId?: string | null; message?: string };
  }>(res, "Could not place order");
}

export async function fetchRestaurantDeliveryStaff(restaurantId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/delivery-staff`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ staff?: Array<{ id: number; displayName: string; phone: string; active: boolean }> }>(
    res,
    "Could not load delivery staff",
  );
  return data.staff ?? [];
}

export async function assignRestaurantOrderStaff(orderId: number, staffId: number, opts: AuthOpts): Promise<Order> {
  const res = await fetch(`${getApiBase()}/restaurants/me/orders/${orderId}/assign-staff`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ staffId }),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: Order }>(res, "Could not assign staff");
  return data.order;
}

export async function reportRestaurantFailedDelivery(orderId: number, note: string, opts: AuthOpts): Promise<Order> {
  const res = await fetch(`${getApiBase()}/restaurants/me/orders/${orderId}/failed-delivery`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ note }),
    signal: opts.signal,
  });
  const data = await parseJson<{ order: Order }>(res, "Could not report failed delivery");
  return data.order;
}

export async function fetchDishModels(restaurantId: number, opts: AuthOpts): Promise<DishModel[]> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-models`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ dishes?: DishModel[] }>(res, "Failed to load dishes");
  return data.dishes ?? [];
}

export async function createDishModel(
  restaurantId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<DishModel> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-models`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ dish: DishModel }>(res, "Could not create dish");
  return data.dish;
}

export async function updateDishModel(
  restaurantId: number,
  dishId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<DishModel> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-models/${dishId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ dish: DishModel }>(res, "Could not update dish");
  return data.dish;
}


export async function deleteDishModel(
  restaurantId: number,
  dishId: number,
  opts: AuthOpts,
): Promise<{ ok: boolean }> {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-models/${dishId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ delete: true }),
    signal: opts.signal,
  });
  const data = await parseJson<{ ok?: boolean }>(res, "Could not delete dish");
  return { ok: data.ok !== false };
}

export async function setDishAvailability(
  restaurantId: number,
  dishId: number,
  available: boolean,
  opts: AuthOpts,
): Promise<DishModel> {
  return updateDishModel(restaurantId, dishId, { defaultAvailable: available }, opts);
}

export async function duplicateDishModel(
  restaurantId: number,
  dishId: number,
  opts: AuthOpts,
): Promise<DishModel> {
  return updateDishModel(restaurantId, dishId, { duplicate: true }, opts);
}

export async function unpublishRestaurant(id: number, opts: AuthOpts): Promise<Restaurant> {
  // Owners cannot force status demotion; temporarily close removes them from active ordering.
  return updateRestaurant(id, { temporarilyClosed: true }, opts);
}

/**
 * Owner-facing "publish" = submit for review.
 * Only staff + forcePublish can set status=published on the API.
 */
export async function publishRestaurantListing(id: number, opts: AuthOpts): Promise<Restaurant> {
  return updateRestaurant(
    id,
    { submit: true, foodResponsibilityAccepted: true, temporarilyClosed: false },
    opts,
  );
}

export async function setDishOptionSoldOut(
  restaurantId: number, groupId: number, optionId: number, soldOut: boolean, opts: AuthOpts
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/option-groups/${groupId}/options/${optionId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({soldOut}),
  });
  return parseJson<{ok: boolean}>(res, "Could not update option");
}

export async function createDishOptionGroup(
  restaurantId: number,
  dishId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/dish-models/${dishId}/option-groups`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ group: { id: number } }>(res, "Could not create option group");
  return data.group;
}

export async function createDishOption(
  restaurantId: number,
  groupId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/option-groups/${groupId}/options`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not create option");
}

export async function submitFoodSafetyQuiz(
  restaurantId: number,
  body: {
    articleVersion: string;
    answers: Record<string, string>;
    termsAccepted: boolean;
    foodResponsibilityAccepted?: boolean;
  },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/food-safety`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ passed: boolean; score: number; incorrect?: string[] }>(res, "Quiz failed");
}

export async function fetchFoodSafetyQuiz(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/restaurants/food-safety/quiz`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    articleVersion: string;
    passScore: number;
    sections: Array<{ id: string; titleKey: string; bodyKey: string }>;
    questions: Array<{ id: string; prompt: string; choices: Array<{ id: string; label: string }> }>;
  }>(res, "Quiz load failed");
}

export async function fetchAdminCountries(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/countries`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ countries: Array<Record<string, unknown>>; defaultDeny: boolean }>(
    res,
    "Country availability failed",
  );
}

export function statusLabel(status: string, t?: (key: string) => string): string {
  const code = String(status || "").toLowerCase();
  const key = "restaurant_state_" + (code === "cancelled" ? "canceled" : code);
  const label = t?.(key);
  if (label && label !== key) return label;
  return String(status || "").replace(/_/g, " ");
}

/* ─── Admin ─────────────────────────────────────────────────────────────── */

export async function fetchAdminRestaurants(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/admin/restaurants`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ restaurants?: Restaurant[] }>(res, "Failed to load restaurants");
  return data.restaurants ?? [];
}

export async function decideRestaurantApplication(
  id: number,
  body: { decision: string; note?: string; reason?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/${id}/application`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Application decision failed");
}

export async function suspendRestaurantAdmin(
  id: number,
  body: { reason?: string; note?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/${id}/suspend`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Suspend failed");
}

export async function fetchRestaurantIdentityPending(opts: AuthOpts & {country?:string}) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/identity/pending?${new URLSearchParams(opts.country?{country:opts.country}:{})}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ submissions?: any[] }>(res, "Failed to load identity queue");
  return data.submissions ?? [];
}

export async function decideRestaurantIdentity(
  idvId: number,
  body: { decision: "verified" | "rejected"; rejectionReason?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/identity/${idvId}/decide`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Identity decision failed");
}

export async function fetchAdminRestaurantDashboard(opts: AuthOpts & {country?:string}) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/dashboard?${new URLSearchParams(opts.country?{country:opts.country}:{})}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ dashboard?: Record<string, number> }>(res, "Dashboard failed");
  return data.dashboard ?? {};
}

export async function fetchAdminRestaurantDetail(id: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    restaurant: Restaurant;
    owner: any;
    identity: any;
    menu: any[];
    reports: any[];
    moderationHistory: any[];
  }>(res, "Restaurant detail failed");
}

export async function revokeRestaurantIdentity(
  id: number,
  body: { reason?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/${id}/identity/revoke`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Revoke identity failed");
}

export async function requestRestaurantIdentityDocuments(
  id: number,
  body: { reason?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/${id}/identity/request-documents`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Request documents failed");
}

export async function setRestaurantVisibilityAdmin(
  id: number,
  body: { action: "hide" | "restore" | "remove" | "reactivate"; reason?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/admin/restaurants/${id}/visibility`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Visibility update failed");
}

export async function moderateRestaurantMenuItem(
  restaurantId: number,
  itemId: number,
  body: { action: "hide" | "remove" | "restore" | "edit"; reason?: string; name?: string; price?: number },
  opts: AuthOpts,
) {
  const res = await fetch(
    `${getApiBase()}/admin/restaurants/${restaurantId}/menu-items/${itemId}`,
    {
      method: "PATCH",
      headers: headers(opts.token),
      body: JSON.stringify(body),
      signal: opts.signal,
    },
  );
  return parseJson(res, "Menu item moderation failed");
}

export async function fetchAdminRestaurantsFiltered(
  query: {
    q?: string; recent?: boolean; rejected?: boolean;
    status?: string;
    identityStatus?: string;
    country?: string;
    businessType?: string;
    category?: string;
  },
  opts: AuthOpts,
) {
  const qs = new URLSearchParams();
  if(query.recent)qs.set("recent","1");
  if(query.rejected)qs.set("rejected","1");
  if (query.q) qs.set("q", query.q);
  if (query.status) qs.set("status", query.status);
  if (query.identityStatus) qs.set("identityStatus", query.identityStatus);
  if (query.country) qs.set("country", query.country);
  if (query.businessType) qs.set("businessType", query.businessType);
  if (query.category) qs.set("category", query.category);
  const res = await fetch(`${getApiBase()}/admin/restaurants?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ restaurants?: any[] }>(res, "Failed to load restaurants");
  return data.restaurants ?? [];
}

/** Rate a completed restaurant order (1–5). Owners cannot rate their own restaurant. */
export async function rateRestaurant(
  restaurantId: number,
  body: { orderId: number; stars: number; comment?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/ratings`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not submit rating");
}

export async function fetchAdminRestaurantRecords(kind:"menu"|"orders"|"reports", params:{country?:string;q?:string;page:number},opts:AuthOpts) {
  const qs=new URLSearchParams({page:String(params.page)});
  if(params.country)qs.set("country",params.country);
  if(params.q)qs.set("q",params.q);
  const res=await fetch(`${getApiBase()}/admin/restaurants/records/${kind}?${qs}`,{headers:headers(opts.token),signal:opts.signal});
  return parseJson<{rows:any[];hasMore:boolean}>(res,"Failed to load records");
}
