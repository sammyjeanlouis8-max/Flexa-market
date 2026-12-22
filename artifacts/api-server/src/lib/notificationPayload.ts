/**
 * Canonical Expo/APNs notification data payload (schema v1).
 * Legacy fields (url, screen, params, intendedUserId) are preserved so older
 * app builds keep routing. New clients prefer the validated v1 fields.
 */

export const NOTIFICATION_SCHEMA_VERSION = 1;

export type NotificationModule =
  | "marketplace"
  | "orders"
  | "delivery"
  | "messages"
  | "wholesale"
  | "restaurant"
  | "beauty"
  | "services"
  | "autoparts"
  | "support"
  | "identity"
  | "subscription"
  | "boost"
  | "admin"
  | "system";

export type InferredNotificationRouting = {
  schemaVersion: number;
  notificationId: number | null;
  type: string | null;
  module: NotificationModule;
  resourceId: string | null;
  recipientUserId: number | null;
  listingId: number | null;
  referenceId: number | null;
  commentId: number | null;
  conversationId: number | null;
  url: string | null;
  screen: string | null;
};

const POSITIVE_ID = /^[1-9][0-9]{0,15}$/;

export function asPositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === "string" && POSITIVE_ID.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function asResourceId(value: unknown): string | null {
  const n = asPositiveInt(value);
  if (n) return String(n);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed.length <= 64 && /^[A-Za-z0-9._:-]+$/.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function pathnameFromUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const input = raw.trim();
  try {
    if (/^https?:\/\//i.test(input)) {
      const u = new URL(input);
      const host = u.hostname.replace(/^www\./, "");
      if (host !== "flexamarket.com") return null;
      return `${u.pathname}${u.search}`;
    }
  } catch {
    return null;
  }
  return input.startsWith("/") ? input : `/${input}`;
}

function firstIdFromPath(path: string | null, patterns: RegExp[]): number | null {
  if (!path) return null;
  const pathname = path.split("?")[0] ?? path;
  for (const re of patterns) {
    const m = pathname.match(re);
    if (m?.[1]) return asPositiveInt(m[1]);
  }
  return null;
}

export function inferModuleFromType(type: string | null, url: string | null): NotificationModule {
  const t = String(type || "").toLowerCase();
  const path = String(url || "").toLowerCase();
  if (t.startsWith("music") || path.includes("/music")) return "system";
  if (t.startsWith("wholesale") || path.includes("/wholesale")) return "wholesale";
  if (t.startsWith("restaurant") || t.includes("reservation") || path.includes("/restaurant")) {
    return "restaurant";
  }
  if (t.startsWith("beauty") || t.includes("appointment") || path.includes("/beauty") || path.includes("/seduire")) {
    return "beauty";
  }
  if (t.startsWith("services") || t.startsWith("booking") || t.startsWith("quote") || path.includes("/services")) {
    return "services";
  }
  if (t.startsWith("autoparts") || path.includes("/auto-parts") || path.includes("/autoparts")) {
    return "autoparts";
  }
  if (t.startsWith("support") || path.includes("/support")) return "support";
  if (t.startsWith("identity") || t === "kyc" || path.includes("/kyc") || path.includes("/settings/identity")) {
    return "identity";
  }
  if (t.startsWith("subscription") || path.includes("/subscription")) return "subscription";
  if (t.startsWith("boost") || t.startsWith("video_") || path.includes("/boost") || path.includes("/videos")) {
    return "boost";
  }
  if (t.startsWith("delivery") || t.startsWith("shipment") || t.startsWith("driver") || path.includes("/delivery")) {
    return "delivery";
  }
  if (
    t === "message" ||
    t.includes("message") ||
    path.includes("/messages") ||
    path.includes("/chat")
  ) {
    return "messages";
  }
  if (
    t.includes("order") ||
    t === "purchase" ||
    t === "new_order" ||
    t.includes("refund") ||
    t.includes("payment") ||
    path.includes("/orders") ||
    path.includes("/sales")
  ) {
    return "orders";
  }
  if (t.startsWith("admin") || path.includes("/admin")) return "admin";
  if (t === "system" || t === "admin_broadcast" || t === "system_alert") return "system";
  return "marketplace";
}

export function inferNotificationRouting(
  data: Record<string, unknown> | null | undefined,
  recipientUserId?: number | null,
): InferredNotificationRouting {
  const src = data ?? {};
  const params = asRecord(src.params);
  const url = pathnameFromUrl(src.url) ?? pathnameFromUrl(src.path) ?? pathnameFromUrl(src.deepLink);
  const type = typeof src.type === "string" && src.type.trim() ? src.type.trim() : null;
  const screen = typeof src.screen === "string" ? src.screen : null;

  const conversationId =
    asPositiveInt(src.conversationId) ??
    asPositiveInt(params?.conversationId) ??
    firstIdFromPath(url, [/^\/(?:messages|chat)\/(\d+)/, /^\/wholesale\/(?:chats|inquiries)\/(\d+)/]);

  const listingId =
    asPositiveInt(src.listingId) ??
    asPositiveInt(params?.listingId) ??
    asPositiveInt(params?.id) ??
    firstIdFromPath(url, [/^\/listings?\/(\d+)/, /^\/boost\/(\d+)/]);

  const commentId = asPositiveInt(src.commentId) ?? asPositiveInt(params?.commentId);

  const referenceId =
    asPositiveInt(src.referenceId) ??
    asPositiveInt(src.orderId) ??
    asPositiveInt(params?.orderId) ??
    asPositiveInt(src.jobId) ??
    asPositiveInt(src.deliveryId) ??
    asPositiveInt(params?.jobId) ??
    asPositiveInt(src.threadId) ??
    asPositiveInt(src.ticketId) ??
    asPositiveInt(params?.threadId) ??
    asPositiveInt(params?.ticketId) ??
    conversationId ??
    firstIdFromPath(url, [
      /^\/orders\/(\d+)/,
      /^\/delivery\/(?:tracking|job)\/(\d+)/,
      /^\/support\/(\d+)/,
      /^\/restaurant\/(?:orders|my-orders)\/(\d+)/,
      /^\/wholesale\/(?:orders|quotes|inquiries)\/(\d+)/,
      /^\/autoparts\/order\/(\d+)/,
      /^\/beauty\/(?:appointments|my-appointments)\/(\d+)/,
      /^\/services\/(?:bookings|my-bookings)\/(\d+)/,
    ]);

  const resourceId =
    asResourceId(src.resourceId) ??
    (conversationId ? String(conversationId) : null) ??
    (referenceId ? String(referenceId) : null) ??
    (listingId ? String(listingId) : null);

  const moduleRaw = typeof src.module === "string" ? src.module.trim().toLowerCase() : "";
  const module = (
    [
      "marketplace",
      "orders",
      "delivery",
      "messages",
      "wholesale",
      "restaurant",
      "beauty",
      "services",
      "autoparts",
      "support",
      "identity",
      "subscription",
      "boost",
      "admin",
      "system",
    ] as NotificationModule[]
  ).includes(moduleRaw as NotificationModule)
    ? (moduleRaw as NotificationModule)
    : inferModuleFromType(type, url);

  return {
    schemaVersion: asPositiveInt(src.schemaVersion) ?? 0,
    notificationId: asPositiveInt(src.notificationId) ?? asPositiveInt(src.notification_id) ?? asPositiveInt(params?.notificationId),
    type,
    module,
    resourceId,
    recipientUserId:
      asPositiveInt(src.recipientUserId) ??
      asPositiveInt(src.intendedUserId) ??
      asPositiveInt(recipientUserId),
    listingId,
    referenceId,
    commentId,
    conversationId,
    url,
    screen,
  };
}

/** Stamp v1 routing fields onto an outbound push payload without dropping legacy keys. */
export function stampNotificationPushData(
  userId: number,
  data: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const inferred = inferNotificationRouting(data, userId);
  return {
    ...(data ?? {}),
    schemaVersion: NOTIFICATION_SCHEMA_VERSION,
    recipientUserId: userId,
    intendedUserId: userId,
    type: inferred.type ?? data?.type ?? null,
    module: inferred.module,
    resourceId: inferred.resourceId,
    notificationId: inferred.notificationId,
  };
}
