/**
 * Parse Expo push / in-app notification payloads (schema v1 + legacy).
 * Does not authorize resources — the server open endpoint is the source of truth.
 */

export const NOTIFICATION_SCHEMA_VERSION = 1;

export type ParsedNotificationPayload = {
  schemaVersion: number;
  notificationId: number | null;
  type: string | null;
  module: string | null;
  resourceId: string | null;
  recipientUserId: number | null;
  listingId: number | null;
  referenceId: number | null;
  commentId: number | null;
  conversationId: number | null;
  url: string | null;
  screen: string | null;
  raw: Record<string, unknown>;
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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asUrl(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function parseNotificationPayload(
  data: Record<string, unknown> | null | undefined,
): ParsedNotificationPayload | null {
  if (!data || typeof data !== "object") return null;
  const params = asRecord(data.params);
  const notificationId =
    asPositiveInt(data.notificationId) ??
    asPositiveInt(data.notification_id) ??
    asPositiveInt(params?.notificationId);
  const conversationId =
    asPositiveInt(data.conversationId) ??
    asPositiveInt(params?.conversationId);
  const listingId =
    asPositiveInt(data.listingId) ??
    asPositiveInt(params?.listingId);
  const referenceId =
    asPositiveInt(data.referenceId) ??
    asPositiveInt(data.orderId) ??
    asPositiveInt(params?.orderId) ??
    asPositiveInt(data.jobId) ??
    asPositiveInt(data.deliveryId) ??
    asPositiveInt(params?.jobId) ??
    asPositiveInt(data.threadId) ??
    asPositiveInt(data.ticketId) ??
    conversationId;
  const resourceId =
    (typeof data.resourceId === "string" && data.resourceId.trim()) ||
    (asPositiveInt(data.resourceId) ? String(asPositiveInt(data.resourceId)) : null) ||
    (conversationId ? String(conversationId) : null) ||
    (referenceId ? String(referenceId) : null) ||
    (listingId ? String(listingId) : null);

  return {
    schemaVersion: asPositiveInt(data.schemaVersion) ?? 0,
    notificationId,
    type: typeof data.type === "string" ? data.type : null,
    module: typeof data.module === "string" ? data.module : null,
    resourceId,
    recipientUserId:
      asPositiveInt(data.recipientUserId) ??
      asPositiveInt(data.intendedUserId) ??
      asPositiveInt(data.userId),
    listingId,
    referenceId,
    commentId: asPositiveInt(data.commentId) ?? asPositiveInt(params?.commentId),
    conversationId,
    url: asUrl(data.url) ?? asUrl(data.path) ?? asUrl(data.deepLink),
    screen: typeof data.screen === "string" ? data.screen : null,
    raw: data,
  };
}

export function recipientMatches(
  payload: ParsedNotificationPayload | null,
  userId: number | null | undefined,
): boolean {
  if (!payload?.recipientUserId) return true;
  if (userId == null) return false;
  return Number(payload.recipientUserId) === Number(userId);
}
