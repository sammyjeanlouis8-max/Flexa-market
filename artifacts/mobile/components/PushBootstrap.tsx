/**
 * Registers Expo push token after auth and routes notification taps
 * into native Expo Router screens. Syncs in-app inbox marks on tap when
 * a notificationId is present — does not invent inbox rows (server is SoT).
 *
 * Security: never navigate private deep links while logged out, and never
 * open content whose intendedUserId belongs to another account.
 */
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useAuth } from "@/context/AuthContext";
import {
  notificationIdFromPushData,
  pathFromNotificationData,
} from "@/lib/notificationDeepLink";
import { markNotificationRead } from "@/lib/notificationsApi";
import {
  getActivePushUserId,
  registerExpoPushToken,
  setActivePushUser,
} from "@/lib/pushPrep";

function intendedUserMatches(data: Record<string, unknown> | undefined): boolean {
  if (!data) return true;
  const intended = data.intendedUserId ?? data.userId;
  if (intended == null) return true;
  const active = getActivePushUserId();
  if (active == null) return false;
  return Number(intended) === Number(active);
}

export function PushBootstrap() {
  const { token, user } = useAuth();
  const router = useRouter();
  const lastJwt = useRef<string | null>(null);
  const handledResponseIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!token) {
      lastJwt.current = null;
      setActivePushUser(null);
      return;
    }
    if (user?.id == null) return;
    if (token === lastJwt.current && getActivePushUserId() === user.id) return;
    lastJwt.current = token;
    setActivePushUser(user.id);
    void registerExpoPushToken(token, user?.id ?? null);
  }, [token, user?.id]);

  useEffect(() => {
    if (Platform.OS === "web") return;

    let disposed = false;
    const go = async (
      data: Record<string, unknown> | undefined,
      responseKey?: string,
    ) => {
      // Unauthorized / wrong-account deep links must not open private surfaces.
      if (disposed || !token || user?.id == null || getActivePushUserId() !== user.id || !intendedUserMatches(data)) {
        return;
      }

      if (responseKey) {
        if (handledResponseIds.current.has(responseKey)) return;
        handledResponseIds.current.add(responseKey);
        if (handledResponseIds.current.size > 40) {
          const first = handledResponseIds.current.values().next().value;
          if (first) handledResponseIds.current.delete(first);
        }
      }

      const notifId = notificationIdFromPushData(data);
      if (notifId && token) {
        void markNotificationRead(notifId, { token }).catch(() => {});
      }

      const path = pathFromNotificationData(data);
      if (path) router.push(path as any);
    };

    const subRecv = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      // Drop already-delivered cross-account leftovers after account switch.
      if (!intendedUserMatches(data)) {
        void Notifications.dismissNotificationAsync(notification.request.identifier).catch(
          () => {},
        );
      }
    });

    const subResp = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const key =
        response.notification.request.identifier ||
        `${response.notification.date}`;
      void go(data, key);
    });

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        const data = response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        const key =
          response.notification.request.identifier ||
          `${response.notification.date}`;
        void go(data, key);
      })
      .catch(() => {
        /* web / unsupported native modules */
      });

    return () => {
      disposed = true;
      subRecv.remove();
      subResp.remove();
    };
  }, [router, token, user?.id]);

  // On logout, wipe the tray and badge. Keep the stored push token until
  // unregister finishes; clearing it here raced the server DELETE.
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (token) return;
    setActivePushUser(null);
    void Notifications.dismissAllNotificationsAsync().catch(() => {});
    void Notifications.setBadgeCountAsync(0).catch(() => {});
  }, [token]);

  return null;
}
