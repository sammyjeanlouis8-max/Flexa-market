/**
 * Server-side notification destination resolution.
 * Never trusts payload ownership: every resource is re-checked against the
 * authenticated user, role, and country isolation rules.
 */
import {
  db,
  notificationsTable,
  listingsTable,
  commentsTable,
  conversationsTable,
  transactionsTable,
  deliveriesTable,
  supportThreadsTable,
  restaurantOrdersTable,
  restaurantsTable,
  restaurantReservationsTable,
  beautyAppointmentsTable,
  beautyBusinessesTable,
  servicesBookingsTable,
  servicesBusinessesTable,
  autopartsOrdersTable,
  wholesaleOrdersTable,
  wholesaleInquiriesTable,
  boostsTable,
  usersTable,
} from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { getRole } from "../middlewares/auth";
import {
  canonicalizeMarketplaceCountry,
  listingCountryMatchesViewer,
} from "./marketplaceCountryEligibility";
import {
  asPositiveInt,
  inferNotificationRouting,
  type InferredNotificationRouting,
} from "./notificationPayload";
import { musicEnabled } from "./musicFeature";

export type NotificationOpenError =
  | "not_found"
  | "deleted"
  | "forbidden"
  | "wrong_account"
  | "country_mismatch"
  | "unsupported"
  | "invalid"
  | "expired"
  | "cancelled"
  | "music_disabled";

export type ResolvedNotificationDestination = {
  ok: true;
  href: string;
  nativePath: string;
  type: string;
  module: string;
  resourceId: string | null;
  notificationId: number | null;
  markedRead: boolean;
  unreadCount: number;
};

export type FailedNotificationDestination = {
  ok: false;
  errorCode: NotificationOpenError;
  notificationId: number | null;
};

export type NotificationOpenResult = ResolvedNotificationDestination | FailedNotificationDestination;

type Viewer = typeof usersTable.$inferSelect;

const ORDER_TYPES = new Set([
  "purchase",
  "new_order",
  "order_confirmed",
  "order_confirmed_pin",
  "order_shipped",
  "order_delivered",
  "order_cancelled",
  "order_update",
  "order_status",
  "order_placed_pending_payment",
  "shipment_created",
  "shipment_shipped",
  "shipment_in_transit",
  "shipment_out_for_delivery",
  "shipment_delivered",
  "shipment_exception",
  "shipment_returned",
  "card_refund",
  "payment_refunded",
  "payment_confirmation",
  "payment_paid",
  "return_requested",
  "refund",
  "refunded",
]);

const DELIVERY_TRACKING_TYPES = new Set([
  "delivery_picked_up",
  "delivery_pin",
  "delivery_on_the_way",
  "delivery_arrived",
  "delivery_arrived_pickup",
  "delivery_delivered",
  "delivery_completed",
  "delivery_status_update",
  "delivery_buyer_absent",
  "delivery_rescheduled",
  "delivery_returned",
  "delivery_confirmed",
  "delivery_failed",
  "delivery_failed_pickup",
  "delivery_seller_closed",
  "driver_assigned",
  "driver_timeout",
  "driver_cancelled",
]);

const LISTING_PUBLIC_TYPES = new Set([
  "like",
  "comment",
  "comment_like",
  "share",
  "new_listing",
  "offer_received",
  "offer_accepted",
  "offer_rejected",
  "offer_counter",
]);

const LISTING_SELLER_TYPES = new Set([
  "listing_approved",
  "listing_rejected",
  "moderation_approved",
  "moderation_rejected",
  "moderation_pending",
  "listing_appeal",
  "video_ready",
]);

const BOOST_TYPES = new Set([
  "boost_approved",
  "boost_activated",
  "boost_expired",
  "boost_rejected",
  "boost_pending_review",
  "boost_cancelled",
  "boost",
  "video_like",
  "video_comment",
  "video_share",
]);

function fail(errorCode: NotificationOpenError, notificationId: number | null): FailedNotificationDestination {
  return { ok: false, errorCode, notificationId };
}

function isStaff(user: Viewer): boolean {
  const role = getRole(user);
  return role === "admin" || role === "superadmin" || role === "moderator" || role === "support";
}

function adminCountryAllowed(user: Viewer, resourceCountry: string | null | undefined): boolean {
  if (getRole(user) === "superadmin") return true;
  if (!isStaff(user)) return false;
  const resource = canonicalizeMarketplaceCountry(resourceCountry);
  if (!resource) return true;
  const scoped: string[] = [];
  if (user.adminScopeCountries) {
    try {
      const parsed = JSON.parse(user.adminScopeCountries);
      if (Array.isArray(parsed)) {
        for (const c of parsed) {
          const canon = canonicalizeMarketplaceCountry(String(c));
          if (canon) scoped.push(canon);
        }
      }
    } catch {
      /* ignore malformed scope */
    }
  }
  const single = canonicalizeMarketplaceCountry(user.adminScopeCountry);
  if (single) scoped.push(single);
  if (scoped.length === 0) return true;
  return scoped.includes(resource);
}

async function unreadCountFor(userId: number): Promise<number> {
  const rows = await db
    .select({ id: notificationsTable.id })
    .from(notificationsTable)
    .where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.isRead, false)));
  return rows.length;
}

async function markOneRead(userId: number, notificationId: number | null): Promise<boolean> {
  if (!notificationId) return false;
  const updated = await db
    .update(notificationsTable)
    .set({ isRead: true })
    .where(and(eq(notificationsTable.id, notificationId), eq(notificationsTable.userId, userId)))
    .returning({ id: notificationsTable.id });
  return updated.length > 0;
}

async function authorizeListing(
  listingId: number,
  user: Viewer,
  opts: { sellerOnly?: boolean; allowUnapprovedOwner?: boolean },
): Promise<{ ok: true } | FailedNotificationDestination> {
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) return fail("deleted", null);
  const isOwner = listing.sellerId === user.id;
  if (opts.sellerOnly && !isOwner && !isStaff(user)) return fail("forbidden", null);
  if (listing.moderationStatus !== "approved" && !isOwner && !isStaff(user) && !opts.allowUnapprovedOwner) {
    return fail("deleted", null);
  }
  if (isStaff(user) && !adminCountryAllowed(user, listing.country)) return fail("country_mismatch", null);
  if (!isOwner && !isStaff(user) && listing.country) {
    const viewerCountry = canonicalizeMarketplaceCountry(user.country);
    if (!viewerCountry) return fail("country_mismatch", null);
    if (!listingCountryMatchesViewer(listing.country, viewerCountry)) return fail("country_mismatch", null);
  }
  return { ok: true };
}

async function authorizeConversation(conversationId: number, user: Viewer) {
  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, conversationId)).limit(1);
  if (!conv) return { error: fail("deleted", null), conv: null };
  if (conv.buyerId !== user.id && conv.sellerId !== user.id && !isStaff(user)) {
    return { error: fail("forbidden", null), conv: null };
  }
  return { error: null, conv };
}

async function authorizeOrder(orderId: number, user: Viewer) {
  const [tx] = await db.select().from(transactionsTable).where(eq(transactionsTable.id, orderId)).limit(1);
  if (!tx || tx.type !== "purchase") return fail("deleted", null);
  if (tx.userId === user.id) return null;
  if (tx.listingId) {
    const [listing] = await db
      .select({ sellerId: listingsTable.sellerId, country: listingsTable.country })
      .from(listingsTable)
      .where(eq(listingsTable.id, tx.listingId))
      .limit(1);
    if (listing?.sellerId === user.id) return null;
    if (isStaff(user) && adminCountryAllowed(user, listing?.country ?? tx.listingCountry)) return null;
  } else if (isStaff(user)) {
    return null;
  }
  if (user.managedSellerId && tx.listingId) {
    const [listing] = await db
      .select({ sellerId: listingsTable.sellerId })
      .from(listingsTable)
      .where(eq(listingsTable.id, tx.listingId))
      .limit(1);
    if (listing?.sellerId === user.managedSellerId) return null;
  }
  return fail("forbidden", null);
}

async function authorizeDelivery(deliveryId: number, user: Viewer) {
  const [row] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!row) return fail("deleted", null);
  if (row.buyerId === user.id || row.sellerId === user.id || row.driverUserId === user.id) return null;
  if (isStaff(user) && adminCountryAllowed(user, row.country)) return null;
  return fail("forbidden", null);
}

function nativePathForConversation(conversationType: string | null | undefined, conversationId: number): string {
  // Existing native chat screen serves marketplace, wholesale, restaurant, beauty,
  // services, and autoparts conversations. Do not invent a second chat stack.
  void conversationType;
  return `/chat/${conversationId}`;
}

export function mapRoutingToNativePath(
  routing: InferredNotificationRouting,
  extras?: {
    conversationType?: string | null;
    sellerView?: boolean;
    restaurantId?: number | null;
    businessId?: number | null;
  },
): string | null {
  const type = String(routing.type || "").toLowerCase();
  const module = routing.module;
  const resourceNum = asPositiveInt(routing.resourceId);
  const listingId = routing.listingId ?? (module === "marketplace" || module === "boost" ? resourceNum : null);
  const referenceId = routing.referenceId ?? resourceNum;
  const conversationId = routing.conversationId ?? (module === "messages" ? resourceNum : null);

  if (!musicEnabled() && (type.startsWith("music") || String(routing.url || "").includes("/music"))) {
    return null;
  }

  if (type === "message" || module === "messages" || routing.screen === "messages" || routing.screen === "chat") {
    if (conversationId) return nativePathForConversation(extras?.conversationType, conversationId);
    return "/inbox";
  }

  if (ORDER_TYPES.has(type) || routing.screen === "orders" || routing.screen === "order") {
    if (referenceId) return `/orders/${referenceId}`;
    return type === "purchase" || type === "new_order" ? "/sales" : "/orders";
  }

  if (DELIVERY_TRACKING_TYPES.has(type) || type.startsWith("delivery_") || routing.screen === "delivery") {
    if (type === "delivery_paid" || type === "delivery_earnings" || type === "delivery_hold_release") {
      return "/orders";
    }
    if (referenceId) return `/delivery-tracking?id=${referenceId}`;
    return "/driver-dashboard";
  }

  if (type.startsWith("driver_")) {
    if (type === "driver_assigned" || type === "driver_timeout") {
      return referenceId ? `/delivery-tracking?id=${referenceId}` : "/driver-dashboard";
    }
    return "/driver-apply";
  }

  if (type.startsWith("support") || routing.screen === "support" || module === "support") {
    return referenceId ? `/support/${referenceId}` : "/support";
  }

  if (LISTING_SELLER_TYPES.has(type)) {
    if (type === "video_ready") return "/my-drafts";
    return listingId ? `/sell-edit/${listingId}` : "/my-listings";
  }

  if (LISTING_PUBLIC_TYPES.has(type) || routing.screen === "listing" || routing.screen === "product") {
    if (!listingId) return "/notifications";
    if (routing.commentId) return `/listing/${listingId}?commentId=${routing.commentId}`;
    return `/listing/${listingId}`;
  }

  if (BOOST_TYPES.has(type) || module === "boost") {
    if (listingId) return `/videos/watch?id=${listingId}`;
    return "/my-boosts";
  }

  if (type.startsWith("subscription") || module === "subscription") return "/subscription";
  if (type.startsWith("identity") || type === "kyc" || module === "identity") return "/kyc";

  if (module === "wholesale" || type.startsWith("wholesale")) {
    if (type.includes("message") || extras?.conversationType === "wholesale") {
      if (conversationId) return `/chat/${conversationId}`;
      if (referenceId) return `/wholesale/inquiries/${referenceId}`;
    }
    if (type.includes("order") && referenceId) return `/wholesale/orders/${referenceId}`;
    if (type.includes("quote") && referenceId) return `/wholesale/quotes/${referenceId}`;
    if (type.includes("inquiry") && referenceId) return `/wholesale/inquiries/${referenceId}`;
    if (type === "wholesale_dispute") return "/wholesale/disputes";
    return "/wholesale/notifications";
  }

  if (module === "restaurant" || type.startsWith("restaurant") || type.includes("reservation")) {
    if (type.includes("reservation") || type === "new_reservation") {
      if (extras?.sellerView) {
        const rid = extras.restaurantId ? `rid=${extras.restaurantId}` : "";
        const id = referenceId ? `id=${referenceId}` : "";
        const q = [rid, id].filter(Boolean).join("&");
        return `/restaurant/owner/reservations${q ? `?${q}` : ""}`;
      }
      return `/restaurant/my-reservations${referenceId ? `?id=${referenceId}` : ""}`;
    }
    if (extras?.sellerView) {
      const rid = extras.restaurantId ? `rid=${extras.restaurantId}` : "";
      const id = referenceId ? `id=${referenceId}` : "";
      const q = [rid, id].filter(Boolean).join("&");
      return `/restaurant/owner/orders${q ? `?${q}` : ""}`;
    }
    if (referenceId) return `/restaurant/my-orders?id=${referenceId}`;
    return "/restaurant/my-orders";
  }

  if (module === "beauty" || type.includes("appointment") || type.startsWith("beauty")) {
    if (type.includes("message") && conversationId) return `/chat/${conversationId}`;
    if (extras?.sellerView) {
      const biz = extras.businessId ? `businessId=${extras.businessId}` : "";
      const id = referenceId ? `id=${referenceId}` : "";
      const q = [biz, id].filter(Boolean).join("&");
      return `/beauty/center-calendar${q ? `?${q}` : ""}`;
    }
    if (referenceId) return `/beauty/my-appointments?id=${referenceId}`;
    return "/beauty/my-appointments";
  }

  if (module === "services" || type.startsWith("booking") || type.startsWith("quote") || type.startsWith("services")) {
    if (type.includes("message") && conversationId) return `/chat/${conversationId}`;
    if (type.startsWith("quote") && referenceId) return "/services/my-quotes";
    if (extras?.sellerView) {
      const biz = extras.businessId ? `businessId=${extras.businessId}` : "";
      const id = referenceId ? `id=${referenceId}` : "";
      const q = [biz, id].filter(Boolean).join("&");
      return `/services/center-calendar${q ? `?${q}` : ""}`;
    }
    if (referenceId) return `/services/my-bookings?id=${referenceId}`;
    return "/services/my-bookings";
  }

  if (module === "autoparts" || type.startsWith("autoparts")) {
    if (type.includes("message") && conversationId) return `/chat/${conversationId}`;
    if (type === "autoparts_offer") return "/autoparts/offers";
    if (referenceId && (type.includes("sale") || type.includes("paid") || type.includes("ship") || type.includes("refund") || type.includes("order"))) {
      return `/autoparts/order/${referenceId}`;
    }
    if (listingId) return `/autoparts/${listingId}`;
    return "/autoparts/orders";
  }

  if (type === "follow" || type === "new_follower") {
    return routing.resourceId ? `/shop/${routing.resourceId}` : "/notifications";
  }

  if (type === "admin_broadcast" || type === "system" || type === "system_alert" || module === "admin") {
    if (routing.url) {
      const mapped = mapLegacyUrlToNative(routing.url);
      if (mapped) return mapped;
    }
    return "/notifications";
  }

  if (routing.url) {
    const mapped = mapLegacyUrlToNative(routing.url);
    if (mapped) return mapped;
  }

  if (listingId) return `/listing/${listingId}`;
  if (conversationId) return `/chat/${conversationId}`;
  // Never fall back to Home when a notification was opened.
  return "/notifications";
}

export function mapLegacyUrlToNative(url: string): string | null {
  const path = url.split("#")[0] ?? url;
  const [pathname, search = ""] = path.split("?");
  const normalized = (pathname || "/").replace(/\/+$/, "") || "/";
  const q = search ? `?${search}` : "";

  if (normalized === "/" || normalized === "/home") return "/notifications";
  if (normalized === "/messages" || normalized === "/inbox") return "/inbox";
  if (normalized === "/notifications") return "/notifications";
  if (normalized === "/orders") return "/orders";
  if (normalized === "/sales") return "/sales";
  if (normalized === "/offers") return "/offers";
  if (normalized === "/kyc" || normalized === "/settings/identity") return "/kyc";
  if (normalized === "/subscription") return "/subscription";
  if (normalized === "/support") return "/support";
  if (normalized === "/wallet" || normalized.startsWith("/wallet/")) return "/orders";
  if (normalized.startsWith("/music")) return null;

  let m = normalized.match(/^\/(?:messages|chat)\/(\d+)$/);
  if (m) return `/chat/${m[1]}`;
  m = normalized.match(/^\/orders\/(\d+)$/);
  if (m) return `/orders/${m[1]}`;
  m = normalized.match(/^\/listings?\/(\d+)(?:\/video)?$/);
  if (m) return normalized.endsWith("/video") ? `/videos/watch?id=${m[1]}` : `/listing/${m[1]}${q}`;
  m = normalized.match(/^\/support\/(\d+)$/);
  if (m) return `/support/${m[1]}`;
  m = normalized.match(/^\/delivery\/(?:tracking|job)\/(\d+)$/);
  if (m) return `/delivery-tracking?id=${m[1]}`;
  m = normalized.match(/^\/(?:profile|shop)\/(\d+)$/);
  if (m) return `/shop/${m[1]}`;
  m = normalized.match(/^\/wholesale\/(orders|quotes|inquiries)\/(\d+)$/);
  if (m) return `/wholesale/${m[1]}/${m[2]}`;
  m = normalized.match(/^\/autoparts\/order\/(\d+)$/);
  if (m) return `/autoparts/order/${m[1]}`;
  if (normalized.startsWith("/restaurant")) return `/restaurant/my-orders${q}`;
  if (normalized.startsWith("/beauty") || normalized.startsWith("/seduire")) return `/beauty/my-appointments${q}`;
  if (normalized.startsWith("/services")) return `/services/my-bookings${q}`;
  if (normalized.startsWith("/wholesale")) return "/wholesale/notifications";
  if (normalized.startsWith("/autoparts") || normalized.startsWith("/auto-parts")) return "/autoparts/orders";
  return null;
}

async function authorizeNativePath(
  nativePath: string,
  routing: InferredNotificationRouting,
  user: Viewer,
): Promise<{
  error: FailedNotificationDestination | null;
  sellerView?: boolean;
  conversationType?: string | null;
  restaurantId?: number | null;
  businessId?: number | null;
}> {
  const pathOnly = nativePath.split("?")[0] ?? nativePath;
  const query = nativePath.includes("?") ? new URLSearchParams(nativePath.split("?")[1]) : null;

  if (pathOnly.startsWith("/music")) return { error: fail("music_disabled", routing.notificationId) };

  let m = pathOnly.match(/^\/chat\/(\d+)$/);
  if (m) {
    const auth = await authorizeConversation(Number(m[1]), user);
    if (auth.error) return { error: { ...auth.error, notificationId: routing.notificationId } };
    return { error: null, conversationType: auth.conv?.conversationType ?? null };
  }

  m = pathOnly.match(/^\/orders\/(\d+)$/);
  if (m) {
    const err = await authorizeOrder(Number(m[1]), user);
    return { error: err ? { ...err, notificationId: routing.notificationId } : null };
  }

  m = pathOnly.match(/^\/listing\/(\d+)$/);
  if (m) {
    const sellerOnly = LISTING_SELLER_TYPES.has(String(routing.type || ""));
    const auth = await authorizeListing(Number(m[1]), user, { sellerOnly, allowUnapprovedOwner: true });
    if (!auth.ok) return { error: { ...auth, notificationId: routing.notificationId } };
    if (routing.commentId) {
      const [comment] = await db
        .select()
        .from(commentsTable)
        .where(and(eq(commentsTable.id, routing.commentId), eq(commentsTable.listingId, Number(m[1]))))
        .limit(1);
      if (!comment || comment.isDeleted) return { error: fail("deleted", routing.notificationId) };
    }
    return { error: null };
  }

  m = pathOnly.match(/^\/sell-edit\/(\d+)$/);
  if (m) {
    const auth = await authorizeListing(Number(m[1]), user, { sellerOnly: true, allowUnapprovedOwner: true });
    if (!auth.ok) return { error: { ...auth, notificationId: routing.notificationId } };
    return { error: null };
  }

  m = pathOnly.match(/^\/support\/(\d+)$/);
  if (m) {
    const [thread] = await db.select().from(supportThreadsTable).where(eq(supportThreadsTable.id, Number(m[1]))).limit(1);
    if (!thread) return { error: fail("deleted", routing.notificationId) };
    const allowed =
      thread.userId === user.id ||
      thread.assignedAdminId === user.id ||
      isStaff(user);
    if (!allowed) return { error: fail("forbidden", routing.notificationId) };
    if (isStaff(user) && thread.country && !adminCountryAllowed(user, thread.country) && thread.userId !== user.id) {
      return { error: fail("country_mismatch", routing.notificationId) };
    }
    return { error: null };
  }

  const deliveryId = asPositiveInt(query?.get("id")) ?? routing.referenceId;
  if (pathOnly === "/delivery-tracking" || pathOnly.startsWith("/delivery/job/")) {
    const id = pathOnly.startsWith("/delivery/job/")
      ? asPositiveInt(pathOnly.split("/")[3])
      : deliveryId;
    if (!id) return { error: fail("invalid", routing.notificationId) };
    const err = await authorizeDelivery(id, user);
    return { error: err ? { ...err, notificationId: routing.notificationId } : null };
  }

  m = pathOnly.match(/^\/videos\/watch$/);
  if (m || pathOnly === "/videos/watch") {
    const listingId = asPositiveInt(query?.get("id")) ?? routing.listingId;
    if (!listingId) return { error: fail("invalid", routing.notificationId) };
    const auth = await authorizeListing(listingId, user, { sellerOnly: true, allowUnapprovedOwner: true });
    if (!auth.ok) return { error: { ...auth, notificationId: routing.notificationId } };
    const [boost] = await db.select().from(boostsTable).where(eq(boostsTable.listingId, listingId)).limit(1);
    if (!boost && String(routing.type || "").startsWith("boost")) {
      // Listing still exists for the seller; boost row may have expired.
    }
    return { error: null };
  }

  if (pathOnly.startsWith("/restaurant/")) {
    const id = asPositiveInt(query?.get("id")) ?? routing.referenceId;
    if (pathOnly.includes("reservation")) {
      if (!id) return { error: null };
      const [row] = await db.select().from(restaurantReservationsTable).where(eq(restaurantReservationsTable.id, id)).limit(1);
      if (!row) return { error: fail("deleted", routing.notificationId) };
      const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, row.restaurantId)).limit(1);
      const sellerView = restaurant?.ownerId === user.id;
      if (row.customerId !== user.id && !sellerView && !isStaff(user)) {
        return { error: fail("forbidden", routing.notificationId) };
      }
      if (restaurant?.country && !sellerView && row.customerId === user.id) {
        const viewer = canonicalizeMarketplaceCountry(user.country);
        if (viewer && !listingCountryMatchesViewer(restaurant.country, viewer) && !isStaff(user)) {
          return { error: fail("country_mismatch", routing.notificationId) };
        }
      }
      if (["cancelled", "rejected"].includes(String(row.status)) && routing.type?.includes("cancel")) {
        // Still open the reservation so the user sees the cancelled state.
      }
      return { error: null, sellerView, restaurantId: row.restaurantId };
    }
    if (!id) return { error: null };
    const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, id)).limit(1);
    if (!order) return { error: fail("deleted", routing.notificationId) };
    const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, order.restaurantId)).limit(1);
    const sellerView = restaurant?.ownerId === user.id;
    if (order.customerId !== user.id && !sellerView && !isStaff(user)) {
      return { error: fail("forbidden", routing.notificationId) };
    }
    return { error: null, sellerView, restaurantId: order.restaurantId };
  }

  if (pathOnly.startsWith("/beauty/")) {
    const id = asPositiveInt(query?.get("id")) ?? routing.referenceId;
    if (!id) return { error: null };
    const [appt] = await db.select().from(beautyAppointmentsTable).where(eq(beautyAppointmentsTable.id, id)).limit(1);
    if (!appt) return { error: fail("deleted", routing.notificationId) };
    const [biz] = await db.select().from(beautyBusinessesTable).where(eq(beautyBusinessesTable.id, appt.businessId)).limit(1);
    const sellerView = biz?.ownerId === user.id;
    if (appt.customerId !== user.id && !sellerView && !isStaff(user)) {
      return { error: fail("forbidden", routing.notificationId) };
    }
    return { error: null, sellerView, businessId: appt.businessId };
  }

  if (pathOnly.startsWith("/services/")) {
    const id = asPositiveInt(query?.get("id")) ?? routing.referenceId;
    if (!id) return { error: null };
    const [booking] = await db.select().from(servicesBookingsTable).where(eq(servicesBookingsTable.id, id)).limit(1);
    if (!booking) return { error: fail("deleted", routing.notificationId) };
    const [biz] = await db.select().from(servicesBusinessesTable).where(eq(servicesBusinessesTable.id, booking.businessId)).limit(1);
    const sellerView = biz?.ownerId === user.id;
    if (booking.customerId !== user.id && !sellerView && !isStaff(user)) {
      return { error: fail("forbidden", routing.notificationId) };
    }
    return { error: null, sellerView, businessId: booking.businessId };
  }

  m = pathOnly.match(/^\/autoparts\/order\/(\d+)$/);
  if (m) {
    const [order] = await db.select().from(autopartsOrdersTable).where(eq(autopartsOrdersTable.id, Number(m[1]))).limit(1);
    if (!order) return { error: fail("deleted", routing.notificationId) };
    if (order.buyerId !== user.id && order.sellerId !== user.id && !isStaff(user)) {
      return { error: fail("forbidden", routing.notificationId) };
    }
    return { error: null };
  }

  m = pathOnly.match(/^\/wholesale\/orders\/(\d+)$/);
  if (m) {
    const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, Number(m[1]))).limit(1);
    if (!order) return { error: fail("deleted", routing.notificationId) };
    if (order.buyerId !== user.id && order.sellerId !== user.id && !isStaff(user)) {
      return { error: fail("forbidden", routing.notificationId) };
    }
    return { error: null };
  }

  m = pathOnly.match(/^\/wholesale\/inquiries\/(\d+)$/);
  if (m) {
    const [row] = await db.select().from(wholesaleInquiriesTable).where(eq(wholesaleInquiriesTable.id, Number(m[1]))).limit(1);
    if (!row) return { error: fail("deleted", routing.notificationId) };
    if (row.buyerId !== user.id && row.sellerId !== user.id && !isStaff(user)) {
      return { error: fail("forbidden", routing.notificationId) };
    }
    return { error: null };
  }

  m = pathOnly.match(/^\/shop\/(\d+)$/);
  if (m) {
    const [profile] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, Number(m[1]))).limit(1);
    if (!profile) return { error: fail("deleted", routing.notificationId) };
    return { error: null };
  }

  // Collection screens (inbox, orders, kyc, subscription, notifications) are
  // allowed only after auth; they do not expose another account's resource.
  return { error: null };
}

export async function resolveAndOpenNotification(opts: {
  user: Viewer;
  payload: Record<string, unknown>;
  markRead?: boolean;
}): Promise<NotificationOpenResult> {
  const user = opts.user;
  const inferred = inferNotificationRouting(opts.payload, user.id);

  const claimedRecipient =
    asPositiveInt(opts.payload.recipientUserId) ?? asPositiveInt(opts.payload.intendedUserId);
  if (claimedRecipient && claimedRecipient !== user.id) {
    return fail("wrong_account", inferred.notificationId);
  }

  let routing = inferred;
  let notificationId = inferred.notificationId;

  if (notificationId) {
    const [row] = await db
      .select()
      .from(notificationsTable)
      .where(and(eq(notificationsTable.id, notificationId), eq(notificationsTable.userId, user.id)))
      .limit(1);
    if (!row) return fail("not_found", notificationId);
    routing = inferNotificationRouting(
      {
        ...opts.payload,
        type: row.type,
        listingId: row.listingId,
        referenceId: row.referenceId,
        commentId: row.commentId,
        notificationId: row.id,
        recipientUserId: user.id,
      },
      user.id,
    );
    routing.listingId = row.listingId ?? routing.listingId;
    routing.referenceId = row.referenceId ?? routing.referenceId;
    routing.commentId = row.commentId ?? routing.commentId;
    routing.type = row.type;
    routing.notificationId = row.id;
    if (row.type === "message" && row.referenceId) {
      routing.conversationId = row.referenceId;
      routing.resourceId = String(row.referenceId);
      routing.module = "messages";
    }
    if (row.actorId && (row.type === "follow" || row.type === "new_follower")) {
      routing.resourceId = String(row.actorId);
    }
  }

  if (!musicEnabled() && String(routing.type || "").startsWith("music")) {
    return fail("music_disabled", notificationId);
  }

  let conversationType: string | null = null;
  let sellerView = false;
  if (routing.conversationId) {
    const auth = await authorizeConversation(routing.conversationId, user);
    if (auth.error) return { ...auth.error, notificationId };
    conversationType = auth.conv?.conversationType ?? null;
    if (conversationType === "wholesale") routing.module = "wholesale";
    if (conversationType === "restaurant") routing.module = "restaurant";
    if (conversationType === "beauty") routing.module = "beauty";
    if (conversationType === "services") routing.module = "services";
    if (conversationType === "autoparts") routing.module = "autoparts";
  }

  // Probe seller vs buyer for module resources before mapping the path.
  if ((routing.module === "restaurant" || routing.module === "beauty" || routing.module === "services") && routing.referenceId) {
    const probe = mapRoutingToNativePath(routing, { conversationType, sellerView: false });
    if (probe) {
      const probed = await authorizeNativePath(probe, routing, user);
      if (probed.error && probed.error.errorCode !== "forbidden") {
        return probed.error;
      }
      sellerView = !!probed.sellerView;
    }
  }

  const nativePath = mapRoutingToNativePath(routing, {
    conversationType,
    sellerView,
    restaurantId: null,
    businessId: null,
  });
  if (!nativePath) {
    return fail(routing.type ? "unsupported" : "invalid", notificationId);
  }

  const authz = await authorizeNativePath(nativePath, routing, user);
  if (authz.error) return authz.error;
  if (authz.sellerView && authz.sellerView !== sellerView) {
    sellerView = true;
  }
  const finalPath =
    mapRoutingToNativePath(routing, {
      conversationType,
      sellerView: !!authz.sellerView,
      restaurantId: authz.restaurantId ?? null,
      businessId: authz.businessId ?? null,
    }) ?? nativePath;

  const finalAuth = finalPath === nativePath ? authz : await authorizeNativePath(finalPath, routing, user);
  if (finalAuth.error) return finalAuth.error;

  let markedRead = false;
  if (opts.markRead !== false && notificationId) {
    markedRead = await markOneRead(user.id, notificationId);
  }
  const unreadCount = await unreadCountFor(user.id);

  return {
    ok: true,
    href: finalPath,
    nativePath: finalPath,
    type: routing.type || "unknown",
    module: routing.module,
    resourceId: routing.resourceId,
    notificationId,
    markedRead,
    unreadCount,
  };
}
