import { catalogText } from "../../../../lib/wholesale/catalog";
import { CountryPicker } from "@/components/wholesale/CountryPicker";
import { warehouseCountryCatalog } from "@/lib/warehouseCountries";
import { Feather } from "@expo/vector-icons";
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
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { MemoWholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { pickFromGallery } from "@/lib/nativePhotoPicker";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { visualSearchImage } from "@/lib/visualSearchApi";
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
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleTaxonomy";
import { WHOLESALE_COLORS, wholesaleTheme as T } from "@/lib/wholesaleTheme";

const categoryIcons: Record<string, React.ComponentProps<typeof Feather>["name"]> = {
  all: "grid",
  "food-beverages": "coffee",
  "agriculture-fresh": "sun",
  "clothing-footwear": "shopping-bag",
  "beauty-personal-care": "droplet",
  "electronics-accessories": "smartphone",
  "household-cleaning": "home",
  "construction-hardware": "tool",
  "automotive-parts": "truck",
  "industrial-equipment": "settings",
  "packaging-supplies": "box",
  "office-school": "book",
  "health-medical": "heart",
  "restaurant-supplies": "shopping-bag",
};

const PAGE_SIZE = 20;

/** Survives product/supplier navigation so the home list can restore its offset. */
let wholesaleHomeScrollOffset = 0;

export default function WholesaleCatalogScreen() {
  const { token, user } = useAuth();
  const { country, isReady, setCountry } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const { t, lang } = useLanguage();
  const copy = catalogText(lang);
  const countries = useMemo(() => warehouseCountryCatalog(t), [t]);
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  const [activeCat, setActiveCat] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [pagination, setPagination] = useState<WholesalePagination | null>(null);
  const [favoriteError, setFavoriteError] = useState(false);
  const [favoriteRetry, setFavoriteRetry] = useState(0);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [imageBusy, setImageBusy] = useState(false);
  const [listWidth, setListWidth] = useState(0);
  const marketplaceCountry = browse.allCountries
    ? ""
    : (browse.country || user?.country || country || "Haiti");
  const { width, fontScale } = useWindowDimensions();
  const containerWidth = listWidth > 0 ? listWidth : width;
  const columns = wholesaleHomeColumns(containerWidth / Math.max(1, fontScale / 1.2));
  const cardWidth = getWholesaleCardWidth(containerWidth, columns);
  const request = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  const loadingMoreRef = useRef(false);
  const listRef = useRef<FlatList<WholesaleProduct>>(null);
  const alive = useRef(true);
  const restoredScroll = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current += 1;
      activeRequest.current?.abort();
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
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setPagination(null);
      }
      setError(null);
      try {
        let cursor = offset;
        let pageProducts: WholesaleProduct[] = [];
        let pageMeta: WholesalePagination | null = null;
        // Skip empty intermediate pages after client-side visibility filtering.
        while (!controller.signal.aborted) {
          const page = await fetchWholesaleProductsPage(
            {
              q: q.trim() || undefined,
              category: activeCat !== "all" ? activeCat : undefined,
              country: browse.allCountries ? undefined : marketplaceCountry,
              limit: PAGE_SIZE,
              offset: cursor,
            },
            { token: token ?? null, signal: controller.signal },
          );
          if (id !== request.current || !alive.current) return;
          pageMeta = page.pagination;
          const next = page.pagination.offset + page.pagination.limit;
          const more = page.pagination.hasMore && Number.isSafeInteger(next) && next > cursor;
          pageProducts = page.products;
          cursor = next;
          if (!pageProducts.length && more) continue;
          break;
        }
        if (id !== request.current || !alive.current) return;
        setProducts((previous) => {
          const combined = append ? [...previous, ...pageProducts] : pageProducts;
          return Array.from(new Map(combined.map((product) => [product.id, product])).values());
        });
        if (pageMeta) {
          setPagination({
            ...pageMeta,
            offset: cursor - pageMeta.limit,
            hasMore: pageMeta.hasMore && cursor > offset,
          });
        }
      } catch {
        if (id !== request.current || !alive.current) return;
        setError(t("wholesale_connectionRetry"));
        if (!append) setProducts([]);
      } finally {
        if (id !== request.current || !alive.current) return;
        activeRequest.current = null;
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
    const timer = setTimeout(() => void load(0, false), q.trim() ? 300 : 0);
    return () => {
      clearTimeout(timer);
      request.current += 1;
      activeRequest.current?.abort();
    };
  }, [load, q, activeCat]);

  useEffect(() => {
    setFavoriteError(false);
    setFavoriteIds(new Set());
    if (!token) {
      return;
    }
    let cancelled = false;
    void fetchFavorites({ token, limit: 100 })
      .then((res) => {
        if (cancelled || !alive.current) return;
        setFavoriteIds(new Set(res.products.map((p) => p.id).filter(Boolean)));
      })
      .catch(() => { if (!cancelled && alive.current) setFavoriteError(true); });
    return () => {
      cancelled = true;
    };
  }, [token, favoriteRetry]);

  const openWholesaleSearch = useCallback(() => {
    router.push({
      pathname: "/wholesale/search",
      params: {
        q: q.trim(),
        category: activeCat !== "all" ? activeCat : "",
      },
    } as any);
  }, [router, q, activeCat]);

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

  const handleLoadMore = useCallback(async () => {
    if (
      loading
      || loadingMore
      || loadingMoreRef.current
      || refreshing
      || error
      || !pagination?.hasMore
    ) {
      return;
    }
    loadingMoreRef.current = true;
    try {
      const nextOffset = pagination.offset + pagination.limit;
      await load(nextOffset, true);
    } finally {
      loadingMoreRef.current = false;
    }
  }, [loading, loadingMore, refreshing, error, pagination, load]);

  const modeTabs = useMemo(
    () =>
      [
        {
          key: "products",
          label: t("wholesale.home.products") || t("wholesale_products") || "Products",
          href: "/wholesale",
          on: true,
        },
        {
          key: "suppliers",
          label: t("wholesale.home.suppliers") || "Suppliers",
          href: "/wholesale/warehouses",
          on: false,
        },
        {
          key: "countries",
          label: t("wholesale.home.global") || "Global",
          href: "/wholesale/map",
          on: false,
        },
      ] as const,
    [t],
  );

  const categories = useMemo(
    () => [
      { slug: "all", label: t("wholesale_catAll") || "All" },
      ...WHOLESALE_CATEGORIES.map((c) => ({ slug: c.slug, label: c.name })),
    ],
    [t],
  );

  const renderListHeader = () => (
    <View>
      {(searchOpen || q.length > 0) && (
        <View style={styles.searchContainer} testID="alibaba-sticky-search">
          <View style={styles.searchInputContainer}>
            <Feather name="search" size={19} color="#667085" />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={
                copy("search")
              }
              placeholderTextColor="#667085"
              style={styles.searchInput}
              returnKeyType="search"
              onSubmitEditing={openWholesaleSearch}
              testID="wholesale-search-input"
            />
            {q.length > 0 ? (
              <Pressable
                onPress={() => setQ("")}
                hitSlop={8}
                accessibilityLabel={copy("clear")}
                testID="wholesale-search-clear"
              >
                <Feather name="x" size={16} color="#667085" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => void onImageSearch()}
              hitSlop={8}
              accessibilityLabel={copy("camera")}
              testID="wholesale-image-search"
            >
              {imageBusy ? (
                <ActivityIndicator size="small" color={WHOLESALE_COLORS.primary} />
              ) : (
                <Feather name="camera" size={20} color={WHOLESALE_COLORS.primary} />
              )}
            </Pressable>
          </View>
          <Pressable
            hitSlop={1}
            style={styles.filterButton}
            onPress={openWholesaleSearch}
            accessibilityLabel={t("wholesale_filters") || "Filters"}
            testID="wholesale-filter-btn"
          >
            <Feather name="sliders" size={20} color={WHOLESALE_COLORS.primary} />
          </Pressable>
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.modeTabs}
        testID="alibaba-mode-tabs"
      >
        {modeTabs.map((tab) => (
          <Pressable
            key={tab.key}
            onPress={() => { if (!tab.on) router.navigate(tab.href as any); }}
            style={styles.modeTab}
            accessibilityRole="button"
          >
            <Text style={[styles.modeTabText, tab.on && styles.modeTabOn]}>{tab.label}</Text>
            {tab.on ? <View style={styles.modeUnderline} /> : null}
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy("search")}
          accessibilityState={{ expanded: searchOpen || q.length > 0 }}
          onPress={() => {
            if (q) openWholesaleSearch();
            else setSearchOpen((open) => !open);
          }}
          style={styles.searchToggle}
        >
          <Feather name="search" size={17} color={WHOLESALE_COLORS.primary} />
        </Pressable>
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRow}
        testID="wholesale-home-categories"
      >
        {browse.staffBrowse && (
          <CountryPicker
            compact
            countries={countries}
            value={marketplaceCountry}
            onChange={(value) => void setCountry(value)}
            orange={WHOLESALE_COLORS.primary}
            t={t}
          />
        )}
        {categories.map((category) => {
          const selected = activeCat === category.slug;
          return (
            <Pressable
              key={category.slug}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setActiveCat(category.slug)}
              style={[styles.categoryChip, selected && styles.categoryChipActive]}
              testID={`wholesale-home-cat-${category.slug}`}
            >
              {category.slug !== "all" && category.slug !== "food-beverages" && (
                <Feather
                  name={categoryIcons[category.slug] || "box"}
                  color={selected ? "#fff" : "#006047"}
                  size={16}
                />
              )}
              <Text numberOfLines={1} style={[styles.categoryText, selected && styles.categoryTextActive]}>
                {copy(category.slug)}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          style={styles.categoryChip}
          onPress={() => router.push("/wholesale/categories")}
          testID="wholesale-home-cat-more"
        >
          <Text style={styles.categoryText}>{t("wholesale_moreCategories") || "More"}</Text>
        </Pressable>
      </ScrollView>

      {favoriteError ? (
        <Pressable
          accessibilityRole="button"
          style={styles.retry}
          onPress={() => setFavoriteRetry((n) => n + 1)}
        >
          <Text style={styles.retryText}>
            {t("wholesale_favoritesLoadError")} · {t("wholesale_retry")}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>
          {t("wholesale.home.offers") || copy("offers")}
        </Text>
        <Pressable onPress={openWholesaleSearch} style={styles.viewAllHit} testID="wholesale-offers-filters">
          <Feather name="sliders" size={15} color={WHOLESALE_COLORS.primary} />
          <Text style={styles.viewAll}>{copy("filters")}</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderEmptyState = () => {
    if (loading) {
      return (
        <View style={styles.skeletonGrid} testID="wholesale-home-skeleton">
          {Array.from({ length: columns * 2 }).map((_, i) => (
            <View key={i} style={[styles.skeleton, { width: cardWidth }]}>
              <View style={styles.skeletonImage} />
              <View style={styles.skeletonLine} />
              <View style={[styles.skeletonLine, { width: "55%" }]} />
            </View>
          ))}
        </View>
      );
    }
    if (error) {
      return (
        <View style={styles.empty} testID="wholesale-error">
          <Feather name="wifi-off" size={28} color={T.warn} />
          <Text style={styles.emptyTitle}>
            {t("wholesale_loadError") || "Could not load products."}
          </Text>
          <Text style={styles.emptyBody}>{error}</Text>
          <Pressable style={styles.retry} onPress={() => void load(0, false)} testID="wholesale-retry">
            <Text style={styles.retryText}>{t("wholesale.home.retry") || t("retry") || "Try again"}</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.empty} testID="wholesale-empty">
        <Feather name="package" size={28} color={WHOLESALE_COLORS.primary} />
        <Text style={styles.emptyTitle}>
          {q.trim() || activeCat !== "all"
            ? (t("wholesale_noSearchMatches") || "No products match your search.")
            : (t("wholesale.home.emptyProducts") || "No wholesale products nearby")}
        </Text>
        {(q.trim() || activeCat !== "all") ? (
          <Pressable
            style={styles.retry}
            onPress={() => {
              setQ("");
              setActiveCat("all");
            }}
            testID="wholesale-reset-filters"
          >
            <Text style={styles.retryText}>
              {t("wholesale_resetFilters") || "Reset filters"}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const renderListFooter = () => {
    if (!loadingMore) return <View style={{ height: 12 }} />;
    return (
      <View style={styles.footerLoading} testID="wholesale-load-more">
        <ActivityIndicator color={WHOLESALE_COLORS.primary} />
      </View>
    );
  };

  return (
    <WholesaleGate>
      <WholesaleShell scroll={false} showHeaderSell={false}>
        <FlatList
          key={`wholesale-grid-${columns}`}
          ref={listRef}
          data={loading || error ? [] : products}
          numColumns={columns}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <MemoWholesaleProductCard
              product={item}
              width={cardWidth}
              layout="home"
              compact
              favoritedInitially={favoriteIds.has(item.id)}
            />
          )}
          columnWrapperStyle={
            columns > 1 ? { gap: WHOLESALE_UI.cardGap } : undefined
          }
          contentContainerStyle={styles.content}
          ItemSeparatorComponent={() => <View style={{ height: WHOLESALE_UI.cardGap }} />}
          ListHeaderComponent={renderListHeader()}
          ListEmptyComponent={renderEmptyState()}
          ListFooterComponent={renderListFooter}
          onEndReached={() => void handleLoadMore()}
          onEndReachedThreshold={0.5}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={false}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
          onScroll={(e) => {
            wholesaleHomeScrollOffset = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          onContentSizeChange={() => {
            if (!loading && !error && !restoredScroll.current && wholesaleHomeScrollOffset > 0) {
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
              tintColor={WHOLESALE_COLORS.primary}
            />
          }
          testID="wholesale-home-scroll"
          style={{ flex: 1, backgroundColor: WHOLESALE_COLORS.softBackground }}
        />
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: WHOLESALE_UI.horizontalPadding,
    paddingBottom: 20,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  searchInputContainer: {
    flex: 1,
    minHeight: WHOLESALE_UI.searchHeight,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: WHOLESALE_COLORS.white,
    borderRadius: 16,
    paddingHorizontal: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: WHOLESALE_COLORS.text,
    paddingVertical: 0,
  },
  filterButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: WHOLESALE_COLORS.white,
  },
  searchToggle: { marginLeft: "auto", width: 38, minHeight: 44, alignItems: "center", justifyContent: "center" },
  modeTabs: {
    flexGrow: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WHOLESALE_COLORS.border,
    flexDirection: "row",
    gap: 20,
    paddingBottom: 2,
    alignItems: "center",
  },
  modeTab: {
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 2,
  },
  modeTabText: {
    fontSize: 15,
    fontWeight: "500",
    color: WHOLESALE_COLORS.secondaryText,
  },
  modeTabOn: {
    color: WHOLESALE_COLORS.primary,
    fontWeight: "700",
  },
  modeUnderline: {
    marginTop: 6,
    height: 3,
    width: "100%",
    borderRadius: 2,
    backgroundColor: WHOLESALE_COLORS.primary,
  },
  categoryRow: {
    paddingVertical: 8,
    alignItems: "center",
    gap: 6,
  },
  categoryChip: {
    flexDirection:"row",
    gap:6,
    paddingHorizontal: 10,
    minHeight: 34,
    borderRadius: 18,
    backgroundColor: WHOLESALE_COLORS.white,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryChipActive: {
    backgroundColor: WHOLESALE_COLORS.primary,
    borderColor: WHOLESALE_COLORS.primary,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: "500",
    color: "#344054",
  },
  categoryTextActive: {
    color: WHOLESALE_COLORS.white,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 5,
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: "800",
    color: WHOLESALE_COLORS.text,
  },
  viewAllHit: { minHeight: 32, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 22, backgroundColor: WHOLESALE_COLORS.mint },
  viewAll: { color: WHOLESALE_COLORS.primary, fontWeight: "700", fontSize: 13 },
  skeletonGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: WHOLESALE_UI.cardGap,
  },
  skeleton: {
    backgroundColor: WHOLESALE_COLORS.white,
    borderRadius: WHOLESALE_UI.cardRadius,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    overflow: "hidden",
    paddingBottom: 10,
  },
  skeletonImage: {
    width: "100%",
    aspectRatio: 1.38,
    backgroundColor: WHOLESALE_COLORS.softBackground,
  },
  skeletonLine: {
    marginTop: 8,
    marginHorizontal: 10,
    height: 10,
    borderRadius: 4,
    backgroundColor: WHOLESALE_COLORS.softBackground,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: WHOLESALE_COLORS.text,
    textAlign: "center",
  },
  emptyBody: {
    fontSize: 13,
    color: WHOLESALE_COLORS.secondaryText,
    textAlign: "center",
  },
  retry: {
    marginTop: 8,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: WHOLESALE_COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: WHOLESALE_COLORS.white, fontWeight: "700", fontSize: 13 },
  footerLoading: { paddingVertical: 16, alignItems: "center" },
});
