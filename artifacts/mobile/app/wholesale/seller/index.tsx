import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import {
  fetchSellerStats,
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
  type WholesaleSellerStats,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function SellerHomeScreen() {
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const router = useRouter();
  const [stats, setStats] = useState<WholesaleSellerStats | null>(null);
  const [mine, setMine] = useState<WholesaleProduct[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const showAdmin = canAccessWholesaleAdmin(user);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      void fetchSellerStats({ token })
        .then(setStats)
        .catch(() => setStats(null));
      setMineLoading(true);
      void fetchWholesaleProducts({ mine: true, limit: 40 }, { token })
        .then(setMine)
        .catch(() => setMine([]))
        .finally(() => setMineLoading(false));
    }, [token]),
  );

  const items = [
    {
      title: t("wholesale_myWarehouses") || "My Warehouses",
      meta: stats ? `${stats.warehouses.verified}/${stats.warehouses.total} verified` : "Multi-country depots",
      href: "/wholesale/seller/warehouse",
      icon: "home" as const,
    },
    {
      title: t("wholesale_inventory") || "Inventory",
      meta: "Stock by warehouse",
      href: "/wholesale/seller/inventory",
      icon: "layers" as const,
    },
    {
      title: t("wholesale_buyerInquiries") || "Buyer Inquiries",
      meta: stats ? `${stats.openInquiries} open` : "Quote requests",
      href: "/wholesale/seller/inquiries",
      icon: "message-circle" as const,
    },
    {
      title: "Dashboard",
      meta: "Listings · chats · depots",
      href: "/wholesale/seller/dashboard",
      icon: "bar-chart-2" as const,
    },
    {
      title: "Drafts",
      meta: stats ? `${stats.listings.draft} unpublished` : "Unpublished",
      href: "/wholesale/seller/drafts",
      icon: "file-text" as const,
    },
    {
      title: t("wholesale_sellerSettings") || "Seller Settings",
      meta: "Business profile & preferences",
      href: "/wholesale/seller/settings",
      icon: "settings" as const,
    },
    {
      title: "Onboarding",
      meta: "Business profile + depot",
      href: "/wholesale/seller/onboarding",
      icon: "clipboard" as const,
    },
    {
      title: "Verification",
      meta: "Warehouse + documents",
      href: "/wholesale/verification",
      icon: "shield" as const,
    },
  ];

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_sellerCenter") || "Seller Center"}
        subtitle="Listings, depots, and inbound chats"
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
            <Pressable
              style={styles.compactPrimary}
              onPress={() => router.push("/wholesale/seller/new")}
              testID="wholesale-seller-add-product"
            >
              <Feather name="plus" size={14} color={T.ink} />
              <Text style={styles.compactPrimaryText}>{t("wholesale_addProduct") || "Add Product"}</Text>
            </Pressable>
          </View>
        }
      >
        <View style={styles.productsHeader} testID="wholesale-seller-products-header">
          <Text style={styles.productsHeading}>{t("wholesale_myProducts") || "Mes produits"}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ajouter un produit"
            hitSlop={6}
            onPress={() => router.push("/wholesale/seller/new")}
            style={styles.addProductButton}
            testID="wholesale-seller-add-product-inline"
          >
            <Feather name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.addProductLabel}>{t("wholesale.home.add") || "Ajouter"}</Text>
          </Pressable>
        </View>

        <View style={styles.quickRow}>
          <Pressable
            style={styles.quickPrimary}
            onPress={() => router.push("/wholesale/seller/new")}
            testID="wholesale-seller-quick-product"
          >
            <Feather name="package" size={16} color={T.ink} />
            <Text style={styles.quickPrimaryText}>{t("wholesale_addProduct") || "Add Product"}</Text>
          </Pressable>
          <Pressable
            style={styles.quickOutline}
            onPress={() => router.push("/wholesale/seller/warehouse" as any)}
            testID="wholesale-seller-quick-warehouse"
          >
            <Feather name="home" size={16} color={T.forest} />
            <Text style={styles.quickOutlineText}>{t("wholesale_addWarehouse") || "Add Warehouse"}</Text>
          </Pressable>
        </View>

        {stats ? (
          <View style={styles.stats} testID="wholesale-seller-stats">
            <Stat label="Active" value={stats.listings.active} />
            <Stat label="Drafts" value={stats.listings.draft} />
            <Stat label="Verified" value={stats.warehouses.verified} />
            <Stat label="Chats" value={stats.openInquiries} />
          </View>
        ) : token ? (
          <ActivityIndicator color={T.accent} style={{ marginBottom: 10 }} />
        ) : null}

        <View style={styles.mineBlock} testID="wholesale-seller-my-products">
          <Text style={styles.sectionLabel}>
            {t("wholesale_myProducts") || "Mes produits"}
          </Text>
          {mineLoading ? (
            <ActivityIndicator color={T.accent} style={{ marginVertical: 8 }} />
          ) : mine.length === 0 ? (
            <Text style={styles.mineEmpty}>
              {t("wholesale_emptySellerBody")
                || "No wholesale listings yet. Add depot stock to publish."}
            </Text>
          ) : (
            <View style={styles.mineList}>
              {mine.map((p) => {
                const review = String((p as { reviewStatus?: string }).reviewStatus || "");
                const badge =
                  review === "under_review"
                    ? (t("wholesale_underReview") || "Under review")
                    : p.status;
                return (
                  <View key={p.id} style={styles.mineRow} testID={`wholesale-seller-row-${p.id}`}>
                    <Pressable
                      style={{ flex: 1 }}
                      onPress={() => router.push(`/wholesale/products/${p.id}` as any)}
                    >
                      <Text style={styles.title} numberOfLines={2}>
                        {p.title}
                      </Text>
                      <Text style={styles.meta}>
                        {formatMoney(p.unitPrice, p.currency)}
                        {p.country ? ` · ${p.country}` : ""}
                        {p.warehouseName ? ` · ${p.warehouseName}` : ""}
                        {` · ${badge}`}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.editBtn}
                      onPress={() =>
                        router.push(`/wholesale/seller/products/${p.id}/edit` as any)
                      }
                      testID={`wholesale-seller-edit-${p.id}`}
                    >
                      <Feather name="edit-2" size={14} color={T.forest} />
                      <Text style={styles.editBtnText}>
                        {tx("wholesale_editProduct", "Edit")}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
          {user?.id ? (
            <Pressable
              style={styles.storeLink}
              onPress={() => router.push(`/wholesale/stores/${Number(user.id)}` as any)}
              testID="wholesale-seller-open-store"
            >
              <Text style={styles.storeLinkText}>
                {tx("wholesale_myStore", "My store")} →
              </Text>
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
                <Text style={styles.meta}>{item.meta}</Text>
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
                <Text style={styles.title}>Admin</Text>
                <Text style={styles.meta}>Protected wholesale administration</Text>
              </View>
              <Feather name="chevron-right" size={16} color={T.muted} />
            </Pressable>
          ) : null}
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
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
    fontSize: 20,
    color: T.ink,
    fontWeight: "800",
  },
  addProductButton: {
    backgroundColor: T.forest,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    minHeight: 36,
  },
  addProductLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  headerActions: { flexDirection: "row", gap: 6, maxWidth: 210 },
  compactOutline: {
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: T.white,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compactOutlineText: { fontSize: 10, fontWeight: "800", color: T.forest },
  compactPrimary: {
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: T.yellow,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compactPrimaryText: { fontSize: 10, fontWeight: "800", color: T.ink },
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
  quickPrimaryText: { fontSize: 13, fontWeight: "800", color: T.ink },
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
  quickOutlineText: { fontSize: 13, fontWeight: "800", color: T.forest },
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
  statValue: { fontSize: 18, fontWeight: "800", color: T.forest },
  statLabel: { marginTop: 2, fontSize: 10, fontWeight: "700", color: T.muted },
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
    fontWeight: "800",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  mineEmpty: { fontSize: 13, color: T.muted, marginBottom: 8 },
  mineList: { gap: 8 },
  mineRow: {
    flexDirection: "row",
    alignItems: "center",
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
  editBtnText: { fontSize: 12, fontWeight: "800", color: T.forest },
  storeLink: { marginTop: 10, paddingVertical: 4 },
  storeLinkText: { fontSize: 13, fontWeight: "700", color: T.forest },
});
