import { Image } from "expo-image";
import {
  catalogText,
  filters,
  listingState,
  matchesListing,
  sellerListings,
} from "../../../../../lib/wholesale/catalog";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useScreenText } from "@/hooks/useScreenText";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import {
  fetchSellerStats,
  fetchWholesaleProducts,
  patchWholesaleProduct,
  formatMoney,
  type WholesaleProduct,
  type WholesaleSellerStats,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function SellerHomeScreen() {
  const { token, user } = useAuth();
  const { t, lang } = useLanguage();
  const tr = useScreenText();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const router = useRouter();
  const [stats, setStats] = useState<WholesaleSellerStats | null>(null);
  const [mine, setMine] = useState<WholesaleProduct[]>([]);
  const copy = catalogText(lang);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const visible = mine.filter((p) => matchesListing(p, query, filter));
  async function change(id: number, status: "active" | "archived" | "hidden") {
    if (busy || !token) return;
    setBusy(true);
    setFailed(false);
    try {
      const updated = await patchWholesaleProduct(id, { status }, { token });
      setMine((rows) =>
        status === "archived"
          ? rows.filter((row) => row.id !== id)
          : rows.map((row) => (row.id === id ? updated : row)),
      );
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const [retry, setRetry] = useState(0);
  const [mineLoading, setMineLoading] = useState(false);
  const showAdmin = canAccessWholesaleAdmin(user);

  useFocusEffect(
    useCallback(() => {
      setMine([]);
      setStats(null);
      if (!token) return;
      let active = true;
      void fetchSellerStats({ token })
        .then((next) => { if (active) setStats(next); })
        .catch(() => { if (active) setStats(null); });
      setMineLoading(true);
      setFailed(false);
      void sellerListings((params) => fetchWholesaleProducts(params, { token }))
        .then((rows) => {
          if (active) setMine(rows);
        })
        .catch(() => {
          if (active) setFailed(true);
        })
        .finally(() => {
          if (active) setMineLoading(false);
        });
      return () => {
        active = false;
      };
    }, [token, retry]),
  );

  const items = [
    {
      title: t("wholesale_myWarehouses") || "My Warehouses",
      meta: stats
        ? `${stats.warehouses.verified}/${stats.warehouses.total} ${t("wholesale_verified")}`
        : t("wholesale_sellCountryHint"),
      href: "/wholesale/seller/warehouse",
      icon: "home" as const,
    },
    {
      title: t("wholesale_inventory") || "Inventory",
      meta: t("wholesale_subtitleDepotInventory"),
      href: "/wholesale/seller/inventory",
      icon: "layers" as const,
    },
    {
      title: t("wholesale_buyerInquiries") || "Buyer Inquiries",
      meta: stats ? `${t("wholesale_buyerInquiries")} · ${stats.openInquiries}` : t("wholesale_subtitleBuyerInquiries"),
      href: "/wholesale/seller/inquiries",
      icon: "message-circle" as const,
    },
    {
      title: t("wholesale_titleSellerDashboard"),
      meta: t("wholesale_subtitleSellerDashboard"),
      href: "/wholesale/seller/dashboard",
      icon: "bar-chart-2" as const,
    },
    {
      title: t("wholesale_titleDrafts"),
      meta: stats ? `${t("wholesale_subtitleDrafts")} · ${stats.listings.draft}` : t("wholesale_subtitleDrafts"),
      href: "/wholesale/seller/drafts",
      icon: "file-text" as const,
    },
    {
      title: t("wholesale_sellerSettings") || "Seller Settings",
      meta: t("wholesale_subtitleSellerSettings"),
      href: "/wholesale/seller/settings",
      icon: "settings" as const,
    },
    {
      title: t("wholesale_titleOnboarding"),
      meta: t("wholesale_subtitleOnboarding"),
      href: "/wholesale/seller/onboarding",
      icon: "clipboard" as const,
    },
    {
      title: t("wholesale_titleVerification"),
      meta: t("wholesale_subtitleVerification"),
      href: "/wholesale/verification",
      icon: "shield" as const,
    },
    {
      title: t("wholesale_titleMediaLibrary") || "Media",
      meta: t("wholesale_subtitleMediaLibrary"),
      href: "/wholesale/seller/media",
      icon: "image" as const,
    },
    {
      title: t("wholesale_titleWarehouseHours") || "Hours",
      meta: t("wholesale_subtitleWarehouseHours"),
      href: "/wholesale/seller/hours",
      icon: "clock" as const,
    },
    {
      title: t("wholesale_titleBoost"),
      meta: t("wholesale_subtitleBoost"),
      href: "/wholesale/seller/boost",
      icon: "trending-up" as const,
    },
    {
      title: t("wholesale_titleStockAvailability"),
      meta: t("wholesale_subtitleStockAvailability"),
      href: "/wholesale/seller/availability",
      icon: "check-circle" as const,
    },
    {
      title: t("wholesale_titleTeam") || "Team",
      meta: t("wholesale_subtitleTeam"),
      href: "/wholesale/seller/team",
      icon: "users" as const,
    },
    { title: tr("Earnings"), meta: "", href: "/wholesale/seller/earnings", icon: "dollar-sign" as const },
    { title: tr("Analytics"), meta: "", href: "/wholesale/seller/analytics", icon: "activity" as const },
    { title: tr("Customers"), meta: "", href: "/wholesale/seller/customers", icon: "user-check" as const },
    { title: tr("Reviews"), meta: "", href: "/wholesale/seller/reviews", icon: "star" as const },
    { title: tr("Price tiers"), meta: "", href: "/wholesale/seller/tiers", icon: "tag" as const },
    { title: tr("Archived"), meta: "", href: "/wholesale/seller/archived", icon: "archive" as const },
    { title: tr("Documents"), meta: "", href: "/wholesale/seller/documents", icon: "file" as const },
    { title: tr("Store profile"), meta: "", href: "/wholesale/seller/profile", icon: "briefcase" as const },
    { title: tr("Blocked people"), meta: "", href: "/wholesale/blocked", icon: "slash" as const },
  ];

  return (
    <WholesaleGate>
      <WholesaleShell
        scroll={false}
        showHeaderSell={false}
        headerRight={
          <View style={styles.headerActions}>
            <Pressable
              style={styles.compactOutline}
              onPress={() =>
                router.push({
                  pathname: "/wholesale/seller/warehouse",
                  params: { new: "1" },
                } as any)
              }
              testID="wholesale-seller-add-warehouse"
            >
              <Feather name="plus" size={14} color={T.forest} />
              <Text style={styles.compactOutlineText}>{t("wholesale_addWarehouse") || "Add Warehouse"}</Text>
            </Pressable>
          </View>
        }
      >
        <FlatList
          data={visible}
          keyExtractor={(p) => String(p.id)}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 32 }}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              <View style={styles.productsHeader} testID="wholesale-seller-products-header">
                <Text style={styles.productsHeading}>{copy("products")}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("wholesale_addProduct", "Add Product")}
                  hitSlop={6}
                  onPress={() => router.push("/wholesale/seller/new")}
                  style={styles.addProductButton}
                  testID="wholesale-seller-add-product-inline"
                >
                  <Feather name="plus" size={16} color="#FFFFFF" />
                  <Text style={styles.addProductLabel}>{tx("wholesale_addProductCta", "Add product")}</Text>
                </Pressable>
              </View>

              <View testID="wholesale-seller-my-products">
                <TextInput
                  style={styles.search}
                  accessibilityLabel={copy("search")}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={copy("search")}
                  placeholderTextColor="#586577"
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {filters.map((f) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: f === filter }}
                      key={f}
                      style={[styles.tab, f === filter && { borderBottomColor: T.forest }]}
                      onPress={() => setFilter(f)}
                    >
                      <Text style={{ color: f === filter ? T.forest : "#475569", fontWeight: "600" }}>
                        {copy(f)} ({mine.filter((row) => matchesListing(row, query, f)).length})
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {failed && (
                  <View>
                    <Text accessibilityRole="alert" style={{ color: "#991B1B" }}>{copy("failed")}</Text>
                    <Pressable accessibilityRole="button" onPress={() => setRetry((n) => n + 1)}
                      style={{ minHeight: 44, justifyContent: "center" }}>
                      <Text style={{ color: T.forest }}>{t("wholesale_retry")}</Text>
                    </Pressable>
                  </View>
                )}
                {mineLoading ? (
                  <ActivityIndicator color={T.forest} />
                ) : (
                  !failed && !visible.length && <Text style={styles.mineEmpty}>{copy("none")}</Text>
                )}
              </View>
            </>
          }
          renderItem={({ item: p }) => (
            <View style={styles.mineRow} testID={`wholesale-seller-row-${p.id}`}>
              <Pressable
                accessibilityRole="button"
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                onPress={() => router.push(`/wholesale/products/${p.id}` as any)}
              >
                {p.images?.[0] && (
                  <Image
                    source={{ uri: p.images[0] }}
                    contentFit="contain"
                    style={{ width: "26%", aspectRatio: 1, borderRadius: 10 }}
                  />
                )}
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ color: T.forest, fontSize: 12 }}>{copy(listingState(p))}</Text>
                  <Text style={styles.title} numberOfLines={2}>
                    {p.title}
                  </Text>
                  <Text style={{ color: T.forest, fontWeight: "600" }}>
                    {formatMoney(p.unitPrice, p.currency)} / {copy(p.wholesaleUnitType)}
                  </Text>
                  <Text style={styles.meta}>
                    {tr("Min.")} {p.minOrderQty} · {copy("stock")} {p.stockQuantity} · {p.warehouseName || p.country}
                  </Text>
                </View>
              </Pressable>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.action}
                  testID={`wholesale-seller-edit-${p.id}`}
                  onPress={() => router.push(`/wholesale/seller/products/${p.id}/edit` as any)}
                >
                  <Text style={{ color: T.forest }}>{copy("edit")}</Text>
                </Pressable>
                {p.reviewStatus !== "rejected" && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    style={[styles.action, { backgroundColor: "#F1F5F9" }]}
                    onPress={() => void change(p.id, p.status === "active" ? "hidden" : "active")}
                  >
                    <Text>
                      {copy(p.status === "active" ? "hide" : p.status === "hidden" ? "show" : "publish")}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  style={[styles.action, { backgroundColor: "#FEF2F2" }]}
                  onPress={() =>
                    Alert.alert(p.title, copy("confirm"), [
                      { text: copy("cancel"), style: "cancel" },
                      {
                        text: copy("remove"),
                        style: "destructive",
                        onPress: () => void change(p.id, "archived"),
                      },
                    ])
                  }
                >
                  <Text style={{ color: "#991B1B" }}>{copy("remove")}</Text>
                </Pressable>
              </View>
            </View>
          )}
          ListFooterComponent={
            <>
              <View>
                {user?.id ? (
                  <Pressable
                    style={styles.storeLink}
                    onPress={() => router.push(`/wholesale/stores/${Number(user.id)}` as any)}
                    testID="wholesale-seller-open-store"
                  >
                    <Text style={styles.storeLinkText}>{tx("wholesale_myStore", "My store")} →</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.list}>
                {items.map((item) => (
                  <Pressable
                    key={item.href}
                    style={styles.row}
                    onPress={() => router.push(item.href as any)}
                    testID={`wholesale-seller-link-${item.href.split("/").pop()}`}
                  >
                    <View style={styles.rowIcon}>
                      <Feather name={item.icon} size={16} color={T.forest} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>{item.title}</Text>
                      {item.meta ? <Text style={styles.meta}>{item.meta}</Text> : null}
                    </View>
                    <Feather name="chevron-right" size={16} color={T.muted} />
                  </Pressable>
                ))}
                {showAdmin ? (
                  <Pressable
                    style={styles.row}
                    onPress={() => router.push("/wholesale/admin")}
                    testID="wholesale-seller-admin"
                  >
                    <View style={styles.rowIcon}>
                      <Feather name="shield" size={16} color={T.forest} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>{t("wholesale_titleAdmin")}</Text>
                    </View>
                    <Feather name="chevron-right" size={16} color={T.muted} />
                  </Pressable>
                ) : null}
              </View>
            </>
          }
        />
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  productsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  productsHeading: {
    flex: 1,
    fontSize: 16,
    color: T.ink,
    fontWeight: "600",
  },
  addProductButton: {
    backgroundColor: T.forest,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  addProductLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  headerActions: { flexDirection: "row", gap: 6, maxWidth: 210 },
  compactOutline: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: T.white,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compactOutlineText: { flexShrink: 1, fontSize: 12, fontWeight: "600", color: T.forest },
  compactPrimary: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: T.yellow,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compactPrimaryText: { fontSize: 12, fontWeight: "600", color: T.ink },
  quickRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  quickPrimary: {
    flexGrow: 0,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: T.yellow,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  quickPrimaryText: { fontSize: 13, fontWeight: "600", color: T.ink },
  quickOutline: {
    flexGrow: 0,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  quickOutlineText: { fontSize: 13, fontWeight: "600", color: T.forest },
  stats: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  statValue: { fontSize: 18, fontWeight: "600", color: T.forest },
  statLabel: { marginTop: 2, fontSize: 12, fontWeight: "700", color: T.muted },
  list: { gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  mineBlock: { marginBottom: 14 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  mineEmpty: { fontSize: 13, color: T.muted, marginBottom: 8 },
  mineList: { gap: 8 },
  tab: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderBottomWidth: 2,
    borderBottomColor: "#E2E8F0",
  },
  action: {
    backgroundColor: "#ECFDF5",
    flexGrow: 1,
    minHeight: 44,
    padding: 8,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
    color: "#13251D",
    paddingHorizontal: 14,
    fontSize: 15,
  },
  mineRow: {
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: T.mint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  editBtnText: { fontSize: 12, fontWeight: "600", color: T.forest },
  storeLink: { marginTop: 10, paddingVertical: 4 },
  storeLinkText: { fontSize: 13, fontWeight: "700", color: T.forest },
});
