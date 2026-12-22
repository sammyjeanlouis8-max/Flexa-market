/**
 * Centralized push / in-app notification navigation.
 * Queues taps until auth + Expo Router are ready, resumes after login,
 * prevents duplicate opens, and never trusts payload ownership.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { getApiBase } from "./api";
import { musicEnabled } from "./musicFeature";
import { sanitizeNativePath } from "./notificationAllowlist";
import {
  parseNotificationPayload,
  recipientMatches,
} from "./notificationPayload";
import { fetchUnreadCount } from "./notificationsApi";

const PENDING_KEY = "flexa_pending_notification_open_v1";
const HANDLED_KEY = "flexa_handled_notification_responses_v1";

export type NotificationOpenErrorCode =
  | "not_found"
  | "deleted"
  | "forbidden"
  | "wrong_account"
  | "country_mismatch"
  | "unsupported"
  | "invalid"
  | "expired"
  | "cancelled"
  | "music_disabled"
  | "unavailable"
  | "network"
  | "logged_out";

export type NotificationNavResult =
  | { status: "navigated"; path: string }
  | { status: "login_required" }
  | { status: "ignored" }
  | { status: "error"; errorCode: NotificationOpenErrorCode };

type PendingOpen = {
  key: string;
  payload: Record<string, unknown>;
  at: number;
};

type RouterLike = {
  push: (href: any) => void;
  replace: (href: any) => void;
};

let navigationReady = false;
let authReady = false;
let authToken: string | null = null;
let authUserId: number | null = null;
let flushing = false;
const memoryHandled = new Set<string>();
const inFlight = new Set<string>();

export function setNotificationNavigationReady(ready: boolean) {
  navigationReady = ready;
}

export function setNotificationAuthState(opts: {
  ready: boolean;
  token: string | null;
  userId: number | null;
}) {
  authReady = opts.ready;
  authToken = opts.token;
  authUserId = opts.userId;
}

async function readHandled(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(HANDLED_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(parsed) ? parsed.slice(-40) : []);
  } catch {
    return new Set();
  }
}

async function rememberHandled(key: string) {
  memoryHandled.add(key);
  try {
    const current = await readHandled();
    current.add(key);
    await AsyncStorage.setItem(HANDLED_KEY, JSON.stringify([...current].slice(-40)));
  } catch {
    /* ignore */
  }
}

async function wasHandled(key: string): Promise<boolean> {
  if (memoryHandled.has(key)) return true;
  const stored = await readHandled();
  if (stored.has(key)) {
    memoryHandled.add(key);
    return true;
  }
  return false;
}

export async function persistPendingNotification(pending: PendingOpen): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    /* ignore */
  }
}

export async function readPendingNotification(): Promise<PendingOpen | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingOpen;
    if (!parsed?.key || !parsed.payload) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearPendingNotification(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
}

export function responseKeyFromNotification(response: Notifications.NotificationResponse | null): string | null {
  if (!response) return null;
  const identifier = response.notification.request.identifier;
  const date = response.notification.date;
  return identifier ? `resp:${identifier}` : `resp:${date}`;
}

export function payloadFromResponse(
  response: Notifications.NotificationResponse | null,
): Record<string, unknown> | null {
  const data = response?.notification.request.content.data;
  if (!data || typeof data !== "object") return null;
  return data as Record<string, unknown>;
}

function errorPath(errorCode: NotificationOpenErrorCode): string {
  return `/notification-open?error=${encodeURIComponent(errorCode)}`;
}

async function syncBadge(token: string) {
  try {
    const count = await fetchUnreadCount({ token });
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  } catch {
    /* badge is best-effort */
  }
}

async function clearLastResponseIfSupported() {
  const notificationsAny = Notifications as typeof Notifications & {
    clearLastNotificationResponseAsync?: () => Promise<void>;
  };
  if (typeof notificationsAny.clearLastNotificationResponseAsync === "function") {
    await notificationsAny.clearLastNotificationResponseAsync().catch(() => {});
  }
}

export async function resolveNotificationOpen(opts: {
  token: string;
  payload: Record<string, unknown>;
}): Promise<
  | { ok: true; path: string; unreadCount: number }
  | { ok: false; errorCode: NotificationOpenErrorCode }
> {
  const parsed = parseNotificationPayload(opts.payload);
  if (!parsed) return { ok: false, errorCode: "invalid" };
  if (!musicEnabled() && /music/i.test(`${parsed.type ?? ""} ${parsed.url ?? ""} ${parsed.screen ?? ""}`)) {
    return { ok: false, errorCode: "music_disabled" };
  }

  try {
    const res = await fetch(`${getApiBase()}/notifications/open`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.token}`,
      },
      body: JSON.stringify({
        schemaVersion: parsed.schemaVersion || undefined,
        notificationId: parsed.notificationId,
        type: parsed.type,
        module: parsed.module,
        resourceId: parsed.resourceId,
        recipientUserId: parsed.recipientUserId,
        listingId: parsed.listingId,
        referenceId: parsed.referenceId,
        commentId: parsed.commentId,
        conversationId: parsed.conversationId,
        url: parsed.url,
        screen: parsed.screen,
        params: parsed.raw.params,
        intendedUserId: parsed.recipientUserId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) return { ok: false, errorCode: "expired" };
    if (!res.ok || !data?.ok) {
      return { ok: false, errorCode: (data?.errorCode as NotificationOpenErrorCode) || "unavailable" };
    }
    const path = sanitizeNativePath(String(data.nativePath || data.href || ""));
    if (!path) return { ok: false, errorCode: "unsupported" };
    return { ok: true, path, unreadCount: Number(data.unreadCount ?? 0) };
  } catch {
    return { ok: false, errorCode: "network" };
  }
}

export async function openNotificationPayload(opts: {
  router: RouterLike;
  payload: Record<string, unknown>;
  responseKey?: string | null;
  fromColdStart?: boolean;
}): Promise<NotificationNavResult> {
  const key = opts.responseKey || `payload:${JSON.stringify(opts.payload).slice(0, 180)}`;
  if (await wasHandled(key)) return { status: "ignored" };
  if (inFlight.has(key)) return { status: "ignored" };
  inFlight.add(key);
  try {
    return await openNotificationPayloadLocked(opts, key);
  } finally {
    inFlight.delete(key);
  }
}

async function openNotificationPayloadLocked(
  opts: {
    router: RouterLike;
    payload: Record<string, unknown>;
    responseKey?: string | null;
    fromColdStart?: boolean;
  },
  key: string,
): Promise<NotificationNavResult> {

  const parsed = parseNotificationPayload(opts.payload);
  if (!authReady || !navigationReady) {
    await persistPendingNotification({ key, payload: opts.payload, at: Date.now() });
    return { status: "ignored" };
  }

  if (authToken && !authUserId) {
    await persistPendingNotification({ key, payload: opts.payload, at: Date.now() });
    return { status: "ignored" };
  }

  if (!authToken || !authUserId) {
    await persistPendingNotification({ key, payload: opts.payload, at: Date.now() });
    opts.router.replace("/auth/login");
    return { status: "login_required" };
  }

  if (!recipientMatches(parsed, authUserId)) {
    await rememberHandled(key);
    await clearPendingNotification();
    await clearLastResponseIfSupported();
    opts.router.push(errorPath("wrong_account") as any);
    return { status: "error", errorCode: "wrong_account" };
  }

  const resolved = await resolveNotificationOpen({ token: authToken, payload: opts.payload });
  if (!resolved.ok) {
    if (resolved.errorCode === "expired") {
      await persistPendingNotification({ key, payload: opts.payload, at: Date.now() });
      opts.router.replace("/auth/login");
      return { status: "login_required" };
    }
    if (resolved.errorCode === "network") {
      opts.router.push(errorPath("network") as any);
      return { status: "error", errorCode: "network" };
    }
    await rememberHandled(key);
    await clearPendingNotification();
    await clearLastResponseIfSupported();
    opts.router.push(errorPath(resolved.errorCode) as any);
    return { status: "error", errorCode: resolved.errorCode };
  }

  await rememberHandled(key);
  await clearPendingNotification();
  await clearLastResponseIfSupported();
  await syncBadge(authToken);
  opts.router.push(resolved.path as any);
  return { status: "navigated", path: resolved.path };
}

export async function flushPendingNotificationNavigation(router: RouterLike): Promise<void> {
  if (flushing) return;
  if (!authReady || !navigationReady) return;
  flushing = true;
  try {
    const pending = await readPendingNotification();
    if (pending) {
      await openNotificationPayload({
        router,
        payload: pending.payload,
        responseKey: pending.key,
        fromColdStart: true,
      });
      return;
    }

    const last = await Notifications.getLastNotificationResponseAsync().catch(() => null);
    if (!last) return;
    const payload = payloadFromResponse(last);
    const key = responseKeyFromNotification(last);
    if (!payload || !key) return;
    await openNotificationPayload({
      router,
      payload,
      responseKey: key,
      fromColdStart: true,
    });
  } finally {
    flushing = false;
  }
}

export async function openInAppNotification(opts: {
  router: RouterLike;
  token: string;
  notification: {
    id: number;
    type: string;
    listingId?: number | null;
    referenceId?: number | null;
    commentId?: number | null;
    actorId?: number | null;
  };
}): Promise<NotificationNavResult> {
  setNotificationAuthState({ ready: true, token: opts.token, userId: authUserId });
  return openNotificationPayload({
    router: opts.router,
    payload: {
      schemaVersion: 1,
      notificationId: opts.notification.id,
      type: opts.notification.type,
      listingId: opts.notification.listingId,
      referenceId: opts.notification.referenceId,
      commentId: opts.notification.commentId,
      resourceId: opts.notification.referenceId ?? opts.notification.listingId ?? opts.notification.actorId,
      recipientUserId: authUserId,
    },
    responseKey: `inbox:${opts.notification.id}:${Date.now()}`,
  });
}

/** Test helper */
export function __resetNotificationNavigationForTests() {
  navigationReady = false;
  authReady = false;
  authToken = null;
  authUserId = null;
  flushing = false;
  memoryHandled.clear();
}
