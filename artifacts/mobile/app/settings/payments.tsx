/**
 * Payments settings — Stripe Connect status + onboard/dashboard (WebBrowser).
 * Native apps do not expose FM Wallet / MonCash / FM Card.
 */
import { Feather } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createStripeConnectDashboardLink,
  createStripeConnectOnboardLink,
  fetchStripeConnectStatus,
  type StripeConnectStatus,
} from "@/lib/stripeConnectApi";

export default function SettingsPaymentsScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const { token, isLoading: authLoading } = useAuth();
  const [status, setStatus] = useState<StripeConnectStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setStatus(await fetchStripeConnectStatus({ token }));
    } catch {
      setStatus({ error: t("market_connectLoadFailed") });
    } finally {
      setLoading(false);
    }
  }, [token, t]);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load();
    }, [authLoading, token, router, load]),
  );

  const openUrl = async (url: string) => {
    await WebBrowser.openBrowserAsync(url, {
      enableDefaultShareMenuItem: false,
      showInRecents: true,
    });
    await load();
  };

  const onOnboard = async () => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const { url } = await createStripeConnectOnboardLink({ token });
      await openUrl(url);
    } catch (e: any) {
      Alert.alert(t("market_connectFailed"), e?.message || t("common_retry"));
    } finally {
      setBusy(false);
    }
  };

  const onDashboard = async () => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const { url } = await createStripeConnectDashboardLink({ token });
      await openUrl(url);
    } catch (e: any) {
      Alert.alert(t("market_connectFailed"), e?.message || t("common_retry"));
    } finally {
      setBusy(false);
    }
  };

  const connectStatus = String(status?.stripeAccountStatus || "none");
  const isActive = connectStatus === "active";

  return (
    <View style={styles.root}>
      <AppHeader title={t("market_paymentsTitle")} showBack showCart={false} />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={styles.card}>
          <Feather name="info" size={18} color="#fff" />
          <Text style={styles.cardTitle}>{t("market_mobilePayments")}</Text>
          <Text style={styles.cardBody}>{t("market_mobilePaymentsBody")}</Text>
        </View>

        <View style={styles.panel} testID="payments-stripe-connect">
          <Text style={styles.panelTitle}>{t("market_stripeConnect")}</Text>
          {loading ? (
            <ActivityIndicator color={colors.flexaGreen} />
          ) : (
            <>
              <Text style={styles.meta}>
                {t("market_connectStatus")}: {connectStatus}
                {status?.stripeAccountId ? ` · ${status.stripeAccountId.slice(0, 12)}…` : ""}
              </Text>
              {status?.error ? <Text style={styles.error}>{status.error}</Text> : null}
              <Pressable
                style={[styles.primary, busy && { opacity: 0.7 }]}
                onPress={() => void onOnboard()}
                disabled={busy}
                testID="payments-connect-onboard"
              >
                <Text style={styles.primaryText}>
                  {isActive ? t("market_reconnectStripe") : t("market_onboardStripe")}
                </Text>
              </Pressable>
              {isActive ? (
                <Pressable
                  style={[styles.secondary, busy && { opacity: 0.7 }]}
                  onPress={() => void onDashboard()}
                  disabled={busy}
                  testID="payments-connect-dashboard"
                >
                  <Text style={styles.secondaryText}>{t("market_openStripeDashboard")}</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>

        {[
          { title: t("market_subscriptionLink"), href: "/subscription", icon: "award" as const },
          { title: t("market_myBoostsLink"), href: "/my-boosts", icon: "zap" as const },
          { title: t("market_ordersLink"), href: "/orders", icon: "package" as const },
          { title: t("market_supportLink"), href: "/support", icon: "help-circle" as const },
        ].map((item) => (
          <Pressable
            key={item.href}
            style={styles.row}
            onPress={() => router.push(item.href as any)}
            testID={`payments-link-${item.href.replace(/\//g, "")}`}
          >
            <Feather name={item.icon} size={18} color={colors.flexaGreen} />
            <Text style={styles.title}>{item.title}</Text>
            <Feather name="chevron-right" size={18} color="#94A3B8" />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  card: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    gap: 8,
  },
  cardTitle: { color: "#fff", fontSize: 16, fontWeight: "800" },
  cardBody: { color: "rgba(255,255,255,0.92)", fontSize: 13, lineHeight: 18 },
  panel: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 14,
    gap: 10,
  },
  panelTitle: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  meta: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  error: { color: "#B91C1C", fontWeight: "600", fontSize: 13 },
  primary: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800" },
  secondary: {
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  secondaryText: { color: "#0F172A", fontWeight: "800" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: { flex: 1, fontWeight: "700", color: "#0F172A" },
});
