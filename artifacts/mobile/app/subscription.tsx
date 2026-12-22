/**
 * Native seller subscriptions — App Store / Play Billing via RevenueCat.
 * Never opens Stripe or web checkout for these plans.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SubscriptionDisclosure } from "@/components/seller/SubscriptionDisclosure";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { NATIVE_CATALOG, type NativePaidPlanId } from "@/lib/sellerPlanIds";
import {
  fetchNativeEntitlement,
  waitForNativePurchaseSync,
  type NativeEntitlement,
} from "@/lib/subscriptionApi";
import {
  identifyRevenueCatUser,
  loadStoreProducts,
  manageSubscriptionUrl,
  purchaseNativePlan,
  purchasesAvailability,
  restoreNativePurchases,
  type StoreProductInfo,
} from "@/lib/revenueCat";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

export default function SubscriptionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const [ent, setEnt] = useState<NativeEntitlement | null>(null);
  const [products, setProducts] = useState<Partial<Record<NativePaidPlanId, StoreProductInfo>>>({});
  const [packages, setPackages] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const transactionInProgress = useRef(false);
  const [confirmingFor, setConfirmingFor] = useState<number | null>(null);
  const awaitingConfirmation = confirmingFor != null && confirmingFor === user?.id;
  const loadId = useRef(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const avail = useMemo(() => purchasesAvailability(), []);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || !user?.id) return;
      const request = ++loadId.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        await identifyRevenueCatUser(user.id);
        const e = await fetchNativeEntitlement({ token });
        if (request !== loadId.current) return;
        setEnt(e);
        if (e.paidActive) setConfirmingFor(null);
        if (avail.ok) {
          try {
            const store = await loadStoreProducts(user.id);
            if (request !== loadId.current) return;
            setProducts(store.products);
            setPackages(store.packages);
          } catch {
            if (request !== loadId.current) return;
            setProducts({});
            setPackages({});
          }
        }
        setError(null);
      } catch {
        if (request !== loadId.current) return;
        setEnt(null);
        setProducts({});
        setPackages({});
        setError(t("sub_loadError"));
      } finally {
        if (request === loadId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, user?.id, avail.ok, t],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
      return () => { loadId.current++; };
    }, [authLoading, token, router, load]),
  );

  const onBuy = async (planId: NativePaidPlanId) => {
    if (!token || !user?.id || transactionInProgress.current || awaitingConfirmation || ent?.pendingSync || refreshing) return;
    if (!ent?.canPurchaseNative) {
      Alert.alert(
        t("sellerPaywall_alreadySubscribedTitle") || "Already subscribed",
        t("sellerPaywall_alreadySubscribed").replace("{{provider}}", ent?.billingProvider || t("sub_active")) ||
          "You already have an active subscription. Manage it instead of buying again.",
      );
      return;
    }
    if (!products[planId]) {
      Alert.alert(
        t("sellerPaywall_unavailableTitle") || "Unavailable",
        t("sellerPaywall_unavailable") || "This plan is unavailable in the store right now.",
      );
      return;
    }
    if (!avail.ok) {
      Alert.alert(t("sub_purchaseBlockedTitle") || "Purchase unavailable", avail.message);
      return;
    }
    transactionInProgress.current = true;
    setBusy(true);
    try {
      const result = await purchaseNativePlan(user.id, planId, packages);
      if (result === "cancelled") {
        setBusy(false);
        return;
      }
      setConfirmingFor(user.id);
      setPending(true);
      const sync = await waitForNativePurchaseSync({ token, plan: planId });
      if (sync === "timeout") {
        Alert.alert(
          t("sellerPaywall_pendingTitle") || "Confirming",
          t("sellerPaywall_pendingTimeout") ||
            "The store confirmed your purchase. Activation is pending. Check your plan before trying again.",
        );
      }
      await load("refresh");
    } catch (e) {
      Alert.alert(
        t("sub_purchaseFailedTitle") || "Purchase failed",
        e instanceof Error ? e.message : String(e),
      );
    } finally {
      transactionInProgress.current = false;
      setBusy(false);
      setPending(false);
    }
  };

  const onRestore = async () => {
    if (transactionInProgress.current) return;
    if (!token || !user?.id || !avail.ok) {
      Alert.alert(t("sub_purchaseBlockedTitle") || "Unavailable", avail.ok ? "" : avail.message);
      return;
    }
    transactionInProgress.current = true;
    setBusy(true);
    try {
      await restoreNativePurchases(user.id);
      setPending(true);
      const sync = await waitForNativePurchaseSync({ token, attempts: 15 });
      await load("refresh");
      if (sync === "synced") Alert.alert(t("sub_restoreDoneTitle"), t("sub_restoreDoneBody"));
      else Alert.alert(t("sub_restore"), t("boost_storePending"));
    } catch (e) {
      Alert.alert(t("sub_restoreFailTitle") || "Restore failed", e instanceof Error ? e.message : String(e));
    } finally {
      transactionInProgress.current = false;
      setBusy(false);
      setPending(false);
    }
  };

  const currentId = ent?.entitlement.planId;
  const blocked = busy || pending || awaitingConfirmation || ent?.pendingSync === true || refreshing;
  const missingPrices = NATIVE_CATALOG.some(p => p.id !== "free" && !products[p.id]);
  const limit = ent?.entitlement.marketListingLimit;
  const activeCount = ent?.activeMarketListings ?? 0;

  return (
    <View style={styles.root}>
      <AppHeader title={t("boost_plans")} showBrand={false} showBack showCart={false} />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={FOREST} />
          }
        >
          {ent ? <View style={styles.hero}>
            <Text style={styles.heroEyebrow}>{t("sub_subtitle") || "Seller plans"}</Text>
            <Text style={styles.heroPlan}>{ent?.entitlement.displayName || "Free"}</Text>
            <Text style={styles.heroMeta}>
              {t("sub_marketUsage") || "Market listings"}: {activeCount}
              {limit == null ? ` / ${t("sub_unlimited") || "unlimited"}` : ` / ${limit}`}
            </Text>
            <Text style={styles.heroMeta}>
              {t("sub_modules") || "Professional modules"}:{" "}
              {ent?.entitlement.professionalModules
                ? t("sub_modulesYes") || "Included"
                : t("sub_modulesNo") || "Not included"}
            </Text>
            {ent?.expiresAt ? (
              <Text style={styles.heroMeta}>
                {ent.cancelAtPeriodEnd
                  ? t("sub_accessUntil") || "Access until"
                  : t("sub_renews") || "Renews / expires"}
                : {new Date(ent.expiresAt).toLocaleDateString()}
              </Text>
            ) : null}
            {pending || awaitingConfirmation || ent?.pendingSync ? (
              <Text style={styles.pendingBanner}>
                {t("sellerPaywall_pending") || "Purchase received. Confirming with Flexa…"}
              </Text>
            ) : null}
          </View> : null}

          <View style={styles.body}>
            {error ? (
              <View style={styles.errorBanner}>
                <Feather name="alert-circle" size={16} color="#B91C1C" />
                <Text style={styles.error}>{error}</Text>
              </View>
            ) : null}

            {(error || (avail.ok && missingPrices) || awaitingConfirmation || ent?.pendingSync) ? (
              <Pressable testID="subscription-retry" accessibilityRole="button" disabled={busy || refreshing}
                style={styles.secondary} onPress={() => void load("refresh")}>
                <Feather name="refresh-cw" size={15} color={FOREST} />
                <Text style={[styles.secondaryText, { flexShrink: 1 }]}>
                  {!error && missingPrices ? t("boost_somePricesMissing") + " " : ""}{t("videoDraft_retry")}
                </Text>
              </Pressable>
            ) : null}
            {!avail.ok ? (
              <View style={styles.notice}>
                <Feather name="info" size={16} color="#B45309" />
                <Text style={styles.noticeText}>{t("sellerPaywall_unavailable")}</Text>
              </View>
            ) : (
              <View style={[styles.notice, { backgroundColor: MINT, borderColor: "#A7F3D0" }]}>
                <Feather name="shield" size={16} color={FOREST_DARK} />
                <Text style={[styles.noticeText, { color: FOREST_DARK }]}>
                  {t("sub_iapOnly") ||
                    "Paid seller plans use App Store or Google Play. Cancel anytime — access continues until the paid period ends."}
                </Text>
              </View>
            )}

            <SubscriptionDisclosure />
            {NATIVE_CATALOG.map((plan) => {
              const active = currentId === plan.id;
              const paidId = plan.id === "free" ? null : (plan.id as NativePaidPlanId);
              const store = paidId ? products[paidId] : null;
              const priceLabel =
                plan.targetUsd <= 0
                  ? t("sub_free") || "Free"
                  : store?.priceString
                    ? `${store.priceString}/${t("sub_mo") || "mo"}`
                    : t("sellerPaywall_unavailableTitle");
              return (
                <View
                  key={plan.id}
                  style={[styles.card, active && styles.cardActive]}
                  testID={`seller-plan-card-${plan.id}`}
                >
                  <View style={styles.cardHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.planName}>{t(plan.nameKey) || plan.id}</Text>
                      <Text style={styles.planMeta}>
                        {(t("sub_upToListings") || "Up to {{n}} Market listings").replace(
                          "{{n}}",
                          String(plan.marketLimit),
                        )}
                        {plan.modules ? ` · ${t("boost_modulesIncluded")}` : ""}
                      </Text>
                    </View>
                    <Text style={styles.planPrice}>{priceLabel}</Text>
                  </View>
                  {active ? (
                    <View style={[styles.cta, styles.ctaActive]}>
                      <Text style={styles.ctaText}>{t("sub_currentPlan") || "Current plan"}</Text>
                    </View>
                  ) : plan.targetUsd <= 0 ? (
                    <View style={[styles.cta, { backgroundColor: FOREST }]}>
                      <Text style={styles.ctaText}>{t("sub_included") || "Included"}</Text>
                    </View>
                  ) : (
                    <Pressable
                      testID={`subscription-buy-${plan.id}`}
                      style={[styles.cta, (!store || !ent?.canPurchaseNative || blocked) && styles.ctaDisabled]}
                      disabled={!store || !ent?.canPurchaseNative || blocked}
                      onPress={() => paidId && void onBuy(paidId)}
                    >
                      {busy ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={styles.ctaText}>
                          {awaitingConfirmation || ent?.pendingSync
                            ? t("sellerPaywall_pendingTitle")
                            : !store || !ent
                            ? t("sellerPaywall_unavailableTitle")
                            : !ent?.canPurchaseNative
                              ? t("sub_alreadyPaid") || "Already subscribed"
                              : (t("sub_getPlan") || "Get {{plan}}").replace(
                                  "{{plan}}",
                                  t(plan.nameKey) || plan.id,
                                )}
                        </Text>
                      )}
                    </Pressable>
                  )}
                </View>
              );
            })}

            <View style={styles.actions}>
              <Pressable
                testID="subscription-restore"
                style={styles.secondary}
                onPress={() => void onRestore()}
                disabled={busy || !avail.ok}
              >
                <Feather name="refresh-cw" size={14} color={FOREST} />
                <Text style={styles.secondaryText}>{t("sub_restore") || "Restore Purchases"}</Text>
              </Pressable>
              <Pressable
                testID="subscription-manage"
                style={styles.secondary}
                onPress={() => void Linking.openURL(manageSubscriptionUrl())}
              >
                <Feather name={Platform.OS === "ios" ? "smartphone" : "smartphone"} size={14} color={FOREST} />
                <Text style={styles.secondaryText}>{t("sub_manage") || "Manage Subscription"}</Text>
              </Pressable>
            </View>
            <Text style={styles.footnote}>
              {t("sub_cancelKeepsAccess") ||
                "If you cancel, you keep access until the end of the paid period once the store confirms."}
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hero: {
    backgroundColor: FOREST,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 18,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  heroPlan: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 6 },
  heroMeta: { marginTop: 6, color: "rgba(255,255,255,0.92)", fontSize: 12, lineHeight: 17 },
  pendingBanner: {
    marginTop: 10,
    backgroundColor: "rgba(255,255,255,0.18)",
    color: "#fff",
    fontWeight: "700",
    fontSize: 12,
    padding: 8,
    borderRadius: 8,
    overflow: "hidden",
  },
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
    gap: 10,
    backgroundColor: "#FFFBEB",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FCD34D",
    alignItems: "flex-start",
  },
  noticeText: { color: "#92400E", fontSize: 12, lineHeight: 17, flex: 1 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
  },
  cardActive: { borderColor: FOREST, borderWidth: 2 },
  cardHead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  planName: { fontSize: 16, fontWeight: "900", color: "#0F172A" },
  planMeta: { marginTop: 2, fontSize: 12, color: "#64748B", fontWeight: "600" },
  planPrice: { maxWidth: "48%", textAlign: "right", fontSize: 15, fontWeight: "900", color: FOREST },
  cta: {
    marginTop: 12,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: FOREST,
    minHeight: 44,
  },
  ctaActive: { backgroundColor: "#94A3B8" },
  ctaDisabled: { backgroundColor: "#94A3B8", opacity: 0.85 },
  ctaText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    backgroundColor: MINT,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  secondaryText: { color: FOREST_DARK, fontWeight: "800", fontSize: 12 },
  footnote: { marginTop: 12, fontSize: 11, lineHeight: 16, color: "#64748B" },
});
