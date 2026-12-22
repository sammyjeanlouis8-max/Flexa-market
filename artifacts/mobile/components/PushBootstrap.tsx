/**
 * Registers Expo push token after auth and routes notification taps
 * through the centralized notification navigation service.
 *
 * Cold-start responses are queued until auth, app init, and Expo Router
 * are ready. Logged-out taps resume after a successful authorized login.
 */
import * as Notifications from "expo-notifications";
import { useRootNavigationState, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useAuth } from "@/context/AuthContext";
import {
  flushPendingNotificationNavigation,
  openNotificationPayload,
  payloadFromResponse,
  persistPendingNotification,
  responseKeyFromNotification,
  setNotificationAuthState,
  setNotificationNavigationReady,
} from "@/lib/notificationNavigationService";
import { parseNotificationPayload, recipientMatches } from "@/lib/notificationPayload";
import {
  clearLocalPushState,
  registerExpoPushToken,
  setActivePushUser,
} from "@/lib/pushPrep";

export function PushBootstrap() {
  const { token, user, isLoading } = useAuth();
  const router = useRouter();
  const navState = useRootNavigationState();
  const lastJwt = useRef<string | null>(null);

  useEffect(() => {
    setNotificationNavigationReady(!!navState?.key);
  }, [navState?.key]);

  useEffect(() => {
    setNotificationAuthState({
      ready: !isLoading,
      token: token ?? null,
      userId: user?.id ?? null,
    });
  }, [isLoading, token, user?.id]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!token) {
      lastJwt.current = null;
      setActivePushUser(null);
      return;
    }
    if (token === lastJwt.current) return;
    lastJwt.current = token;
    if (user?.id != null) setActivePushUser(user.id);
    void registerExpoPushToken(token, user?.id ?? null);
  }, [token, user?.id]);

  useEffect(() => {
    if (Platform.OS === "web") return;

    const subRecv = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      const parsed = parseNotificationPayload(data);
      if (user?.id != null && !recipientMatches(parsed, user.id)) {
        void Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => {});
      }
    });

    const subResp = Notifications.addNotificationResponseReceivedListener((response) => {
      const payload = payloadFromResponse(response);
      const key = responseKeyFromNotification(response);
      if (!payload || !key) return;
      void persistPendingNotification({ key, payload, at: Date.now() });
      void openNotificationPayload({ router, payload, responseKey: key });
    });

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        const payload = payloadFromResponse(response);
        const key = responseKeyFromNotification(response);
        if (!payload || !key) return;
        void persistPendingNotification({ key, payload, at: Date.now() });
        void flushPendingNotificationNavigation(router);
      })
      .catch(() => {
        /* web / unsupported native modules */
      });

    return () => {
      subRecv.remove();
      subResp.remove();
    };
  }, [router, user?.id]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (isLoading) return;
    if (!navState?.key) return;
    void flushPendingNotificationNavigation(router);
  }, [isLoading, token, user?.id, navState?.key, router]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (token) return;
    void clearLocalPushState().catch(() => {});
  }, [token]);

  return null;
}
