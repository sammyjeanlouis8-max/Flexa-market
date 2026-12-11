import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import {
  AlibabaManufacturerCard,
  groupNativeManufacturers,
} from "@/components/wholesale/AlibabaManufacturerCard";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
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
const GAP = 6;

export default function WholesaleCatalogScreen() {
  const { token, user } = useAuth();
  const { country, isReady } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const { t } = useLanguage();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [activeCat, setActiveCat] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [pagination, setPagination] = useState<WholesalePagination | null>(null);
  const marketplaceCountry = browse.allCountries
    ? ""
    : (browse.country || user?.country || country || "Haiti");
  const { width } = useWindowDimensions();
  const columns = width >= 900 ? 4 : 3;
  const cardWidth = Math.floor((width - 16 - GAP * (columns - 1)) / columns);
  const request = useRef(0);
  const load = useCallback(
    async (offset = 0, append = false) => {
      if (!isReady) return;
      const id = ++request.current;
      if (!marketplaceCountry && !browse.allCountries) {
        setError(t("wholesale_emptyBody") || "Set your marketplace country to browse Flexa Wholesale.");
        setLoading(false);
        setProducts([]);
        return;
      }
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setPagination(null);
      }
      setError(null);
      try {
        const page = await fetchWholesaleProductsPage(
          {
            q: q.trim() || undefined,
            category: activeCat !== "all" ? activeCat : undefined,
            // Super Admin All Countries: omit country so API returns worldwide browse.
            country: browse.allCountries ? undefined : marketplaceCountry,
            limit: PAGE_SIZE,
            offset,
          },
          { token: token ?? null },
        );
        if (id !== request.current) return;
        setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
        setPagination(page.pagination);
      } catch (e: any) {
        if (id !== request.current) return;
        const msg = e?.message || "Failed to load";
        // Do not misrepresent API errors as empty catalog
        setError(msg);
        if (!append) setProducts([]);
      } finally {
        if (id !== request.current) return;
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [token, q, activeCat, marketplaceCountry, browse.allCountries, isReady, t],
  );

  useEffect(() => {
    setLoading(true);
    setPagination(null);
    const timer = setTimeout(() => void load(), q.trim() ? 300 : 0);
    return () => {
      clearTimeout(timer);
      request.current += 1;
    };
  }, [load, q, activeCat]);

  const makers = groupNativeManufacturers(products).slice(0, 6);

  const shortcuts = [
    { label: t("wholesale_shortcutCategories") || "Categories", icon: "grid" as const, href: "/wholesale/categories" },
    { label: t("wholesale_shortcutWarehouses") || "Fabricants", icon: "home" as const, href: "/wholesale/warehouses" },
    { label: t("wholesale_shortcutSearch") || "Search", icon: "search" as const, href: "/wholesale/search" },
    { label: t("wholesale_shortcutHowItWorks") || "How it works", icon: "book-open" as const, href: "/wholesale/help" },
    { label: t("wholesale_shortcutDeals") || "Deals", icon: "tag" as const, href: "/wholesale/deals" },
  ];

  const modeTabs = [
    { label: "AI Mode", href: "/wholesale/search", on: false },
    { label: "Produits", href: "/wholesale", on: true },
    { label: "Fabricants", href: "/wholesale/warehouses", on: false },
    { label: "Mondial", href: "/wholesale/map", on: false },
  ];

  return (
    <WholesaleGate>
      <WholesaleShell
        scroll={false}
        showHeaderSell={false}
        headerRight={
          <Pressable
            testID="wholesale-sell-cta"
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => router.push("/wholesale/seller/new")}
            style={styles.addProductBtn}
          >
            <Feather name="plus" size={14} color={T.white} />
            <Text numberOfLines={1} style={styles.addProductText}>
              {t("wholesale_addProduct") || "Add product"}
            </Text>
          </Pressable>
        }
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          stickyHeaderIndices={[0]}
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
          {/* Sticky search chrome — stays visible while browsing products */}
          <View style={styles.stickySearchChrome} testID="alibaba-sticky-search">
            <View style={styles.modeTabs} testID="alibaba-mode-tabs">
              {modeTabs.map((tab) => (
                <Pressable
                  key={tab.label}
                  onPress={() => router.push(tab.href as any)}
                  style={styles.modeTab}
                >
                  <Text style={[styles.modeTabText, tab.on && styles.modeTabOn]}>{tab.label}</Text>
                  {tab.on ? <View style={styles.modeUnderline} /> : null}
                </Pressable>
              ))}
            </View>

            <View style={styles.searchRow}>
              <View style={styles.searchWrap}>
                <Feather name="camera" size={16} color={T.muted} />
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder={
                    t("wholesale_searchProductsOrSuppliers")
                    || t("wholesale_searchPlaceholder")
                    || "Search products, manufacturers, MOQ…"
                  }
                  placeholderTextColor={T.muted}
                  style={styles.search}
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                  testID="wholesale-search-input"
                />
                <Feather name="mic" size={16} color={T.muted} />
              </View>
              <Pressable
                style={styles.filterBtn}
                onPress={() => router.push("/wholesale/search" as any)}
                accessibilityLabel={t("wholesale_filters") || "Search"}
                testID="wholesale-filter-btn"
              >
                <Feather name="search" size={18} color={T.white} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
            testID="wholesale-home-categories"
          >
            <Pressable
              style={styles.catCard}
              onPress={() => setActiveCat("all")}
              testID="wholesale-home-cat-all"
            >
              <View style={[styles.catImg, styles.catAll, activeCat === "all" && styles.catImgActive]}>
                <Feather name="grid" size={20} color={T.forest} />
              </View>
              <Text style={[styles.catLabel, activeCat === "all" && styles.catLabelActive]} numberOfLines={1}>
                {t("wholesale_catAll") || "All"}
              </Text>
              {activeCat === "all" ? <View style={styles.catIndicator} /> : null}
            </Pressable>
            {WHOLESALE_HOME_CATEGORIES.slice(0, 4).map((c) => {
              const on = activeCat === c.slug;
              return (
                <Pressable
                  key={c.slug}
                  style={styles.catCard}
                  onPress={() => setActiveCat(c.slug)}
                  testID={`wholesale-home-cat-${c.slug}`}
                >
                  <Image
                    source={{ uri: c.image }}
                    style={[styles.catImg, on && styles.catImgActive]}
                    contentFit="cover"
                  />
                  <Text style={[styles.catLabel, on && styles.catLabelActive]} numberOfLines={1}>
                    {t(c.labelKey) || c.fallback}
                  </Text>
                  {on ? <View style={styles.catIndicator} /> : null}
                </Pressable>
              );
            })}
            <Pressable
              style={styles.catCard}
              onPress={() => router.push("/wholesale/categories")}
              testID="wholesale-home-cat-more"
            >
              <View style={[styles.catImg, styles.catMore]}>
                <Feather name="plus" size={20} color={T.forest} />
              </View>
              <Text style={styles.catLabel} numberOfLines={1}>
                {t("wholesale_moreCategories") || "More"}
              </Text>
            </Pressable>
          </ScrollView>

          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { flex: 1 }]}>
              {t("wholesale_deals") || "Wholesale deals"}
            </Text>
            <Pressable onPress={() => router.push("/wholesale/deals")}>
              <Text style={styles.viewAll}>{t("wholesale_seeAll") || t("wholesale_viewAll") || "See all"}</Text>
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
                <WholesaleProductCard key={p.id} product={p} compact width={cardWidth} />
              ))}
            </View>
          )}

          {!loading && !error && pagination?.hasMore ? (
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

          {makers.length > 0 ? (
            <View style={{ marginTop: 18 }} testID="alibaba-manufacturer-feed">
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { flex: 1 }]}>
                  {t("wholesale_manufacturersForYou") || "Manufacturers for you"}
                </Text>
                <Pressable onPress={() => router.push("/wholesale/warehouses" as any)}>
                  <Text style={styles.viewAll}>{t("wholesale_seeAll") || "See all"}</Text>
                </Pressable>
              </View>
              <View style={styles.makerFeed}>
                {makers.map((m) => (
                  <AlibabaManufacturerCard key={m.sellerId} item={m} />
                ))}
              </View>
            </View>
          ) : null}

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
        </ScrollView>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  addProductBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.forest,
    borderRadius: 10,
    paddingHorizontal: 9,
    minHeight: 34,
    maxWidth: 132,
  },
  addProductText: { flexShrink: 1, color: T.white, fontSize: 12, fontWeight: "700" },
  modeTabs: { flexDirection: "row", gap: 16, marginBottom: 12 },
  modeTab: { paddingBottom: 6 },
  modeTabText: { fontSize: 14, fontWeight: "600", color: T.muted },
  modeTabOn: { fontWeight: "800", color: T.ink },
  modeUnderline: {
    marginTop: 6,
    alignSelf: "center",
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: T.forest,
  },
  makerFeed: {
    marginHorizontal: -14,
    backgroundColor: T.white,
    borderRadius: 0,
  },
  shortcutRow: { gap: 10, paddingTop: 16, paddingBottom: 8 },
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
  stickySearchChrome: {
    backgroundColor: T.mintSoft,
    paddingBottom: 4,
    zIndex: 20,
  },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  searchWrap: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E5E5E5",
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
  sectionTitle: { fontSize: 16, fontWeight: "800", color: T.ink },
  viewAll: { fontSize: 12, fontWeight: "700", color: T.forest },
  catRow: { gap: 12, paddingBottom: 16 },
  catCard: { width: 72, alignItems: "center" },
  catImg: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: T.mint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  catImgActive: { borderColor: T.forest, borderWidth: 2 },
  catAll: { alignItems: "center", justifyContent: "center", backgroundColor: T.mint },
  catMore: { alignItems: "center", justifyContent: "center", backgroundColor: T.mint },
  catLabel: {
    textAlign: "center",
    marginTop: 6,
    fontSize: 11,
    fontWeight: "700",
    color: T.ink,
    minHeight: 18,
  },
  catLabelActive: { color: T.forest },
  catIndicator: {
    marginTop: 4,
    width: 18,
    height: 3,
    borderRadius: 2,
    backgroundColor: T.ink,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  skeleton: {
    height: 220,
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
    backgroundColor: T.forest,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  primaryText: { fontSize: 13, fontWeight: "800", color: T.white },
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
