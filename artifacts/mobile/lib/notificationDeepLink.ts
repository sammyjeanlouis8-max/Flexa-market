import { mapWebPathToNative } from "./nativePath";

/**
 * Map Expo push / notification payloads to native Expo Router paths.
 * Prefers server `data.screen` + `params`, then URL path mapping.
 */
export function pathFromNotificationData(data: Record<string, unknown> | undefined | null): string | null {
  if (!data) return null;

  const screen = typeof data.screen === "string" ? data.screen : null;
  const params = (data.params && typeof data.params === "object"
    ? (data.params as Record<string, unknown>)
    : null) as Record<string, unknown> | null;

  if (screen === "messages" || screen === "chat" || screen === "inbox") {
    const convId =
      params?.conversationId ??
      data.conversationId ??
      data.referenceId;
    if (convId != null && String(convId).length) return `/chat/${convId}`;
    return "/inbox";
  }
  if (screen === "orders" || screen === "order") {
    const orderId = params?.orderId ?? data.orderId ?? data.referenceId;
    if (orderId != null) return `/orders/${orderId}`;
    return "/orders";
  }
  if (screen === "listing" || screen === "listings" || screen === "product") {
    const listingId = params?.listingId ?? params?.id ?? data.listingId ?? data.referenceId;
    if (listingId != null && String(listingId).length) return `/listing/${listingId}`;
  }
  // Wallet pushes must not open wallet UI — land on Orders.
  if (screen === "wallet") return "/orders";
  if (screen === "notifications") return "/notifications";
  if (screen === "admin" || screen === "flexa-control") return "/admin";
  if (screen === "delivery" || screen === "driver" || screen === "delivery-tracking") {
    const jobId = params?.jobId ?? params?.id ?? data.jobId ?? data.referenceId ?? data.deliveryId;
    if (jobId != null && String(jobId).length) {
      return `/delivery-tracking?id=${encodeURIComponent(String(jobId))}`;
    }
    return "/driver-dashboard";
  }
  if (screen === "profile" || screen === "shop" || screen === "seller") {
    const profileId = params?.userId ?? params?.id ?? data.userId ?? data.referenceId;
    if (profileId != null && String(profileId).length) return `/shop/${profileId}`;
  }

  const url =
    (typeof data.url === "string" && data.url) ||
    (typeof data.path === "string" && data.path) ||
    null;
  if (url) {
    const mapped = mapWebPathToNative(url);
    if (mapped) return mapped;
  }

  return null;
}
