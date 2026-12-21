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
import { useMarketplace } from "@/context/MarketplaceContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchCategories, fetchListings, recordHomeSearch, type Listing } from "@/lib/api";
import { marketCategoryLabel } from "@/lib/marketCategoryLabels";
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
  const { t, lang } = useLanguage();

  const restored = peekSearchBrowseState();
  const [query, setQuery] = useState(
    params.q != null ? String(params.q) : restored?.query ?? "",
  );
  const debouncedQuery = useDebouncedValue(query, 350);
  const [category, setCategory] = useState<string | null>(
    params.category ? String(params.category) : restored?.category ?? null,
  );
  const [boostedOnly, setBoostedOnly] = useState(
    params.boosted != null ? params.boosted === "true" : restored?.boostedOnly === true,
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [globalHits, setGlobalHits] = useState<GlobalSearchHit[]>([]);
  const [usingGlobal, setUsingGlobal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<FlatList<any>>(null);
  const scrollOffsetRef = useRef(restored?.scrollOffset ?? 0);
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

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    const q = debouncedQuery.trim();
    try {
      if (q.length >= 2 && !category && !boostedOnly) {
        const global = await fetchGlobalSearch(
          { q, country: isAllCountries ? undefined : country, limit: 40 },
          { token, signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setUsingGlobal(true);
        setGlobalHits(global.results || []);
        setListings([]);
        if (global.error) setError(global.error);
        const cats = await fetchCategories({ token, signal: controller.signal }).catch(() => []);
        if (!controller.signal.aborted) {
          const catList = Array.isArray(cats)
            ? cats
            : Array.isArray((cats as any)?.categories)
              ? (cats as any).categories
              : [];
          setCategories(catList as Category[]);
        }
      } else {
        setUsingGlobal(false);
        setGlobalHits([]);
        const [cats, page1] = await Promise.all([
          fetchCategories({ token, signal: controller.signal }).catch(() => []),
          fetchListings(
            {
              country: isAllCountries ? undefined : country,
              allCountries: isAllCountries,
              q: q || undefined,
              category: category || undefined,
              page: 1,
              limit: 40,
              boosted: boostedOnly || undefined,
            },
            { token, signal: controller.signal },
          ),
        ]);
        if (controller.signal.aborted) return;
        const catList = Array.isArray(cats)
          ? cats
          : Array.isArray((cats as any)?.categories)
            ? (cats as any).categories
            : [];
        setCategories(catList as Category[]);
        setListings(page1.listings ?? []);
      }
    } catch (e) {
      if ((e as any)?.name === "AbortError") return;
      setError(e instanceof Error ? e.message : t("market_searchFailed"));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [boostedOnly, category, country, debouncedQuery, isAllCountries, token, t]);

  useEffect(() => {
    if (isReady) void load();
    return () => {
      abortRef.current?.abort();
    };
  }, [load, isReady]);

  useEffect(() => {
    if (params.category) setCategory(String(params.category));
    if (params.q != null) setQuery(String(params.q));
    if (params.boosted != null) setBoostedOnly(params.boosted === "true");
  }, [params.boosted, params.category, params.q]);

  const persistBrowseState = useCallback(() => {
    saveSearchBrowseState({
      query,
      category,
      boostedOnly,
      scrollOffset: scrollOffsetRef.current,
    });
  }, [boostedOnly, category, query]);

  // Keep focus cleanup stable. Re-subscribing on every edit restores the
  // previous snapshot over the user's new query or category selection.
  const saveOnBlur = useRef(persistBrowseState);
  useEffect(() => {
    saveOnBlur.current = persistBrowseState;
  }, [persistBrowseState]);

  useFocusEffect(
    useCallback(() => {
      const offset = scrollOffsetRef.current;
      const frame = requestAnimationFrame(() => {
        if (offset > 0) listRef.current?.scrollToOffset({ offset, animated: false });
      });
      return () => {
        cancelAnimationFrame(frame);
        saveOnBlur.current();
        setActiveProductVideoId(null);
      };
    }, []),
  );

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
              testID={`market-category-${item.slug || "all"}`}
              key={String(item.id)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setCategory(item.slug || null)}
              style={[styles.tile, selected && styles.tileActive]}
            >
              <Text style={styles.tileIcon}>{item.icon || "📦"}</Text>
              <Text style={[styles.tileText, selected && styles.tileTextActive]}>
                {marketCategoryLabel(item, lang)}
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
        <Pressable accessibilityRole="button" onPress={() => void load()}>
          <Text style={styles.message}>{error} · {t("common_retry")}</Text>
        </Pressable>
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
            <RefreshControl refreshing={loading} onRefresh={load} tintColor={FOREST} />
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
            <RefreshControl refreshing={loading} onRefresh={load} tintColor={FOREST} />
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
          ListFooterComponent={<View style={{ height: 24 }} />}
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
    minWidth: 88,
    maxWidth: 140,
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