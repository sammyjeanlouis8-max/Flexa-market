import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
import { MemoWholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { pickFromGallery } from "@/lib/nativePhotoPicker";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { visualSearchImage } from "@/lib/visualSearchApi";
import { WHOLESALE_HOME_CATEGORIES } from "@/lib/wholesaleHomeCatalog";
import {
  getWholesaleCardWidth,
  WHOLESALE_UI,
  wholesaleHomeColumns,
} from "@/lib/wholesaleHomeLayout";
import {
  fetchFavorites,
  fetchWholesaleProductsPage,
  type WholesalePagination,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

const PAGE_SIZE = 20;

/** Survives product/supplier navigation so the home list can restore its offset. */
let wholesaleHomeScrollOffset = 0;

type HomeSection =
  | { key: string; kind: "shortcuts" }
  | { key: string; kind: "categories" }
  | { key: string; kind: "offers" }
  | { key: string; kind: "suppliers" }
  | { key: string; kind: "more" };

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
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [imageBusy, setImageBusy] = useState(false);
  const [listWidth, setListWidth] = useState(0);
  const marketplaceCountry = browse.allCountries
    ? ""
    : (browse.country || user?.country || country || "Haiti");
  const { width } = useWindowDimensions();
  const columns = wholesaleHomeColumns(width);
  const containerWidth = listWidth > 0 ? listWidth : width;
  const cardWidth = getWholesaleCardWidth(containerWidth, columns);
  const request = useRef(0);
  const listRef = useRef<FlatList<HomeSection>>(null);
  const alive = useRef(true);
  const restoredScroll = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current += 1;
    };
  }, []);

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
            country: browse.allCountries ? undefined : marketplaceCountry,
            limit: PAGE_SIZE,
            offset,
          },
          { token: token ?? null },
        );
        if (id !== request.current || !alive.current) return;
        setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
        setPagination(page.pagination);
      } catch (e: any) {
        if (id !== request.current || !alive.current) return;
        const msg = e?.message || "Failed to load";
        setError(msg);
        if (!append) setProducts([]);
      } finally {
        if (id !== request.current || !alive.current) return;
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

  useEffect(() => {
    if (!token) {
      setFavoriteIds(new Set());
      return;
    }
    let cancelled = false;
    void fetchFavorites({ token, limit: 100 })
      .then((res) => {
        if (cancelled || !alive.current) return;
        setFavoriteIds(new Set(res.products.map((p) => p.id).filter(Boolean)));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);

  const makers = useMemo(() => groupNativeManufacturers(products).slice(0, 6), [products]);

  const shortcuts = [
    { label: t("wholesale.home.categories") || t("wholesale_shortcutCategories") || "Categories", icon: "grid" as const, href: "/wholesale/categories" },
    { label: t("wholesale.home.warehouses") || t("wholesale_shortcutWarehouses") || "Warehouses", icon: "home" as const, href: "/wholesale/warehouses" },
    { label: t("wholesale_shortcutSearch") || "Search", icon: "search" as const, href: "/wholesale/search" },
    { label: t("wholesale.home.guide") || t("wholesale_shortcutHowItWorks") || "Guide", icon: "book-open" as const, href: "/wholesale/help" },
    { label: t("wholesale.home.deals") || t("wholesale_shortcutDeals") || "Deals", icon: "tag" as const, href: "/wholesale/deals" },
  ];

  const modeTabs = [
    { label: t("wholesale.home.aiMode") || "AI Mode", href: "/wholesale/search", on: false },
    { label: t("wholesale.home.products") || t("wholesale_products") || "Products", href: "/wholesale", on: true },
    { label: t("wholesale.home.suppliers") || "Suppliers", href: "/wholesale/warehouses", on: false },
    { label: t("wholesale.home.global") || "Global", href: "/wholesale/map", on: false },
  ];

  const sections = useMemo<HomeSection[]>(() => {
    const next: HomeSection[] = [
      { key: "shortcuts", kind: "shortcuts" },
      { key: "categories", kind: "categories" },
      { key: "offers", kind: "offers" },
    ];
    if (!loading && !error && pagination?.hasMore) next.push({ key: "more", kind: "more" });
    if (!loading && !error && makers.length > 0) next.push({ key: "suppliers", kind: "suppliers" });
    return next;
  }, [loading, error, pagination?.hasMore, makers.length]);

  const onImageSearch = async () => {
    if (imageBusy) return;
    setImageBusy(true);
    try {
      const picked = await pickFromGallery({ multiple: false, selectionLimit: 1 });
      const asset = picked[0];
      if (!asset?.localUri) return;
      if (!token) {
        router.push("/login" as any);
        return;
      }
      const result = await visualSearchImage(asset.localUri, {
        token,
        mimeType: asset.mimeType,
        fileName: asset.fileName,
      });
      const keywords = result.keywords.trim();
      if (keywords) setQ(keywords);
    } catch (e: any) {
      Alert.alert(t("wholesale.home.searchPlaceholder") || "Search", e?.message || "Image search failed");
    } finally {
      if (alive.current) setImageBusy(false);
    }
  };

  const renderSection = ({ item }: { item: HomeSection }) => {
    if (item.kind === "shortcuts") {
      return (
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
                <Feather name={s.icon} size={WHOLESALE_UI.actionIconSize} color={T.forest} />
              </View>
              <Text style={styles.shortcutLabel} numberOfLines={2}>
                {s.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      );
    }

    if (item.kind === "categories") {
      return (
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
              <Feather name="grid" size={16} color={T.forest} />
            </View>
            <Text style={[styles.catLabel, activeCat === "all" && styles.catLabelActive]} numberOfLines={1}>
              {t("wholesale_catAll") || "All"}
            </Text>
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
              </Pressable>
            );
          })}
          <Pressable
            style={styles.catCard}
            onPress={() => router.push("/wholesale/categories")}
            testID="wholesale-home-cat-more"
          >
            <View style={[styles.catImg, styles.catMore]}>
              <Feather name="plus" size={16} color={T.forest} />
            </View>
            <Text style={styles.catLabel} numberOfLines={1}>
              {t("wholesale_moreCategories") || "More"}
            </Text>
          </Pressable>
        </ScrollView>
      );
    }

    if (item.kind === "offers") {
      return (
        <View>
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { flex: 1 }]}>
              {t("wholesale.home.offers") || t("wholesale_deals") || "Wholesale deals"}
            </Text>
            <Pressable onPress={() => router.push("/wholesale/deals")} style={styles.viewAllHit}>
              <Text style={styles.viewAll}>{t("wholesale.home.viewAll") || t("wholesale_seeAll") || "See all"}</Text>
            </Pressable>
          </View>
          {loading ? (
            <View style={styles.skeletonGrid} testID="wholesale-home-skeleton">
              {Array.from({ length: columns * 2 }).map((_, i) => (
                <View key={i} style={[styles.skeleton, { width: cardWidth }]}>
                  <View style={styles.skeletonImage} />
                  <View style={styles.skeletonLine} />
                  <View style={[styles.skeletonLine, { width: "55%" }]} />
                </View>
              ))}
            </View>
          ) : error ? (
            <View style={styles.empty}>
              <Feather name="wifi-off" size={28} color={T.warn} />
              <Text style={styles.emptyTitle}>{error}</Text>
              <Pressable style={styles.retry} onPress={() => void load(0, false)} testID="wholesale-retry">
                <Text style={styles.retryText}>{t("wholesale.home.retry") || t("retry") || "Try again"}</Text>
              </Pressable>
            </View>
          ) : products.length === 0 ? (
            <View style={styles.empty} testID="wholesale-empty">
              <Feather name="package" size={28} color={T.accent} />
              <Text style={styles.emptyTitle}>
                {t("wholesale.home.emptyProducts") || t("wholesale_emptyTitle") || "No wholesale products nearby"}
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
                <Feather name="plus" size={14} color={T.white} />
                <Text style={styles.primaryText}>{t("wholesale.home.add") || t("wholesale_addProduct") || "Add"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.grid} testID="wholesale-product-grid">
              {products.map((p) => (
                <MemoWholesaleProductCard
                  key={p.id}
                  product={p}
                  compact
                  layout="home"
                  width={cardWidth}
                  favoritedInitially={favoriteIds.has(p.id)}
                />
              ))}
            </View>
          )}
        </View>
      );
    }

    if (item.kind === "more") {
      return (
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
      );
    }

    return (
      <View style={{ marginTop: WHOLESALE_UI.sectionSpacing }} testID="alibaba-manufacturer-feed">
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { flex: 1 }]}>
            {t("wholesale.home.recommendedSuppliers") || t("wholesale_manufacturersForYou") || "Recommended suppliers"}
          </Text>
          <Pressable onPress={() => router.push("/wholesale/warehouses" as any)} style={styles.viewAllHit}>
            <Text style={styles.viewAll}>{t("wholesale.home.viewAll") || t("wholesale_seeAll") || "See all"}</Text>
          </Pressable>
        </View>
        {makers.length === 0 ? (
          <Text style={styles.emptyBody}>{t("wholesale.home.emptySuppliers") || ""}</Text>
        ) : (
          makers.map((m) => <AlibabaManufacturerCard key={m.sellerId} item={m} />)
        )}
      </View>
    );
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        scroll={false}
        showHeaderSell={false}
        headerRight={
          <Pressable
            testID="wholesale-sell-cta"
            accessibilityRole="button"
            accessibilityLabel={t("wholesale.home.add") || "Add"}
            hitSlop={6}
            onPress={() => router.push("/wholesale/seller/new")}
            style={styles.addProductBtn}
          >
            <Text numberOfLines={1} style={styles.addProductText}>
              + {t("wholesale.home.add") || "Add"}
            </Text>
          </Pressable>
        }
      >
        <View style={styles.chrome}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.modeTabs}
            testID="alibaba-mode-tabs"
          >
            {modeTabs.map((tab) => (
              <Pressable
                key={tab.href + tab.label}
                onPress={() => router.push(tab.href as any)}
                style={styles.modeTab}
              >
                <Text style={[styles.modeTabText, tab.on && styles.modeTabOn]}>{tab.label}</Text>
                {tab.on ? <View style={styles.modeUnderline} /> : null}
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.searchRow} testID="alibaba-sticky-search">
            <View style={styles.searchWrap}>
              <Pressable
                onPress={() => void onImageSearch()}
                accessibilityRole="button"
                accessibilityLabel="Image search"
                hitSlop={8}
                style={styles.iconHit}
                testID="wholesale-image-search"
              >
                {imageBusy ? (
                  <ActivityIndicator size="small" color={T.forest} />
                ) : (
                  <Feather name="camera" size={18} color={T.muted} />
                )}
              </Pressable>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={
                  t("wholesale.home.searchPlaceholder")
                  || t("wholesale_searchProductsOrSuppliers")
                  || "Search products or suppliers"
                }
                placeholderTextColor={T.muted}
                style={styles.search}
                returnKeyType="search"
                testID="wholesale-search-input"
              />
              {q.length > 0 ? (
                <Pressable
                  onPress={() => setQ("")}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                  style={styles.iconHit}
                  testID="wholesale-search-clear"
                >
                  <Feather name="x" size={16} color={T.muted} />
                </Pressable>
              ) : null}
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

        <FlatList
          ref={listRef}
          data={sections}
          keyExtractor={(item) => item.key}
          renderItem={renderSection}
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
          onScroll={(e) => {
            wholesaleHomeScrollOffset = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          onContentSizeChange={() => {
            if (!restoredScroll.current && wholesaleHomeScrollOffset > 0) {
              restoredScroll.current = true;
              listRef.current?.scrollToOffset({ offset: wholesaleHomeScrollOffset, animated: false });
            }
          }}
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
        />
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  chrome: {
    backgroundColor: T.mintSoft,
    paddingHorizontal: WHOLESALE_UI.horizontalPadding,
    paddingTop: 8,
  },
  content: {
    paddingHorizontal: WHOLESALE_UI.horizontalPadding,
    paddingBottom: WHOLESALE_UI.bottomNavigationHeight + 16,
  },
  addProductBtn: {
    minHeight: WHOLESALE_UI.touchTargetMin,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: T.white,
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
  },
  addProductText: { color: T.forest, fontSize: 13, fontWeight: "800" },
  modeTabs: { flexDirection: "row", gap: 16, paddingBottom: 8, alignItems: "center" },
  modeTab: { paddingBottom: 4, minHeight: 32, justifyContent: "center" },
  modeTabText: { fontSize: 14, fontWeight: "600", color: T.muted },
  modeTabOn: { fontWeight: "800", color: T.ink },
  modeUnderline: {
    marginTop: 4,
    alignSelf: "center",
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: T.forest,
  },
  shortcutRow: { gap: 8, paddingTop: 4, paddingBottom: WHOLESALE_UI.sectionSpacing },
  shortcut: {
    minWidth: 64,
    minHeight: WHOLESALE_UI.touchTargetMin,
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 4,
  },
  shortcutIcon: {
    width: WHOLESALE_UI.actionButtonSize,
    height: WHOLESALE_UI.actionButtonSize,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutLabel: { fontSize: 11, fontWeight: "700", color: T.ink, textAlign: "center", maxWidth: 72 },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 4 },
  searchWrap: {
    flex: 1,
    height: WHOLESALE_UI.searchHeight,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E5E5E5",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 6,
  },
  iconHit: {
    minWidth: 32,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  search: { flex: 1, fontSize: 14, color: T.ink, paddingVertical: 0 },
  filterBtn: {
    width: WHOLESALE_UI.searchHeight,
    height: WHOLESALE_UI.searchHeight,
    borderRadius: 12,
    backgroundColor: T.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitle: { fontSize: WHOLESALE_UI.sectionTitleFontSize, fontWeight: "800", color: T.ink },
  viewAllHit: { minHeight: 32, justifyContent: "center" },
  viewAll: { fontSize: 12, fontWeight: "700", color: T.forest },
  catRow: { gap: 10, paddingBottom: WHOLESALE_UI.sectionSpacing },
  catCard: { width: 64, alignItems: "center", minHeight: WHOLESALE_UI.touchTargetMin },
  catImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.mint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  catImgActive: { borderColor: T.forest, borderWidth: 2 },
  catAll: { alignItems: "center", justifyContent: "center", backgroundColor: T.mint },
  catMore: { alignItems: "center", justifyContent: "center", backgroundColor: T.mint },
  catLabel: {
    textAlign: "center",
    marginTop: 4,
    fontSize: 11,
    fontWeight: "700",
    color: T.ink,
  },
  catLabelActive: { color: T.forest },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: WHOLESALE_UI.cardGap },
  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: WHOLESALE_UI.cardGap },
  skeleton: {
    borderRadius: WHOLESALE_UI.cardRadius,
    backgroundColor: T.white,
    overflow: "hidden",
    paddingBottom: 10,
  },
  skeletonImage: {
    width: "100%",
    aspectRatio: WHOLESALE_UI.imageAspectRatio,
    backgroundColor: "#ECECEC",
  },
  skeletonLine: {
    height: 10,
    marginTop: 8,
    marginHorizontal: 8,
    borderRadius: 4,
    backgroundColor: "#ECECEC",
  },
  empty: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 16,
    backgroundColor: T.white,
    borderRadius: WHOLESALE_UI.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", lineHeight: 18 },
  primary: {
    marginTop: 6,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: T.forest,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  primaryText: { fontSize: 13, fontWeight: "800", color: T.white },
  retry: {
    minHeight: 40,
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
    minHeight: 40,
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
