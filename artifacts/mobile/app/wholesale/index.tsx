import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleHeroBanner } from "@/components/wholesale/WholesaleHeroBanner";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { WHOLESALE_HOME_CATEGORIES } from "@/lib/wholesaleHomeCatalog";
import {
  fetchWholesaleProductsPage,
  type WholesalePagination,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

const PAGE_SIZE = 20;
const GAP = 10;

export default function WholesaleCatalogScreen() {
  const { token, user } = useAuth();
  const { country, isReady } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const { t } = useLanguage();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [pagination, setPagination] = useState<WholesalePagination | null>(null);
  const marketplaceCountry = browse.allCountries
    ? ""
    : (browse.country || user?.country || country || "Haiti");
  const cardWidth = useMemo(() => {
    const w = Dimensions.get("window").width;
    return Math.floor((w - 28 - GAP) / 2);
  }, []);

  const load = useCallback(
    async (offset = 0, append = false) => {
      if (!isReady) return;
      if (!marketplaceCountry && !browse.allCountries) {
        setError(t("wholesale_emptyBody") || "Set your marketplace country to browse Flexa Wholesale.");
        setLoading(false);
        setProducts([]);
        return;
      }
      if (append) setLoadingMore(true);
      else if (!refreshing) setLoading(true);
      setError(null);
      try {
        const page = await fetchWholesaleProductsPage(
          {
            q: q.trim() || undefined,
            // Super Admin All Countries: omit country so API returns worldwide browse.
            country: browse.allCountries ? undefined : marketplaceCountry,
            limit: PAGE_SIZE,
            offset,
          },
          { token: token ?? null },
        );
        setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
        setPagination(page.pagination);
      } catch (e: any) {
        const msg = e?.message || "Failed to load";
        // Do not misrepresent API errors as empty catalog
        setError(msg);
        if (!append) setProducts([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [token, q, marketplaceCountry, browse.allCountries, isReady, refreshing, t],
  );

  useEffect(() => {
    void load(0, false);
  }, [load]);

  const shortcuts = [
    { label: t("wholesale_shortcutCategories") || "Categories", icon: "grid" as const, href: "/wholesale/categories" },
    { label: t("wholesale_shortcutWarehouses") || "Warehouses", icon: "home" as const, href: "/wholesale/warehouses" },
    { label: t("wholesale_shortcutSearch") || "Search", icon: "search" as const, href: "/wholesale/search" },
    { label: t("wholesale_shortcutHowItWorks") || "How it works", icon: "book-open" as const, href: "/wholesale/help" },
    { label: t("wholesale_shortcutDeals") || "Deals", icon: "tag" as const, href: "/wholesale/deals" },
  ];

  const infoCards = [
    {
      title: t("wholesale_infoWholesaleOnly") || "Wholesale Only",
      icon: "package" as const,
      bg: "#E8F8EF",
    },
    {
      title: t("wholesale_infoLocalWarehouses") || "Local Warehouses",
      icon: "map-pin" as const,
      bg: "#E8F1FB",
      suffix: marketplaceCountry ? `\n${marketplaceCountry}` : "",
    },
    {
      title: t("wholesale_infoForBusiness") || "For Retailers, Shops & Businesses",
      icon: "truck" as const,
      bg: "#FFF8E1",
    },
  ];

  return (
    <WholesaleGate>
      <WholesaleShell scroll={false} showHeaderSell>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(0, false);
              }}
              tintColor={T.forest}
            />
          }
          testID="wholesale-home-scroll"
        >
          <WholesaleHeroBanner />

          <View style={styles.infoRow} testID="wholesale-info-cards">
            {infoCards.map((c) => (
              <View key={c.title} style={[styles.infoCard, { backgroundColor: c.bg }]}>
                <View style={styles.infoIcon}>
                  <Feather name={c.icon} size={16} color={T.forest} />
                </View>
                <Text style={styles.infoText} numberOfLines={3}>
                  {c.title}
                  {c.suffix || ""}
                </Text>
              </View>
            ))}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shortcutRow}
            testID="wholesale-shortcuts"
          >
            {shortcuts.map((s) => (
              <Pressable
                key={s.href}
                style={styles.shortcut}
                onPress={() => router.push(s.href as any)}
                testID={`wholesale-shortcut-${s.href.split("/").pop()}`}
              >
                <View style={styles.shortcutIcon}>
                  <Feather name={s.icon} size={18} color={T.forest} />
                </View>
                <Text style={styles.shortcutLabel} numberOfLines={2}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.searchRow}>
            <View style={styles.searchWrap}>
              <Feather name="search" size={16} color={T.muted} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={
                  t("wholesale_searchPlaceholder")
                  || `Search wholesale products in ${marketplaceCountry}…`
                }
                placeholderTextColor={T.muted}
                style={styles.search}
                returnKeyType="search"
                onSubmitEditing={() => void load(0, false)}
                testID="wholesale-search-input"
              />
            </View>
            <Pressable
              style={styles.filterBtn}
              onPress={() => router.push("/wholesale/search" as any)}
              accessibilityLabel={t("wholesale_filters") || "Filters"}
              testID="wholesale-filter-btn"
            >
              <Feather name="sliders" size={18} color={T.white} />
            </Pressable>
          </View>

          <View style={styles.sectionHead}>
            <View style={styles.sectionAccent} />
            <Text style={styles.sectionTitle}>
              {t("wholesale_popularCategories") || "Popular Wholesale Categories"}
            </Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
            testID="wholesale-home-categories"
          >
            {WHOLESALE_HOME_CATEGORIES.map((c) => (
              <Pressable
                key={c.slug}
                style={styles.catCard}
                onPress={() => router.push(c.href as any)}
                testID={`wholesale-home-cat-${c.slug}`}
              >
                <Image source={{ uri: c.image }} style={styles.catImg} contentFit="cover" />
                <Text style={styles.catLabel} numberOfLines={2}>
                  {t(c.labelKey) || c.fallback}
                </Text>
              </Pressable>
            ))}
            <Pressable
              style={styles.catCard}
              onPress={() => router.push("/wholesale/categories")}
              testID="wholesale-home-cat-more"
            >
              <View style={[styles.catImg, styles.catMore]}>
                <Feather name="plus" size={22} color={T.forest} />
              </View>
              <Text style={styles.catLabel} numberOfLines={2}>
                {t("wholesale_moreCategories") || "More Categories"}
              </Text>
            </Pressable>
          </ScrollView>

          <View style={styles.sectionHead}>
            <View style={styles.sectionAccent} />
            <Text style={[styles.sectionTitle, { flex: 1 }]}>
              {t("wholesale_recommended") || "Recommended Wholesale Products"}
            </Text>
            <Pressable onPress={() => router.push("/wholesale/search")}>
              <Text style={styles.viewAll}>{t("wholesale_viewAll") || "View all"}</Text>
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.skeletonGrid}>
              {Array.from({ length: 4 }).map((_, i) => (
                <View key={i} style={[styles.skeleton, { width: cardWidth }]} />
              ))}
            </View>
          ) : error ? (
            <View style={styles.empty}>
              <Feather name="wifi-off" size={28} color={T.warn} />
              <Text style={styles.emptyTitle}>{error}</Text>
              <Pressable style={styles.retry} onPress={() => void load(0, false)} testID="wholesale-retry">
                <Text style={styles.retryText}>{t("retry") || "Try again"}</Text>
              </Pressable>
            </View>
          ) : products.length === 0 ? (
            <View style={styles.empty} testID="wholesale-empty">
              <Feather name="package" size={28} color={T.accent} />
              <Text style={styles.emptyTitle}>
                {t("wholesale_emptyTitle") || "No wholesale products nearby"}
              </Text>
              <Text style={styles.emptyBody}>
                {t("wholesale_emptyBody")
                  || `No published wholesale products for ${marketplaceCountry} yet.`}
              </Text>
              <Pressable
                style={styles.primary}
                onPress={() => router.push("/wholesale/seller/new")}
                testID="wholesale-empty-add"
              >
                <Feather name="plus" size={14} color={T.ink} />
                <Text style={styles.primaryText}>{t("wholesale_addProduct") || "Add Product"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.grid} testID="wholesale-product-grid">
              {products.map((p) => (
                <WholesaleProductCard key={p.id} product={p} width={cardWidth} />
              ))}
            </View>
          )}

          {pagination?.hasMore ? (
            <Pressable
              style={styles.loadMore}
              onPress={() => void load(products.length, true)}
              disabled={loadingMore}
              testID="wholesale-load-more"
            >
              {loadingMore ? (
                <ActivityIndicator color={T.forest} />
              ) : (
                <Text style={styles.loadMoreText}>{t("wholesale_loadMore") || "Load more"}</Text>
              )}
            </Pressable>
          ) : null}
        </ScrollView>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  infoRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  infoCard: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    minHeight: 88,
  },
  infoIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  infoText: { fontSize: 11, fontWeight: "700", color: T.ink, lineHeight: 14 },
  shortcutRow: { gap: 10, paddingBottom: 12 },
  shortcut: { width: 72, alignItems: "center", gap: 6 },
  shortcutIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutLabel: { fontSize: 10, fontWeight: "700", color: T.ink, textAlign: "center" },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  searchWrap: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  search: { flex: 1, fontSize: 14, color: T.ink, paddingVertical: 0 },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: T.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  sectionAccent: { width: 4, height: 16, borderRadius: 2, backgroundColor: T.forest },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: T.ink },
  viewAll: { fontSize: 12, fontWeight: "700", color: T.forest },
  catRow: { gap: 10, paddingBottom: 16 },
  catCard: { width: 108 },
  catImg: {
    width: 108,
    height: 84,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  catMore: { alignItems: "center", justifyContent: "center", backgroundColor: T.mint },
  catLabel: { marginTop: 6, fontSize: 11, fontWeight: "700", color: T.ink, minHeight: 30 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  skeleton: {
    height: 260,
    borderRadius: 14,
    backgroundColor: T.mint,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", lineHeight: 18 },
  primary: {
    marginTop: 6,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: T.yellow,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  primaryText: { fontSize: 13, fontWeight: "800", color: T.ink },
  retry: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: T.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: T.white, fontWeight: "800", fontSize: 13 },
  loadMore: {
    marginTop: 14,
    alignSelf: "center",
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreText: { fontSize: 13, fontWeight: "800", color: T.forest },
});
