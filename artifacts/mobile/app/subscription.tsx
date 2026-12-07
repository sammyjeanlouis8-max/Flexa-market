/**
 * Native Subscription plans — GET /api/subscription/plans + /my.
 * Purchase via web checkout / wallet-pay is blocked on Android (honest message).
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney } from "@/lib/orderUi";
import {
  fetchMySubscription,
  fetchSubscriptionPlans,
  type MySubscription,
  type SubscriptionPlan,
} from "@/lib/subscriptionApi";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

const FEATURE_LABELS: Record<string, string> = {
  "subscription.feature.maxListings": "Listing limit",
  "subscription.feature.unlimitedListings": "Unlimited listings",
  "subscription.feature.sellerProfile": "Seller profile",
  "subscription.feature.messaging": "Messaging",
  "subscription.feature.basicStats": "Basic stats",
  "subscription.feature.videoListings": "Video listings",
  "subscription.feature.superiorVisibility": "Superior visibility",
  "subscription.feature.categoryPriority": "Category priority",
  "subscription.feature.vipBadge": "VIP badge",
  "subscription.feature.prioritySupport": "Priority support",
};

type PlanChrome = {
  icon: keyof typeof Feather.glyphMap;
  badge: string;
  border: string;
  accent: string;
  chipBg: string;
  chipFg: string;
};

const PLAN_CHROME: Record<string, PlanChrome> = {
  basic: {
    icon: "zap",
    badge: "Starter",
    border: "#E2E8F0",
    accent: "#475569",
    chipBg: "#F1F5F9",
    chipFg: "#475569",
  },
  standard: {
    icon: "star",
    badge: "Growth",
    border: "#BFDBFE",
    accent: "#1D4ED8",
    chipBg: "#EFF6FF",
    chipFg: "#1D4ED8",
  },
  premium: {
    icon: "trending-up",
    badge: "Pro seller",
    border: "#A7F3D0",
    accent: FOREST,
    chipBg: MINT,
    chipFg: FOREST_DARK,
  },
  vip: {
    icon: "award",
    badge: "VIP",
    border: "#FCD34D",
    accent: "#B45309",
    chipBg: "#FFFBEB",
    chipFg: "#B45309",
  },
};

function planChrome(planId: string): PlanChrome {
  return PLAN_CHROME[planId] ?? PLAN_CHROME.basic;
}

export default function SubscriptionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, isLoading: authLoading } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [mine, setMine] = useState<MySubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        const [p, m] = await Promise.all([
          fetchSubscriptionPlans(),
          token ? fetchMySubscription({ token }) : Promise.resolve(null),
        ]);
        setPlans(p);
        setMine(m);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load plans");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const onPurchaseAttempt = (plan: SubscriptionPlan) => {
    if (plan.id === "basic" || plan.priceUsd <= 0) {
      Alert.alert("Basic plan", "The Basic plan is free and already available.");
      return;
    }
    Alert.alert(
      t("sub_purchaseBlockedTitle") || "Purchase unavailable",
      t("sub_purchaseBlockedBody") ||
        "Subscriptions cannot be purchased in the store app (digital goods policy). Plans are shown for transparency only.",
    );
  };

  const sortedPlans = useMemo(
    () => [...plans].sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0)),
    [plans],
  );

  return (
    <View style={styles.root}>
      <AppHeader title={t("subscriptionTitle") || "Subscription"} showBrand={false} showBack showCart={false} />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
        >
          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroGrad}
          >
            <Text style={styles.heroEyebrow}>{t("subscriptionTitle") || "Subscription"}</Text>
            {mine ? (
              <>
                <Text style={styles.heroPlanName}>{mine.planName}</Text>
                <View style={styles.heroBadgeRow}>
                  <View style={styles.heroTierPill}>
                    <Feather name="layers" size={12} color="#fff" />
                    <Text style={styles.heroTierText}>Tier {mine.tier}</Text>
                  </View>
                  {mine.featuredBadge ? (
                    <View style={[styles.heroTierPill, { backgroundColor: "rgba(249,115,22,0.35)" }]}>
                      <Feather name="award" size={12} color="#fff" />
                      <Text style={styles.heroTierText}>Featured badge</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.heroMeta}>
                  Status: {mine.status}
                  {mine.expiresAt ? ` · expires ${new Date(mine.expiresAt).toLocaleDateString()}` : ""}
                  {mine.isExpired ? " · expired" : ""}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.heroPlanName}>Seller plans</Text>
                <Text style={styles.heroMeta}>
                  Compare tiers, features, and limits. Your store app shows plans for transparency.
                </Text>
              </>
            )}
          </LinearGradient>

          <View style={styles.body}>
            {error ? (
              <View style={styles.errorBanner}>
                <Feather name="alert-circle" size={16} color="#B91C1C" />
                <Text style={styles.error}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.notice}>
              <View style={[styles.iconTile, { backgroundColor: "#FEF3C7" }]}>
                <Feather name="info" size={16} color="#B45309" />
              </View>
              <Text style={styles.noticeText}>
                {t("sub_policyShort") ||
                  "Plans are shown for transparency. Paid subscriptions cannot be purchased in this store app."}
              </Text>
            </View>

            {sortedPlans.map((plan) => {
              const active = mine?.plan === plan.id && !mine.isExpired;
              const chrome = planChrome(plan.id);
              return (
                <View
                  key={plan.id}
                  style={[
                    styles.card,
                    { borderColor: active ? FOREST : chrome.border },
                    active && styles.cardActive,
                  ]}
                >
                  <View style={[styles.cardAccent, { backgroundColor: chrome.accent }]} />
                  <View style={styles.cardHead}>
                    <View style={[styles.iconTile, { backgroundColor: chrome.chipBg }]}>
                      <Feather name={chrome.icon} size={20} color={chrome.chipFg} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.titleRow}>
                        <Text style={styles.planName}>{plan.name}</Text>
                        <View style={[styles.planBadge, { backgroundColor: chrome.chipBg }]}>
                          <Text style={[styles.planBadgeText, { color: chrome.chipFg }]}>{chrome.badge}</Text>
                        </View>
                      </View>
                      <Text style={styles.planTierLine}>Tier {plan.tier}</Text>
                    </View>
                    <Text style={[styles.planPrice, { color: chrome.accent }]}>
                      {plan.priceUsd > 0 ? `${formatMoney(plan.priceUsd)}/mo` : "Free"}
                    </Text>
                  </View>

                  {(plan.features || []).map((f, i) => (
                    <View key={`${plan.id}-${i}`} style={styles.featureRow}>
                      <Feather name="check" size={14} color={FOREST} />
                      <Text style={styles.feature}>
                        {FEATURE_LABELS[f.key] || f.key}
                        {f.count != null ? ` (${f.count})` : ""}
                      </Text>
                    </View>
                  ))}

                  {active ? (
                    <View style={[styles.cta, styles.ctaActive]} testID="auto-subscription-f5abcaa1">
                      <Feather name="check-circle" size={16} color="#fff" />
                      <Text style={styles.ctaText}>{t("sub_currentPlan") || "Current plan"}</Text>
                    </View>
                  ) : plan.priceUsd > 0 ? (
                    <Pressable
                      testID={`subscription-why-blocked-${plan.id}`}
                      style={[styles.cta, styles.ctaDisabled]}
                      onPress={() => onPurchaseAttempt(plan)}
                    >
                      <Feather name="lock" size={14} color="#fff" />
                      <Text style={styles.ctaText}>Unavailable in app</Text>
                    </Pressable>
                  ) : (
                    <View style={[styles.cta, { backgroundColor: FOREST }]} testID="auto-subscription-f5abcaa1">
                      <Text style={styles.ctaText}>Included</Text>
                    </View>
                  )}
                  {plan.priceUsd > 0 && !active ? (
                    <Text style={styles.whyLinkText}>
                      {t("sub_policyShort") ||
                        "Paid subscriptions cannot be purchased in this store app."}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  heroGrad: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 22,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroPlanName: { fontSize: 24, fontWeight: "900", color: "#FFFFFF", marginTop: 8 },
  heroBadgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  heroTierPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  heroTierText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  heroMeta: { marginTop: 10, color: "rgba(255,255,255,0.9)", fontSize: 12, lineHeight: 17 },
  body: { paddingHorizontal: 16, paddingTop: 14 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
    padding: 12,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
  },
  error: { color: "#B91C1C", flex: 1, fontSize: 13 },
  notice: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: "#FFFBEB",
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#FCD34D",
    alignItems: "flex-start",
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  noticeText: { color: "#92400E", fontSize: 13, lineHeight: 18, flex: 1 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
    overflow: "hidden",
  },
  cardActive: { borderWidth: 2, borderColor: FOREST },
  cardAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  cardHead: { flexDirection: "row", gap: 12, alignItems: "flex-start", marginBottom: 10 },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  planName: { fontSize: 18, fontWeight: "900", color: "#0F172A" },
  planBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  planBadgeText: { fontSize: 10, fontWeight: "800" },
  planTierLine: { fontSize: 12, color: "#64748B", fontWeight: "600", marginTop: 2 },
  planPrice: { fontSize: 15, fontWeight: "900" },
  featureRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 6 },
  feature: { flex: 1, fontSize: 13, color: "#334155", lineHeight: 18 },
  cta: {
    marginTop: 14,
    borderRadius: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: FOREST,
  },
  ctaActive: { backgroundColor: "#94A3B8" },
  ctaDisabled: { backgroundColor: "#94A3B8", opacity: 0.9 },
  ctaText: { color: "#fff", fontWeight: "800" },
  whyLinkText: {
    color: FOREST,
    fontWeight: "700",
    fontSize: 12,
    marginTop: 10,
    textAlign: "center",
    lineHeight: 17,
  },
});