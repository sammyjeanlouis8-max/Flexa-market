import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  flushPendingNotificationNavigation,
  readPendingNotification,
} from "@/lib/notificationNavigationService";

export default function NotificationOpenScreen() {
  const router = useRouter();
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ error?: string }>();
  const errorCode = String(params.error || "unavailable");
  const [retrying, setRetrying] = useState(false);

  const message = tx(`notifNav_${errorCode}`, t("notifNav_unavailable"));

  const onRetry = useCallback(async () => {
    setRetrying(true);
    try {
      const pending = await readPendingNotification();
      if (!token) {
        router.replace("/auth/login");
        return;
      }
      if (pending) {
        await flushPendingNotificationNavigation(router);
        return;
      }
      router.replace("/notifications");
    } finally {
      setRetrying(false);
    }
  }, [router, token]);

  return (
    <View style={styles.screen}>
      <AppHeader title={t("notifNav_title")} />
      <View style={styles.body}>
        <Text style={styles.message}>{message}</Text>
        {retrying ? <ActivityIndicator color="#146C43" /> : null}
        {errorCode === "network" || errorCode === "unavailable" ? (
          <Pressable style={styles.primary} onPress={() => void onRetry()}>
            <Text style={styles.primaryText}>{t("notifNav_retry")}</Text>
          </Pressable>
        ) : null}
        {errorCode === "expired" || errorCode === "logged_out" || !token ? (
          <Pressable style={styles.primary} onPress={() => router.replace("/auth/login")}>
            <Text style={styles.primaryText}>{t("notifNav_signIn")}</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.secondary} onPress={() => router.replace("/notifications")}>
            <Text style={styles.secondaryText}>{t("notifNav_openInbox")}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8FAFC" },
  body: { flex: 1, padding: 24, justifyContent: "center", gap: 16 },
  message: { fontSize: 16, lineHeight: 24, color: "#0F172A", textAlign: "center" },
  primary: {
    backgroundColor: "#146C43",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  secondary: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
  },
  secondaryText: { color: "#0F172A", fontWeight: "700", fontSize: 16 },
});
