import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleProductList } from "@/components/wholesale/WholesaleProductList";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { fetchStore, type WholesaleProduct, type WholesaleSellerProfile, type WholesaleWarehouse } from "@/lib/wholesaleApi";
import { WHOLESALE_COLORS, wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleStoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sellerId = Number(id);
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const { country } = useMarketplace();
  const router = useRouter();
  const isOwner = Boolean(user?.id) && user!.id === sellerId;
  const showAddProduct = isOwner;
  const [sellerName, setSellerName] = useState("");
  const [profile, setProfile] = useState<WholesaleSellerProfile | null>(null);
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const load = useCallback(async (nextOffset = 0, append = false) => {
    if (!Number.isFinite(sellerId)) {
      setLoading(false);
      return;
    }
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await fetchStore(sellerId, {
        token,
        country: user?.country || country || undefined,
        limit,
        offset: nextOffset,
      });
      setSellerName(data.seller.name);
      setProfile(data.profile);
      setWarehouses(data.warehouses);
      setProducts((prev) => (append ? [...prev, ...data.products] : data.products));
      setHasMore(data.pagination.hasMore);
      setOffset(nextOffset + data.products.length);
    } catch (e: any) {
      setError(e?.message || "Failed to load store");
      if (!append) setProducts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [token, sellerId, user?.country, country]);

  useFocusEffect(useCallback(() => { void load(0, false); }, [load]));

  return (
    <WholesaleGate>
      <WholesaleShell
        title={profile?.businessName || sellerName || "Wholesale store"}
        subtitle={profile?.bio || "Chat-only storefront · verified depots"}
      >
        {loading && products.length === 0 ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : (
          <>
            {user?.id !== sellerId ? (
              <View style={styles.safetyRow}>
                <Pressable
                  testID="wholesale-store-report"
                  style={styles.safetyBtn}
                  onPress={() => {
                    if (!token) {
                      router.push("/auth/login" as any);
                      return;
                    }
                    Alert.alert("Report supplier", "Report this wholesale store to Flexa moderation?", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Report",
                        style: "destructive",
                        onPress: () =>
                          void reportContent(
                            {
                              targetType: "user",
                              targetId: sellerId,
                              reason: "Inappropriate wholesale store",
                            },
                            token,
                          )
                            .then(() => Alert.alert("Reported", "Thanks — our team will review this supplier."))
                            .catch((e: unknown) =>
                              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
                            ),
                      },
                    ]);
                  }}
                >
                  <Text style={styles.safetyText}>Report</Text>
                </Pressable>
                <Pressable
                  testID="wholesale-store-block"
                  style={styles.safetyBtn}
                  onPress={() => {
                    if (!token) {
                      router.push("/auth/login" as any);
                      return;
                    }
                    Alert.alert("Block supplier", "You will no longer see this supplier’s products or messages. Continue?", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Block",
                        style: "destructive",
                        onPress: () =>
                          void blockUser(sellerId, token)
                            .then(() => Alert.alert("Blocked", "Supplier blocked."))
                            .catch((e: unknown) =>
                              Alert.alert("Block failed", e instanceof Error ? e.message : "Try again"),
                            ),
                      },
                    ]);
                  }}
                >
                  <Text style={styles.safetyText}>Block</Text>
                </Pressable>
              </View>
            ) : null}
            {warehouses.length > 0 ? (
              <View style={styles.block}>
                <Text style={styles.label}>Depots</Text>
                {warehouses.map((w) => (
                  <Pressable
                    key={w.id}
                    onPress={() => router.push(`/wholesale/warehouses/${w.id}` as any)}
                    testID={`wholesale-store-warehouse-${w.id}`}
                  >
                    <Text style={styles.meta}>
                      {w.name} · {w.city}, {w.country}
                      {w.verificationStatus === "verified" ? " · ✓" : ""}
                    </Text>
                    {w.email ? <Text style={styles.meta}>{w.email}</Text> : null}
                    {w.phone ? <Text style={styles.meta}>{w.phone}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.productsHeader}>
              <Text style={styles.productsHeading}>
                {isOwner
                  ? (t("wholesale_myProducts") || "Mes produits")
                  : (t("wholesale.home.products") || "Produits")}
              </Text>
              {showAddProduct ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ajouter un produit"
                  hitSlop={6}
                  onPress={() => router.push("/wholesale/seller/new")}
                  style={styles.addProductButton}
                  testID="wholesale-store-add-product"
                >
                  <Feather name="plus" size={16} color="#FFFFFF" />
                  <Text style={styles.addProductLabel}>
                    {t("wholesale.home.add") || t("wholesale_addProduct") || "Ajouter"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <WholesaleProductList
              products={products}
              empty={
                isOwner
                  ? (t("wholesale_ownerEmptyProducts") || "Vous n’avez pas encore publié de produit.")
                  : "No active products for this seller in your country."
              }
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={() => void load(offset, true)}
            />
            {isOwner && products.length === 0 && !loading ? (
              <Pressable
                style={styles.addProductButton}
                onPress={() => router.push("/wholesale/seller/new")}
                testID="wholesale-store-empty-add"
              >
                <Feather name="plus" size={16} color="#FFFFFF" />
                <Text style={styles.addProductLabel}>
                  {t("wholesale_addProduct") || "+ Ajouter un produit"}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 14, gap: 4 },
  label: { fontSize: 12, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  meta: { fontSize: 13, color: T.ink },
  error: { color: T.danger, fontWeight: "700" },
  safetyRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  safetyBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  safetyText: { fontSize: 13, fontWeight: "800", color: T.ink },
  productsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  productsHeading: {
    fontSize: 20,
    color: WHOLESALE_COLORS.text,
    fontWeight: "800",
  },
  addProductButton: {
    backgroundColor: WHOLESALE_COLORS.primary,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    minHeight: 36,
    alignSelf: "flex-start",
  },
  addProductLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
