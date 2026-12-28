/**
 * Categories / Search tab — uses fetchGlobalSearch when q length >= 2.
 * Restores query / filters / scroll when returning from a product detail.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { ListingCard } from "@/components/ListingCard";
import { SearchBar } from "@/components/SearchBar";
import { SkeletonCard } from "@/components/SkeletonCard";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchCategories, fetchListings, recordHomeSearch, type Listing } from "@/lib/api";
import { getGridMetrics } from "@/lib/getGridMetrics";
import {
  fetchGlobalSearch,
  moduleLabel,
  nativeRouteForHit,
  type GlobalSearchHit,
} from "@/lib/globalSearchApi";
import {
  peekSearchBrowseState,
  saveSearchBrowseState,
} from "@/lib/searchBrowseState";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";
import {
  appendUniqueCatalogRows,
  assertCatalogPage,
  buildCatalogListingParams,
  catalogErrorMessage,
  createCatalogRequestSlot,
  normalizeCatalogCategory,
  type CatalogSelection,
} from "@/lib/searchCatalog";

type Category = { id: number | string; name: string; slug: string; icon?: string };
type SearchSelection = CatalogSelection & { token: string | null | undefined };
type BrowseResult = {
  selection: SearchSelection;
  status: "loading" | "ready" | "error";
  listings: Listing[];
  hits: GlobalSearchHit[];
  page: number;
  totalPages: number;
  updatedAt?: number;
  error?: string;
  loadingMore?: boolean;
  moreError?: string;
};

const FOREST = colors.flexaGreen;
const MINT = colors.flexaEmeraldLight;

function parseCategories(value: unknown): Category[] {
  const rows = Array.isArray(value) ? value : (value as { categories?: unknown })?.categories;
  if (!Array.isArray(rows)) throw new Error("Categories failed");
  const seen = new Set<string>();
  return rows.filter((row): row is Category => {
    if (!row || typeof row.name !== "string" || typeof row.slug !== "string" || row.id == null) return false;
    const slug = normalizeCatalogCategory(row.slug);
    if (!slug || seen.has(slug)) return false;
    seen.add(slug);
    return true;
  });
}

export default function CategoriesTab() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string; q?: string; boosted?: string; browseIntent?: string }>();
  const { token } = useAuth();
  const { country, isAllCountries, isReady } = useMarketplace();
  const { width: windowWidth } = useWindowDimensions();
  const gridMetrics = getGridMetrics(windowWidth);
  const categoryColumns = gridMetrics.columns;
  const categoryCardWidth =
    Math.floor(
      ((windowWidth - 24 - gridMetrics.gap * (categoryColumns - 1)) / categoryColumns) * 100,
    ) / 100;
  const { t } = useLanguage();

  // Restore only on a real mount, not on every filter-dependent effect cleanup.
  const [restored] = useState(() => peekSearchBrowseState());
  const hasRouteIntent = params.category !== undefined || params.q !== undefined || params.boosted !== undefined || params.browseIntent !== undefined;
  const [query, setQuery] = useState(hasRouteIntent ? String(params.q ?? "") : restored?.query ?? "");
  const [searchQuery, setSearchQuery] = useState(query.trim());
  const [category, setCategory] = useState<string | null>(
    normalizeCatalogCategory(hasRouteIntent ? String(params.category ?? "") : restored?.category),
  );
  const [boostedOnly, setBoostedOnly] = useState(
    hasRouteIntent ? params.boosted === "true" : restored?.boostedOnly === true,
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [focused, setFocused] = useState(false);
  const [focusEpoch, setFocusEpoch] = useState(0);
  const focusedRef = useRef(false);
  const [listingSlot] = useState(() => createCatalogRequestSlot());
  const [categorySlot] = useState(() => createCatalogRequestSlot());
  const [browse, setBrowse] = useState<BrowseResult | null>(null);
  const browseRef = useRef<BrowseResult | null>(null);
  const publish = useCallback((next: BrowseResult) => {
    browseRef.current = next;
    setBrowse(next);
  }, []);
  const listRef = useRef<FlatList<any>>(null);
  const scrollOffsetRef = useRef(hasRouteIntent ? 0 : restored?.scrollOffset ?? 0);
  const pendingRestoreScroll = useRef(scrollOffsetRef.current);

  const latestFilters = useRef({ query, category, boostedOnly });
  useLayoutEffect(() => {
    latestFilters.current = { query, category, boostedOnly };
  }, [query, category, boostedOnly]);
  const persistBrowseState = useCallback(() => {
    saveSearchBrowseState({
      ...latestFilters.current,
      scrollOffset: scrollOffsetRef.current,
    });
  }, []);

  /** Keep the real focus subscription stable; editing filters cannot re-run its cleanup. */
  const [activeProductVideoId, setActiveProductVideoId] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    setFocused(true);
    // Even a blur/refocus batched into one React render must restart cancelled work.
    setFocusEpoch((n) => n + 1);
    return () => {
      focusedRef.current = false;
      listingSlot.cancel();
      categorySlot.cancel();
      persistBrowseState();
      setActiveProductVideoId(null);
      setFocused(false);
    };
  }, [categorySlot, listingSlot, persistBrowseState]));

  const onViewableProductsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item?: Listing; isViewable?: boolean }> }) => {
      if (!focusedRef.current) return;
      const videoRows = viewableItems.filter(
        (row) => row?.isViewable && row.item?.id != null && !!row.item.listingVideoUrl,
      );
      setActiveProductVideoId((prev) => {
        if (prev != null && videoRows.some((row) => Number(row.item!.id) === prev)) return prev;
        const next = videoRows.length ? Number(videoRows[0]!.item!.id) : null;
        return prev === next ? prev : next;
      });
    },
  ).current;
  const productViewabilityConfig = useRef({
    itemVisiblePercentThreshold: 60,
    minimumViewTime: 120,
  }).current;

  const resetScroll = useCallback(() => {
    pendingRestoreScroll.current = 0;
    scrollOffsetRef.current = 0;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const selectCategory = useCallback((slug: string | null) => {
    // A specific category keeps the current keyword/Boosted filter but
    // switches out of cross-module search into the Market catalog.
    // All clears every filter so it shows the complete eligible local catalog.
    const next = normalizeCatalogCategory(slug);
    setCategory(next);
    if (!next) {
      setQuery("");
      setSearchQuery("");
      setBoostedOnly(false);
    } else {
      setSearchQuery(latestFilters.current.query.trim());
    }
    resetScroll();
  }, [resetScroll]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  // A new Home/deep-link intent replaces stale filters, but ordinary tab focus
  // does not reapply old navigation params or overwrite in-progress selections.
  const routeIntent = JSON.stringify([params.category, params.q, params.boosted, params.browseIntent]);
  const lastRouteIntent = useRef(routeIntent);
  useEffect(() => {
    if (lastRouteIntent.current === routeIntent) return;
    lastRouteIntent.current = routeIntent;
    if (!hasRouteIntent) return;
    setCategory(normalizeCatalogCategory(String(params.category ?? "")));
    setQuery(String(params.q ?? ""));
    setSearchQuery(String(params.q ?? "").trim());
    setBoostedOnly(params.boosted === "true");
    resetScroll();
  }, [hasRouteIntent, params.category, params.q, params.boosted, routeIntent, resetScroll]);

  const selection = useMemo<SearchSelection>(() => ({
    country,
    allCountries: isAllCountries,
    category,
    query: searchQuery,
    boostedOnly,
    token,
  }), [country, isAllCountries, category, searchQuery, boostedOnly, token]);
  const latestSelection = useRef(selection);
  useLayoutEffect(() => {
    latestSelection.current = selection;
  }, [selection]);
  const q = selection.query.trim();
  const usingGlobal = q.length >= 2 && !selection.category && !selection.boostedOnly;

  const loadCategories = useCallback(async () => {
    if (!focusedRef.current) return;
    const request = categorySlot.start();
    setCategoriesLoading(true);
    setCategoryError(null);
    try {
      const cats = await request.run((signal) => fetchCategories({ token, signal }));
      if (request.isCurrent()) setCategories(parseCategories(cats));
    } catch (error) {
      if (request.isCurrent()) setCategoryError(catalogErrorMessage(error));
    } finally {
      if (request.isCurrent()) setCategoriesLoading(false);
      request.finish();
    }
  }, [categorySlot, token]);

  useEffect(() => {
    if (!focused) return;
    void loadCategories();
    return () => categorySlot.cancel();
  }, [focused, focusEpoch, loadCategories, categorySlot]);

  const load = useCallback(async () => {
    if (!focusedRef.current || !isReady) return;
    const request = listingSlot.start();
    const current = () => request.isCurrent() && latestSelection.current === selection && focusedRef.current;
    const initial: BrowseResult = {
      selection, status: "loading", listings: [], hits: [], page: 0, totalPages: 0,
    };
    publish(initial);
    setActiveProductVideoId(null);
    try {
      if (usingGlobal) {
        const global = await request.run((signal) => fetchGlobalSearch(
          { q, country: selection.allCountries ? undefined : selection.country, limit: 40 },
          { token: selection.token, signal },
        ));
        if (global.error) throw new Error(global.error);
        if (current()) publish({ ...initial, status: "ready", hits: global.results, updatedAt: Date.now() });
      } else {
        const page1 = assertCatalogPage(await request.run((signal) => fetchListings(
          buildCatalogListingParams(selection, 1),
          { token: selection.token, signal },
        )), 1);
        if (current()) publish({
          ...initial,
          status: "ready",
          listings: appendUniqueCatalogRows([], page1.listings ?? []),
          page: page1.page,
          totalPages: page1.totalPages,
          updatedAt: Date.now(),
        });
      }
    } catch (error) {
      if (current()) publish({ ...initial, status: "error", error: catalogErrorMessage(error) });
    } finally {
      request.finish();
    }
  }, [isReady, listingSlot, publish, q, selection, usingGlobal]);

  useEffect(() => {
    if (!focused || !isReady) return;
    const existing = browseRef.current;
    // Returning from detail/Home with a completed page preserves rows/scroll.
    // An interrupted initial load, changed market/account or filter reloads.
    if (existing?.selection !== selection || existing.status !== "ready") {
      void load();
    } else if (Date.now() - (existing.updatedAt ?? 0) >= 60_000) {
      pendingRestoreScroll.current = scrollOffsetRef.current;
      void load();
    } else if (existing.loadingMore) {
      publish({ ...existing, loadingMore: false });
    }
    return () => listingSlot.cancel();
  }, [focused, focusEpoch, isReady, listingSlot, load, publish, selection]);

  const loadMore = useCallback(async (retry = false) => {
    const page = browseRef.current;
    if (!focusedRef.current || !isReady || usingGlobal || listingSlot.isBusy() ||
      !page || page.selection !== selection || page.status !== "ready" ||
      page.page >= page.totalPages || (page.moreError && !retry)) return;
    const request = listingSlot.start();
    const current = () => request.isCurrent() && latestSelection.current === selection && focusedRef.current;
    publish({ ...page, loadingMore: true, moreError: undefined });
    try {
      const next = assertCatalogPage(await request.run((signal) => fetchListings(
        buildCatalogListingParams(selection, page.page + 1),
        { token: selection.token, signal },
      )), page.page + 1);
      if (current()) publish({
        ...page,
        listings: appendUniqueCatalogRows(page.listings, next.listings ?? []),
        page: next.page,
        totalPages: next.totalPages,
        loadingMore: false,
        moreError: undefined,
      });
    } catch (error) {
      if (current()) publish({ ...page, loadingMore: false, moreError: catalogErrorMessage(error) });
    } finally {
      request.finish();
    }
  }, [isReady, listingSlot, publish, selection, usingGlobal]);

  const visibleBrowse = isReady && browse?.selection === selection ? browse : null;
  const loading = !visibleBrowse || visibleBrowse.status === "loading";
  const showResults = visibleBrowse?.status === "ready";
  const error = networkErrorLabel(visibleBrowse?.error ?? null, t);
  const listings = visibleBrowse?.listings ?? [];
  const globalHits = visibleBrowse?.hits ?? [];
  const hasMore = !!visibleBrowse && visibleBrowse.page < visibleBrowse.totalPages;

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!pendingRestoreScroll.current) scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const onContentSizeChange = useCallback((_width: number, height: number) => {
    const offset = pendingRestoreScroll.current;
    if (!showResults || !offset) return;
    pendingRestoreScroll.current = 0;
    if (height > offset) {
      listRef.current?.scrollToOffset({ offset, animated: false });
    } else {
      scrollOffsetRef.current = 0;
    }
  }, [showResults]);

  const openGlobalHit = useCallback(
    (item: GlobalSearchHit) => {
      persistBrowseState();
      router.push(nativeRouteForHit(item) as any);
    },
    [persistBrowseState, router],
  );

  const categoryTiles = [{ id: "all", name: t("allCategories"), slug: "", icon: "🛍️" }, ...categories];

  const discoveryHeader = (
    <View style={styles.discoveryBlock}>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>{country}</Text>
        <Text style={styles.heroTitle}>{t("market_categoriesTitle")}</Text>
        <Text style={styles.heroSub}>{t("market_searchPlaceholder")}</Text>
        <View style={styles.searchShell}>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            onSubmit={() => {
              if (token && query.trim().length >= 2) {
                void recordHomeSearch(token, query, category).catch(() => {});
              }
              const submitted = query.trim();
              if (submitted === searchQuery) void load();
              else setSearchQuery(submitted);
            }}
            placeholder={t("market_searchPlaceholder")}
            onCameraPress={() => router.push("/smart-scan" as any)}
          />
        </View>
      </View>

      <Text style={styles.sectionLabel}>{t("tabCategories") || t("market_categoriesTitle")}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tileRow}
      >
        {categoryTiles.map((item) => {
          const selected = (item.slug || null) === category || (!item.slug && !category);
          return (
            <Pressable
              testID="auto-search-378d1bba"
              key={item.slug || "all"}
              onPress={() => selectCategory(item.slug || null)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.tile, selected && styles.tileActive]}
            >
              <Text style={styles.tileIcon}>{item.icon || "📦"}</Text>
              <Text style={[styles.tileText, selected && styles.tileTextActive]} numberOfLines={2}>
                {item.slug === "real-estate" ? t("market.real-estate") : item.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {categoriesLoading && categories.length === 0 ? (
        <ActivityIndicator color={FOREST} testID="category-loading" />
      ) : null}
      {categoryError ? (
        <Pressable accessibilityRole="button" onPress={() => void loadCategories()} style={styles.retry} testID="category-retry">
          <Text style={styles.message}>{networkErrorLabel(categoryError, t)}</Text>
          <Text style={styles.retryText}>{t("common_retry")}</Text>
        </Pressable>
      ) : null}

      <Pressable
        testID="auto-search-23226daa"
        style={[styles.boostFilter, boostedOnly && styles.boostFilterOn]}
        onPress={() => { setBoostedOnly((v) => !v); resetScroll(); }}
      >
        <Feather name="zap" size={14} color={boostedOnly ? "#FFFFFF" : colors.flexaOrange} />
        <Text style={[styles.boostText, boostedOnly && { color: "#FFFFFF" }]}>
          {t("market_boostedFilter")}
        </Text>
      </Pressable>

      {usingGlobal ? (
        <Text style={styles.globalHint} testID="search-global-active">
          {t("market_globalSearchActive")}
        </Text>
      ) : null}

      {loading ? (
        <View style={styles.skeletonGrid}>
          <View style={[styles.row, { gap: gridMetrics.gap }]}>
            {Array.from({ length: categoryColumns }).map((_, i) => (
              <SkeletonCard key={`sk-a-${i}`} width={categoryCardWidth} />
            ))}
          </View>
          <View style={[styles.row, { gap: gridMetrics.gap }]}>
            {Array.from({ length: categoryColumns }).map((_, i) => (
              <SkeletonCard key={`sk-b-${i}`} width={categoryCardWidth} />
            ))}
          </View>
        </View>
      ) : error ? (
        <View style={styles.retry}>
          <Text style={styles.message}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} testID="search-retry">
            <Text style={styles.retryText}>{t("common_retry")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  const paginationFooter = (
    <View style={styles.pagination}>
      {visibleBrowse?.loadingMore ? (
        <ActivityIndicator color={FOREST} testID="search-loading-more" />
      ) : visibleBrowse?.moreError ? (
        <View style={styles.retry}>
          <Text style={styles.message}>{networkErrorLabel(visibleBrowse.moreError, t)}</Text>
          <Pressable accessibilityRole="button" onPress={() => void loadMore(true)} testID="search-retry-more">
            <Text style={styles.retryText}>{t("common_retry")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => void load()} testID="search-refresh-pages">
            <Text style={styles.retryText}>{t("market_catalogRefreshPages")}</Text>
          </Pressable>
        </View>
      ) : showResults && hasMore ? (
        <Pressable accessibilityRole="button" onPress={() => void loadMore()} testID="search-load-more">
          <Text style={styles.retryText}>{t("market_catalogLoadMore")}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={t("market_categoriesTitle")} showBrand={false} />
      {usingGlobal ? (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          ref={listRef}
          key="categories-global"
          data={showResults ? globalHits : []}
          keyExtractor={(item) => `${item.module}-${item.id}`}
          ListHeaderComponent={discoveryHeader}
          contentContainerStyle={styles.list}
          onScroll={onScroll}
          onScrollBeginDrag={() => { pendingRestoreScroll.current = 0; }}
          scrollEventThrottle={16}
          onContentSizeChange={onContentSizeChange}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={load} tintColor={FOREST} />
          }
          ListEmptyComponent={showResults ? <Text style={styles.message}>{t("searchNoResults")}</Text> : null}
          renderItem={({ item }) => (
            <Pressable
              style={styles.hit}
              onPress={() => openGlobalHit(item)}
              testID={`global-hit-${item.module}-${item.id}`}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.hitTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.hitMeta}>
                  {moduleLabel(item.module)}
                  {item.country ? ` · ${item.country}` : ""}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color="#94A3B8" />
            </Pressable>
          )}
          ListFooterComponent={<View style={{ height: 24 }} />}
        />
      ) : (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          ref={listRef}
          data={showResults ? listings : []}
          keyExtractor={(item) => String(item?.id ?? "")}
          numColumns={categoryColumns}
          key={`categories-grid-${categoryColumns}`}
          columnWrapperStyle={[styles.row, { gap: gridMetrics.gap }]}
          ListHeaderComponent={discoveryHeader}
          contentContainerStyle={styles.list}
          onScroll={onScroll}
          onScrollBeginDrag={() => { pendingRestoreScroll.current = 0; }}
          scrollEventThrottle={16}
          onContentSizeChange={onContentSizeChange}
          keyboardShouldPersistTaps="handled"
          viewabilityConfig={productViewabilityConfig}
          onViewableItemsChanged={onViewableProductsChanged}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={load} tintColor={FOREST} />
          }
          ListEmptyComponent={
            showResults && !hasMore ? (
              <Text style={styles.message}>
                {category || q || boostedOnly ? t("searchNoResults") : `${t("market_noProductsIn")} ${country}.`}
              </Text>
            ) : null
          }
          renderItem={({ item }) => {
            if (!item) return null;
            return (
              <ListingCard
                item={item}
                width={categoryCardWidth}
                videoActive={activeProductVideoId === item.id}
              />
            );
          }}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={paginationFooter}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  discoveryBlock: { gap: 10, paddingBottom: 6 },
  hero: {
    borderRadius: 20,
    padding: 14,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: FOREST,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  heroTitle: { fontSize: 20, fontWeight: "900", color: "#0F172A", marginTop: 2 },
  heroSub: { fontSize: 13, color: "#475569", marginTop: 4, lineHeight: 18 },
  searchShell: { marginTop: 10 },
  sectionLabel: { fontSize: 13, fontWeight: "800", color: "#334155", marginTop: 4 },
  tileRow: { gap: 10, paddingVertical: 4 },
  tile: {
    width: 80,
    minHeight: 76,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  tileActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  tileIcon: { fontSize: 22, marginBottom: 6 },
  tileText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
    textAlign: "center",
  },
  tileTextActive: { color: "#FFFFFF" },
  boostFilter: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.flexaOrange,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "#FFFFFF",
  },
  boostFilterOn: { backgroundColor: colors.flexaOrange, borderColor: colors.flexaOrange },
  boostText: { color: colors.flexaOrange, fontWeight: "700", fontSize: 12 },
  globalHint: { fontSize: 12, fontWeight: "700", color: "#0369A1" },
  skeletonGrid: { gap: 8, marginTop: 4 },
  row: { gap: 8, marginBottom: 8, flexDirection: "row" },
  list: { paddingHorizontal: 12, paddingBottom: 40, paddingTop: 4 },
  message: { textAlign: "center", color: "#64748B", marginTop: 12 },
  retry: { gap: 8, alignItems: "center" },
  retryText: { color: FOREST, fontWeight: "700", paddingVertical: 12, textAlign: "center" },
  pagination: { gap: 6, paddingVertical: 16, minHeight: 24 },
  hit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
  },
  hitTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  hitMeta: { fontSize: 12, color: "#64748B", marginTop: 2, fontWeight: "600" },
});