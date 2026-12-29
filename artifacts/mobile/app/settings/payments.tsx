/**
 * Payments settings — Stripe Connect status + onboard/dashboard (WebBrowser).
 * Native apps do not expose FM Wallet / MonCash / FM Card.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createStripeConnectDashboardLink,
  createStripeConnectOnboardLink,
  fetchStripeConnectStatus,
  type StripeConnectStatus,
} from "@/lib/stripeConnectApi";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
export default function SettingsPaymentsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const haiti = /^(ht|ha[iï]ti|ayiti)$/i.test(user?.country?.trim() ?? "");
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
      if (token && !haiti) void load();
    }, [authLoading, token, router, load, haiti]),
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

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

  const quickActions = [
    {
      key: "onboard",
      label: isActive ? t("market_reconnectStripe") : t("market_onboardStripe"),
      icon: "link" as const,
      filled: !isActive,
      onPress: () => void onOnboard(),
    },
    {
      key: "dashboard",
      label: t("market_openStripeDashboard"),
      icon: "bar-chart-2" as const,
      filled: false,
      onPress: () => void onDashboard(),
      disabled: !isActive || busy,
    },
    {
      key: "orders",
      label: t("market_ordersLink"),
      icon: "package" as const,
      filled: false,
      href: "/orders",
    },
    {
      key: "help",
      label: t("market_supportLink"),
      icon: "help-circle" as const,
      filled: false,
      href: "/support",
    },
  ];

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + 10 }]}
        >
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} hitSlop={4} style={styles.heroBack} onPress={goBack}>
            <Feather name="arrow-left" size={22} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.heroEyebrow}>{t("market_paymentsTitle")}</Text>
          {haiti ? <Pressable style={styles.statusPill} onPress={() => router.push("/sales")}><Text style={styles.statusText}>{t("product_salesTab")} →</Text></Pressable> : <>
          <Text style={styles.heroTitle}>{t("market_stripeConnect")}</Text>
          {loading ? (
            <ActivityIndicator color="#FFFFFF" style={{ marginTop: 12, alignSelf: "flex-start" }} />
          ) : (
            <View style={styles.statusPill}>
              <Feather name={isActive ? "check-circle" : "clock"} size={14} color={MINT} />
              <Text style={styles.statusText}>
                {t("market_connectStatus")}: {connectStatus}
              </Text>
            </View>
          )}
          {!loading && status?.stripeAccountId ? (
            <Text style={styles.accountMeta} numberOfLines={1}>
              {status.stripeAccountId.slice(0, 14)}…
            </Text>
          ) : null}
          {status?.error ? <Text style={styles.heroError}>{status.error}</Text> : null}
          </>}
        </LinearGradient>

        <View style={styles.body}>
          <View style={styles.infoCard}>
            <View style={styles.infoIcon}>
              <Feather name="smartphone" size={18} color={FOREST} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoTitle}>{t("market_mobilePayments")}</Text>
              <Text style={styles.infoBody}>{t("market_mobilePaymentsBody")}</Text>
            </View>
          </View>

          <Text style={styles.sectionLabel}>{t("uiQuick")}</Text>
          <View style={styles.quickGrid} testID="payments-stripe-connect">
            {quickActions.filter(item => !haiti || !["onboard","dashboard"].includes(item.key)).map((qa) => {
              const disabled = Boolean(qa.disabled);
              return (
                <Pressable
                  key={qa.key}
                  style={[
                    styles.quickTile,
                    qa.filled && styles.quickTileFilled,
                    disabled && styles.quickTileDisabled,
                  ]}
                  onPress={() => {
                    if (disabled) return;
                    if (qa.href) router.push(qa.href as any);
                    else qa.onPress?.();
                  }}
                  disabled={disabled && !qa.href}
                  testID={`payments-quick-${qa.key}`}
                >
                  <Feather
                    name={qa.icon}
                    size={20}
                    color={qa.filled ? "#fff" : disabled ? "#94A3B8" : FOREST}
                  />
                  <Text
                    style={[
                      styles.quickLabel,
                      qa.filled && styles.quickLabelFilled,
                      disabled && styles.quickLabelDisabled,
                    ]}
                  >
                    {qa.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.trustRow}>
            <View style={styles.trustBadge}>
              <Feather name="shield" size={14} color={FOREST} />
              <Text style={styles.trustText}>{t("market_checkoutSecureNote").split(".")[0]}.</Text>
            </View>
            <View style={styles.trustBadge}>
              <Feather name="lock" size={14} color={FOREST} />
              <Text style={styles.trustText}>{haiti ? "Flexa Market" : "Stripe Connect"}</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  heroBack: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
    marginBottom: 8,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  accountMeta: { color: "rgba(255,255,255,0.7)", fontSize: 12, marginTop: 6, fontWeight: "600" },
  heroError: { color: "#FECACA", fontWeight: "600", fontSize: 13, marginTop: 8 },
  body: { paddingHorizontal: 16, paddingTop: 14 },
  infoCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 16,
  },
  infoIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
  },
  infoTitle: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  infoBody: { fontSize: 13, color: "#64748B", lineHeight: 18, marginTop: 4 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 8,
    marginLeft: 4,
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 14,
  },
  quickTile: {
    flexDirection: "row",
    width: "47%",
    flexGrow: 1,
    minHeight: 60,
    borderRadius: 12,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  quickTileFilled: {
    backgroundColor: FOREST_DARK,
    borderColor: FOREST_DARK,
  },
  quickTileDisabled: {
    backgroundColor: "#F1F5F9",
    borderColor: "#E2E8F0",
    opacity: 0.85,
  },
  quickLabel: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "700",
    color: FOREST_DARK,
    textAlign: "center",
  },
  quickLabelFilled: { color: "#FFFFFF" },
  quickLabelDisabled: { color: "#94A3B8" },
  trustRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  trustBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  trustText: { fontSize: 11, fontWeight: "700", color: "#065F46", flexShrink: 1 },
});