/**
 * Categories / Search tab — uses fetchGlobalSearch when q length >= 2.
 * Restores query / filters / scroll when returning from a product detail.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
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
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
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

type Category = { id: number | string; name: string; slug: string; icon?: string };

const FOREST = colors.flexaGreen;
const MINT = colors.flexaEmeraldLight;

export default function CategoriesTab() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string; q?: string; boosted?: string }>();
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

  const restored = peekSearchBrowseState();
  const [query, setQuery] = useState(
    params.q ? String(params.q) : restored?.query ?? "",
  );
  const debouncedQuery = useDebouncedValue(query, 350);
  const [category, setCategory] = useState<string | null>(
    params.category ? String(params.category) : restored?.category ?? null,
  );
  const [boostedOnly, setBoostedOnly] = useState(
    params.boosted === "true" || restored?.boostedOnly === true,
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [globalHits, setGlobalHits] = useState<GlobalSearchHit[]>([]);
  const [usingGlobal, setUsingGlobal] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const moreRef = useRef(false);
  const focused = useRef(false);
  const successfulBrowse = useRef<{ key: string; updatedAt: number } | null>(null);
  const latestBrowse = useRef({ query, category, boostedOnly });
  latestBrowse.current = { query, category, boostedOnly };
  const [loading, setLoading] = useState(true);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<FlatList<any>>(null);
  const scrollOffsetRef = useRef(restored?.scrollOffset ?? 0);
  const pendingRestoreScroll = useRef(restored?.scrollOffset ?? 0);
  /** Single product video autoplay target (≥60% visible) for category / search grids. */
  const [activeProductVideoId, setActiveProductVideoId] = useState<number | null>(null);
  const onViewableProductsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item?: Listing; isViewable?: boolean }> }) => {
      const videoRows = viewableItems.filter(
        (row) => row?.isViewable && row.item?.id != null && !!row.item.listingVideoUrl,
      );
      setActiveProductVideoId((prev) => {
        if (prev != null && videoRows.some((row) => Number(row.item!.id) === prev)) {
          return prev;
        }
        const next = videoRows.length ? Number(videoRows[0]!.item!.id) : null;
        return prev === next ? prev : next;
      });
    },
  ).current;
  const productViewabilityConfig = useRef({
    itemVisiblePercentThreshold: 60,
    minimumViewTime: 120,
  }).current;

  // Do not re-run focus restoration when a filter changes. The old cleanup
  // used to save stale state, immediately restore it and start a render loop.
  const persistBrowseState = useCallback(() => {
    saveSearchBrowseState({
      ...latestBrowse.current,
      scrollOffset: scrollOffsetRef.current,
    });
  }, []);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (pendingRestoreScroll.current > 0) {
      const offset = pendingRestoreScroll.current;
      pendingRestoreScroll.current = 0;
      requestAnimationFrame(() => {
        if (focused.current) listRef.current?.scrollToOffset({ offset, animated: false });
      });
    }
    return () => {
      focused.current = false;
      abortRef.current?.abort();
      persistBrowseState();
      pendingRestoreScroll.current = scrollOffsetRef.current;
      setActiveProductVideoId(null);
    };
  }, [persistBrowseState]));

  const load = useCallback(async (force = false) => {
    if (!isReady || !focused.current) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestKey = JSON.stringify([token, country, isAllCountries, debouncedQuery, category, boostedOnly]);
    if (!force && successfulBrowse.current?.key === requestKey && Date.now() - successfulBrowse.current.updatedAt < 60_000) {
      setLoadingMore(false);
      moreRef.current = false;
      return;
    }
    successfulBrowse.current = null;
    const timeout = setTimeout(() => controller.abort(), 25000);
    setLoading(true);
    setLoadingMore(false);
    setMoreError(false);
    moreRef.current = false;
    setPage(1);
    setTotalPages(1);
    setError(null);
    setListings([]);
    setGlobalHits([]);
    setActiveProductVideoId(null);
    const q = debouncedQuery.trim();
    // Global search is cross-module, whereas category/boost filters apply to
    // Market listings. Never silently ignore an active filter.
    const globalMode = q.length >= 2 && !category && !boostedOnly;
    setUsingGlobal(globalMode);
    try {
      const catsPromise = fetchCategories({ token, signal: controller.signal });
      if (globalMode) {
        const [cats, global] = await Promise.all([
          catsPromise,
          fetchGlobalSearch({ q, country: isAllCountries ? undefined : country, limit: 40 },
            { token, signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setCategories(Array.isArray(cats) ? cats : cats?.categories ?? []);
        setGlobalHits(global.results || []);
        if (global.error) setError(global.error);
        else successfulBrowse.current = { key: requestKey, updatedAt: Date.now() };
      } else {
        const [cats, first] = await Promise.all([
          catsPromise,
          fetchListings({
            country: isAllCountries ? undefined : country,
            allCountries: isAllCountries, scope: "country", catalogBrowse: true, q: q || undefined,
            category: category || undefined, boosted: boostedOnly || undefined,
            page: 1, limit: 40,
          }, { token, signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setCategories(Array.isArray(cats) ? cats : cats?.categories ?? []);
        setListings(first.listings ?? []);
        setTotalPages(first.totalPages ?? 1);
        successfulBrowse.current = { key: requestKey, updatedAt: Date.now() };
      }
    } catch (e) {
      if (abortRef.current !== controller || !focused.current) return;
      setError(e instanceof Error && !controller.signal.aborted ? e.message : t("market_searchFailed"));
    } finally {
      clearTimeout(timeout);
      if (abortRef.current === controller && focused.current) setLoading(false);
    }
  }, [boostedOnly, category, country, debouncedQuery, isAllCountries, isReady, token, t]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [load]));

  useEffect(() => {
    if (params.category !== undefined) setCategory(String(params.category) || null);
    if (params.q !== undefined) setQuery(String(params.q));
    if (params.boosted !== undefined) setBoostedOnly(params.boosted === "true");
  }, [params.boosted, params.category, params.q]);

  const loadMore = useCallback(async () => {
    if (!focused.current || loading || usingGlobal || error || moreRef.current || page >= totalPages) return;
    const controller = abortRef.current;
    if (!controller || controller.signal.aborted) return;
    moreRef.current = true;
    setLoadingMore(true);
    setMoreError(false);
    try {
      const next = await fetchListings({
        country: isAllCountries ? undefined : country, allCountries: isAllCountries, scope: "country", catalogBrowse: true,
        q: debouncedQuery.trim() || undefined, category: category || undefined,
        boosted: boostedOnly || undefined, page: page + 1, limit: 40,
      }, { token, signal: controller.signal });
      if (controller.signal.aborted || abortRef.current !== controller) return;
      setListings(previous => Array.from(new Map([...previous, ...(next.listings ?? [])].map(row => [row.id, row])).values()));
      setPage(page + 1);
      setTotalPages(next.totalPages ?? 1);
    } catch {
      if (!controller.signal.aborted && abortRef.current === controller) setMoreError(true);
    } finally {
      if (abortRef.current === controller) {
        moreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [loading, usingGlobal, error, page, totalPages, country, isAllCountries, debouncedQuery, category, boostedOnly, token]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
  }, []);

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
              void load();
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
              key={String(item.id)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                pendingRestoreScroll.current = 0;
                scrollOffsetRef.current = 0;
                setCategory(item.slug || null);
                if (!item.slug) {
                  setQuery("");
                  setBoostedOnly(false);
                }
              }}
              style={[styles.tile, selected && styles.tileActive]}
            >
              <Text style={styles.tileIcon}>{item.icon || "📦"}</Text>
              <Text style={[styles.tileText, selected && styles.tileTextActive]} numberOfLines={2}>
                {item.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        testID="auto-search-23226daa"
        style={[styles.boostFilter, boostedOnly && styles.boostFilterOn]}
        onPress={() => setBoostedOnly((v) => !v)}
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
        <View>
          <Text style={styles.message}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load(true)} style={styles.retry}>
            <Text style={styles.retryText}>{t("common_retry")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  const showResults = !loading && !error;

  return (
    <View style={styles.root}>
      <AppHeader title={t("market_categoriesTitle")} showBrand={false} />
      {usingGlobal && showResults ? (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          ref={listRef}
          data={globalHits}
          keyExtractor={(item) => `${item.module}-${item.id}`}
          ListHeaderComponent={discoveryHeader}
          contentContainerStyle={styles.list}
          onScroll={onScroll}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void load(true)} tintColor={FOREST} />
          }
          ListEmptyComponent={<Text style={styles.message}>{t("searchNoResults")}</Text>}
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
          onEndReached={() => { if (!moreError) void loadMore(); }}
          onEndReachedThreshold={0.4}
          numColumns={categoryColumns}
          key={`categories-grid-${categoryColumns}`}
          columnWrapperStyle={[styles.row, { gap: gridMetrics.gap }]}
          ListHeaderComponent={discoveryHeader}
          contentContainerStyle={styles.list}
          onScroll={onScroll}
          scrollEventThrottle={16}
          viewabilityConfig={productViewabilityConfig}
          onViewableItemsChanged={onViewableProductsChanged}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void load(true)} tintColor={FOREST} />
          }
          ListEmptyComponent={
            showResults ? (
              <Text style={styles.message}>
                {t("market_noProductsIn")} {country}.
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
          ListFooterComponent={loadingMore ? <Text style={styles.message}>…</Text> : moreError ? (
            <Pressable accessibilityRole="button" onPress={() => void loadMore()} style={styles.retry}>
              <Text style={styles.retryText}>{t("common_retry")}</Text>
            </Pressable>
          ) : <View style={{ height: 24 }} />}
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
  retry: { alignSelf: "center", padding: 12, marginVertical: 8, borderRadius: 10, backgroundColor: FOREST },
  retryText: { color: "#fff", fontWeight: "700" },
  message: { textAlign: "center", color: "#64748B", marginTop: 32 },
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