import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type Tile = {
  key: string;
  labelKey: string;
  fallback: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  href: string;
  primary?: boolean;
};

export default function AutopartsCenterScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [store, setStore] = useState<AutopartsStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let live = true;
    setStore(null);
    setError(null);
    setLoading(Boolean(token));
    if (token) {
      fetchMyAutopartsStores({ token })
        .then((rows) => { if (live) setStore(rows.find((s) => s.status === "approved") || rows[0] || null); })
        .catch((e) => { if (live) setError(e?.message || "Error"); })
        .finally(() => { if (live) setLoading(false); });
    }
    return () => { live = false; };
  }, [token]));

  const approved = store?.status === "approved";
  const sid = store?.id;

  const tiles: Tile[] = [
    {
      key: "add",
      labelKey: "autoparts_addProduct",
      fallback: "Add Product",
      icon: "plus-circle",
      href: sid ? `/autoparts/add-product?storeId=${sid}` : "/autoparts/add-product",
      primary: true,
    },
    {
      key: "products",
      labelKey: "autoparts_manageProducts",
      fallback: "Manage Products",
      icon: "grid",
      href: sid ? `/autoparts/inventory?storeId=${sid}` : "/autoparts/inventory",
    },
    {
      key: "inventory",
      labelKey: "autoparts_inventory",
      fallback: "Inventory",
      icon: "layers",
      href: sid ? `/autoparts/inventory?storeId=${sid}` : "/autoparts/inventory",
    },
    {
      key: "orders",
      labelKey: "autoparts_orders",
      fallback: "Orders",
      icon: "package",
      href: "/autoparts/orders?scope=store",
    },
    {
      key: "revenue",
      labelKey: "autoparts_revenue",
      fallback: "Revenue",
      icon: "bar-chart-2",
      href: sid ? `/autoparts/center-revenue?storeId=${sid}` : "/autoparts/center-revenue",
    },
    {
      key: "reviews",
      labelKey: "autoparts_reviews",
      fallback: "Reviews",
      icon: "star",
      href: sid ? `/autoparts/center-reviews?storeId=${sid}` : "/autoparts/center-reviews",
    },
    {
      key: "messages",
      labelKey: "autoparts_customerMessages",
      fallback: "Customer Messages",
      icon: "message-circle",
      href: "/inbox",
    },
    {
      key: "requests",
      labelKey: "autoparts_partsRequests",
      fallback: "Parts Requests",
      icon: "clipboard",
      href: "/autoparts/seller-requests",
    },
    {
      key: "profile",
      labelKey: "autoparts_storeProfile",
      fallback: "Store Profile",
      icon: "home",
      href: sid ? `/autoparts/${sid}` : "/autoparts/register",
    },
    {
      key: "hours",
      labelKey: "autoparts_businessHours",
      fallback: "Business Hours",
      icon: "clock",
      href: "/autoparts/register",
    },
    {
      key: "subscription",
      labelKey: "autoparts_subscriptionStatus",
      fallback: "Trial & subscription status",
      icon: "credit-card",
      href: "/autoparts/status",
    },
    {
      key: "settings",
      labelKey: "autoparts_settings",
      fallback: "Settings",
      icon: "settings",
      href: "/settings",
    },
  ];

  return (
    <AutopartsShell
      title={t("tabAccount") || "My Account"}
    >
      <View style={[styles.grid, { marginBottom: 18 }]}>
        {([
          { key: "profile", labelKey: "tabProfile", fallback: "Profile", icon: "user", href: "/settings" },
          { key: "garage", labelKey: "autoparts_myGarage", fallback: "My Garage", icon: "truck", href: "/autoparts/garage" },
          { key: "favorites", labelKey: "autoparts_tabFavorites", fallback: "Favorites", icon: "heart", href: "/autoparts/favorites" },
          { key: "orders", labelKey: "autoparts_tabOrders", fallback: "Orders", icon: "package", href: "/autoparts/orders" },
          { key: "requests", labelKey: "autoparts_tabRequest", fallback: "Part request", icon: "clipboard", href: "/autoparts/request" },
        ] as Tile[]).map((tile) => (
          <Pressable key={tile.key} testID={`autoparts-account-${tile.key}`} style={styles.tile}
            onPress={() => router.navigate((token ? tile.href : "/auth/login") as any)}>
            <Feather name={tile.icon} size={18} color={T.green} />
            <Text style={styles.tileText}>{t(tile.labelKey) || tile.fallback}</Text>
          </Pressable>
        ))}
      </View>
      {!token ? (
        <Pressable style={styles.btn} onPress={() => router.push("/auth/login" as any)}>
          <Text style={styles.btnText}>{t("loginBtn") || "Sign in"}</Text>
        </Pressable>
      ) : loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : !store ? (
        <Pressable
          testID="autoparts-center-register"
          accessibilityRole="button"
          style={styles.btn}
          onPress={() => router.push("/autoparts/register" as any)}
        >
          <Text style={styles.btnText}>{t("autoparts_register") || "Register store"}</Text>
        </Pressable>
      ) : !approved ? (
        <View style={styles.pending}>
          <Text style={styles.title}>{store.name}</Text>
          <Text style={styles.meta}>
            {store.status} · {store.city}
          </Text>
          <Text style={styles.body}>
            {t("autoparts_centerPendingBody") ||
              "Seller Center unlocks after your store is approved."}
          </Text>
          <Pressable style={styles.btn} onPress={() => router.push("/autoparts/status" as any)}>
            <Text style={styles.btnText}>
              {t("autoparts_registrationStatus") || "Registration status"}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View>
          <Text style={styles.title}>{store.name}</Text>
          <Text style={styles.meta}>
            {t("autoparts_statusApprovedTitle") || "Approved"} · {store.city}
            {store.subscriptionPlan ? ` · ${store.subscriptionPlan}` : ""}
          </Text>
          <Text style={styles.trialNote}>
            {t("autoparts_subscriptionTrialNote")
              ?.replace("{days}", "30")
              ?.replace("{grace}", "7") ||
              "Free trial starts when you publish your first product · 7-day payment grace."}
          </Text>
          <Text style={styles.billingNote} testID="autoparts-billing-deferred">
            {t("autoparts_subscriptionBillingDeferred") ||
              "In-app subscription billing ships with the next native store build (StoreKit / Play Billing). Status here is trial metadata only — no fake checkout."}
          </Text>

          <View style={styles.grid}>
            {tiles.map((tile) => (
              <Pressable
                key={tile.key}
                testID={`autoparts-center-${tile.key}`}
                style={[styles.tile, tile.primary && styles.tilePrimary]}
                onPress={() => router.push(tile.href as any)}
              >
                <Feather
                  name={tile.icon}
                  size={18}
                  color={tile.primary ? T.white : T.green}
                />
                <Text style={[styles.tileText, tile.primary && styles.tileTextPrimary]}>
                  {t(tile.labelKey) || tile.fallback}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.scanNote}>
            {t("autoparts_scanToolsNote") ||
              "Barcode, QR, AI-assisted identification, and photo search remain available in Add Product."}
          </Text>
        </View>
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: "900", color: T.ink },
  meta: { color: T.muted, marginTop: 4, marginBottom: 8 },
  body: { color: T.muted, fontSize: 13, lineHeight: 18, marginBottom: 12 },
  trialNote: {
    backgroundColor: T.blushSoft,
    color: T.green,
    fontSize: 12,
    fontWeight: "600",
    padding: 10,
    borderRadius: 12,
    marginBottom: 8,
    lineHeight: 17,
  },
  billingNote: {
    color: T.muted,
    fontSize: 11,
    lineHeight: 16,
    marginBottom: 12,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    width: "47%",
    minHeight: 84,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    gap: 8,
    justifyContent: "center",
  },
  tilePrimary: {
    width: "100%",
    backgroundColor: T.greenSoft,
    borderColor: T.greenSoft,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 56,
  },
  tileText: { fontWeight: "800", color: T.ink, fontSize: 13 },
  tileTextPrimary: { color: T.white, fontSize: 15 },
  scanNote: { marginTop: 14, color: T.muted, fontSize: 11, lineHeight: 16 },
  pending: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    padding: 16,
  },
  btn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C" },
});
