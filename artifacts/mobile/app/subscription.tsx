/** Seller subscriptions. Store prices come from RevenueCat, access comes from Flexa. */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CurrentSubscription, SubscriptionOption } from "@/components/seller/SubscriptionCards";
import { SubscriptionDisclosure } from "@/components/seller/SubscriptionDisclosure";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { NATIVE_CATALOG, type NativePaidPlanId } from "@/lib/sellerPlanIds";
import { sellerPlanView, type CatalogPlan, type StoreOffers } from "@/lib/sellerSubscriptionView";
import { fetchNativeEntitlement, waitForNativePurchaseSync, type NativeEntitlement } from "@/lib/subscriptionApi";
import {
  loadStoreProducts, manageSubscriptionUrl, purchaseNativePlan,
  purchasesAvailability, restoreNativePurchases,
} from "@/lib/revenueCat";

const GREEN = "#006943";
const EMPTY: StoreOffers = { products: {}, packages: {} };

export default function SubscriptionScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const { token, user, isLoading } = useAuth();
  useFocusEffect(useCallback(() => {
    if (!isLoading && (!token || !user?.id)) router.replace("/auth/login");
  }, [isLoading, router, token, user?.id]));

  return (
    <View style={styles.root}>
      <AppHeader light title={t("sub_sellerTitle")} showBrand={false} showBack showCart={false} />
      {!isLoading && token && user?.id ? (
        <SellerPlans key={user.id} userId={user.id} token={token} />
      ) : <ActivityIndicator color={GREEN} style={styles.center} />}
    </View>
  );
}

function SellerPlans({ userId, token }: { userId: number; token: string }) {
  const { t } = useLanguage();
  const storeName = Platform.OS === "ios" ? t("sub_appStore") : "Google Play";
  const insets = useSafeAreaInsets();
  const available = useMemo(() => purchasesAvailability().ok, []);
  const [account, setAccount] = useState<NativeEntitlement | null>(null);
  const [offers, setOffers] = useState<StoreOffers>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"buy" | "restore" | null>(null);
  const [pendingPlan, setPendingPlan] = useState<NativePaidPlanId | null>(null);
  const request = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    operation.current?.abort();
  }, []);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setLoading(true);
    try {
      const result = await fetchNativeEntitlement({ token, signal });
      if (signal.aborted) return;
      if (typeof result?.entitlement?.planId !== "string" || !result.entitlement.planId ||
          result.revenueCatAppUserId !== String(userId)) {
        throw new Error("Invalid seller account");
      }
      // Store outages must not hide an already verified plan.
      setAccount(result);
      setFailed(false);
      if (result.paidActive && !result.pendingSync) setPendingPlan(null);
      const next = result.sellerSubscriptionsEnabled && available ? await loadStoreProducts(userId).catch(() => EMPTY) : EMPTY;
      if (!signal.aborted) setOffers(next);
      return result;
    } catch {
      if (!signal.aborted) {
        setAccount(null);
        setOffers(EMPTY);
        setFailed(true);
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [available, token, userId]);

  useFocusEffect(useCallback(() => {
    const refresh = () => {
      if (!operation.current) void load();
    };
    refresh();
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    return () => {
      listener.remove();
      if (!operation.current) request.current?.abort();
    };
  }, [load]));

  const manage = async () => {
    try {
      await Linking.openURL(manageSubscriptionUrl());
    } catch {
      Alert.alert(t("common_error"), t("sub_storeError"));
    }
  };

  const view = account && sellerPlanView(account, Platform.OS);
  const pending = !!pendingPlan || !!account?.pendingSync;
  const enabled = account?.sellerSubscriptionsEnabled === true;
  const missingPrices = enabled && available && !!view && NATIVE_CATALOG.some(plan =>
    plan.id !== "free" && !offers.products[plan.id]?.priceString?.trim());
  const retry = failed || pending || missingPrices;
  const disabled = !!busy || loading || failed;
  const transact = async (plan?: NativePaidPlanId) => {
    if (!available || operation.current || busy || loading || failed || !account) return;
    if (plan && (failed || pending || view?.actionFor(plan, offers) !== "buy")) return;
    const controller = new AbortController();
    const { signal } = controller;
    operation.current = controller;
    setBusy(plan ? "buy" : "restore");
    try {
      if (plan) {
        // Recheck after backgrounding or changes on another device before starting billing.
        const latest = await fetchNativeEntitlement({ token, signal });
        if (signal.aborted) return;
        if (latest.revenueCatAppUserId !== String(userId) ||
            sellerPlanView(latest, Platform.OS).actionFor(plan, offers) !== "buy") {
          await load();
          return;
        }
        const result = await purchaseNativePlan(userId, plan, offers.packages);
        if (result === "cancelled" || signal.aborted) return;
        setPendingPlan(plan);
      } else {
        await restoreNativePurchases(userId);
      }
      if (signal.aborted) return;
      const sync = await waitForNativePurchaseSync({ token, plan, signal, attempts: plan ? 30 : 15 });
      if (signal.aborted) return;
      const updated = await load();
      if (signal.aborted) return;
      if (plan) {
        if (updated?.entitlement.planId !== plan || updated.pendingSync || !updated.paidActive) {
          Alert.alert(t("sellerPaywall_pendingTitle"), t("sellerPaywall_pendingTimeout"));
        }
      } else if (sync === "synced" && updated?.paidActive && !updated.pendingSync && updated.billingProvider === "revenuecat") {
        Alert.alert(t("sub_restoreDoneTitle"), t("sub_restoreDoneBody"));
      } else {
        Alert.alert(t("sub_restore"), t("sub_restoreUnconfirmed"));
      }
    } catch (error) {
      if (!signal.aborted) Alert.alert(
        t(plan ? "sub_purchaseFailedTitle" : "sub_restoreFailTitle"),
        error instanceof Error ? error.message : t("common_loadFailed"),
      );
    } finally {
      operation.current = null;
      if (!signal.aborted) setBusy(null);
    }
  };

  const choose = (plan: CatalogPlan) => {
    if (!view || disabled || pending || operation.current) return;
    const action = view.actionFor(plan.id, offers);
    if (action === "buy" && plan.id !== "free") {
      void transact(plan.id);
    } else if (action === "manage") {
      // The original store controls changes, downgrades and their effective dates.
      Alert.alert(t(plan.nameKey),
        [t("sub_changeInStore").replace("{{store}}", storeName),
          plan.id === "free" ? t("sub_cancelKeepsAccess") : ""].filter(Boolean).join("\n\n"),
        [{ text: t("common_cancel"), style: "cancel" }, { text: t("sub_manage"), onPress: () => void manage() }],
      );
    }
  };

  if (!account && loading) return <ActivityIndicator style={styles.center} color={GREEN} />;
  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 18 }]}
      refreshControl={<RefreshControl refreshing={loading && !busy} enabled={!busy}
        onRefresh={() => { if (!operation.current) void load(); }} tintColor={GREEN} />}
    >
      {account && view && (
        <CurrentSubscription account={account} view={view} offers={offers} disabled={!!busy} onManage={manage} />
      )}
      {account?.sellerSubscriptionsEnabled === false && (
        <View style={styles.notice}>
          <Text style={styles.message}>{t("sub_freeLaunch")}</Text>
        </View>
      )}
      {(busy || pending || (!loading && retry)) && (
        <View style={styles.notice}>
          {busy && <ActivityIndicator color={GREEN} />}
          <Text accessibilityRole={failed ? "alert" : undefined} accessibilityLiveRegion="polite" style={styles.message}>
            {failed ? t("sub_loadError") : pending ? t("sellerPaywall_pending")
              : busy ? t("loading") : t("sub_missingPrices")}
          </Text>
          {retry && !busy && (
            <Pressable testID="subscription-retry" accessibilityRole="button" style={styles.link}
              onPress={() => void load()} disabled={loading}>
              <Feather name="refresh-cw" size={16} color={GREEN} />
              <Text style={styles.linkText}>{t("common_retry")}</Text>
            </Pressable>
          )}
        </View>
      )}
      {enabled && account && view && (
        <>
          <Text accessibilityRole="header" style={styles.heading}>{t("sub_otherPlans")}</Text>
          <View style={styles.options}>
            {view.alternatives.map(plan => (
              <SubscriptionOption key={plan.id} plan={plan} products={offers.products}
                disabled={disabled || pending} action={loading && offers === EMPTY ? "compare" : view.actionFor(plan.id, offers)}
                onChoose={() => choose(plan)} />
            ))}
          </View>
        </>
      )}
      <Pressable testID="subscription-restore" accessibilityRole="button" disabled={disabled || !available}
        onPress={() => void transact()} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
        {busy === "restore" ? <ActivityIndicator color={GREEN} />
          : <Feather name="refresh-cw" size={19} color={available ? GREEN : "#596270"} />}
        <Text style={[styles.linkText, !available && styles.unavailable]}>{t("sub_restore")}</Text>
      </Pressable>
      {enabled && !available && <Text style={styles.message}>{t("sellerPaywall_unavailable")}</Text>}
      {enabled && <SubscriptionDisclosure storeName={storeName} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F6F9FC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 12, paddingTop: 9 },
  heading: { fontSize: 23, fontWeight: "900", letterSpacing: -0.6, color: "#10121A", marginTop: 21, marginBottom: 12 },
  options: { gap: 13, marginBottom: 9 },
  notice: { alignItems: "center", padding: 12, gap: 6, marginVertical: 8, backgroundColor: "#E9F4EF", borderRadius: 12 },
  message: { color: "#31443D", fontSize: 14, textAlign: "center" },
  link: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 48, gap: 9 },
  linkText: { fontSize: 16, fontWeight: "800", color: GREEN, flexShrink: 1 },
  unavailable: { color: "#596270" },
  pressed: { opacity: 0.7 },
});
