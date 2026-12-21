import { CategoryResultImage } from "@/components/CategoryResultImage";
import { Feather } from "@expo/vector-icons";
import { AutopartsCategoryImage } from "@/components/autoparts/AutopartsCategoryImage";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchAutopartsCategories,
  fetchAutopartsSearch,
  formatAutopartsMoney,
  type AutopartsCategory,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_CATEGORY_VISUALS,
  labelForAutopartsCategory,
} from "@/lib/autopartsCategoriesCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

const PAGE_SIZE = 20;

function localizedName(cat: AutopartsCategory | undefined, slug: string, lang: string): string {
  if (lang === "en" || !lang) return labelForAutopartsCategory(slug);
  if (lang === "fr" && cat?.nameFr) return cat.nameFr;
  if (lang === "ht" && cat?.nameHt) return cat.nameHt;
  if (lang === "es" && cat?.nameEs) return cat.nameEs;
  return cat?.nameEn || labelForAutopartsCategory(slug);
}

export default function AutopartsCategoriesScreen() {
  const { t, tx, lang } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, isReady } = useMarketplace();
  const { country: browseCountry, allCountries } = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const goAdd = () => {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    router.push("/autoparts/status" as any);
  };
  const params = useLocalSearchParams<{
    q?: string;
    c?: string;
    all?: string;
    vehicleMake?: string;
    vehicleModel?: string;
    vehicleYear?: string;
    vehicleEngine?: string;
    vehicleTrim?: string;
  }>();

  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [products, setProducts] = useState<AutopartsListing[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);
  const requestVersion = useRef(0);

  const hasQuery = Boolean(
    params.q ||
      params.c ||
      params.vehicleMake ||
      params.vehicleModel ||
      params.vehicleYear,
  );
  const showAllGrid = params.all === "1" || !hasQuery;

  const searchParams = useCallback(
    (nextOffset: number) => ({
      q: params.q,
      category: params.c,
      vehicleMake: params.vehicleMake,
      vehicleModel: params.vehicleModel,
      vehicleYear: params.vehicleYear,
      vehicleEngine: params.vehicleEngine,
      vehicleTrim: params.vehicleTrim,
      country: browseCountry || undefined,
      allCountries: allCountries ? 1 : undefined,
      limit: PAGE_SIZE,
      offset: nextOffset,
    }),
    [
      params.q,
      params.c,
      params.vehicleMake,
      params.vehicleModel,
      params.vehicleYear,
      params.vehicleEngine,
      params.vehicleTrim,
      browseCountry,
      allCountries,
    ],
  );

  const loadFirstPage = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setProducts([]);
    setLoadingMore(false);
    loadingMoreRef.current = false;
    setError(null);
    setPaginationError(null);
    setOffset(0);
    setHasMore(false);
    try {
      if (hasQuery && !browseCountry && !allCountries) {
        setError(t("autoparts_countryRequiredTitle"));
        return;
      }
      const cats = await fetchAutopartsCategories({ token }).catch(() => [] as AutopartsCategory[]);
      if (version !== requestVersion.current) return;
      setCategories(cats);
      // Unknown slugs otherwise become an unfiltered search on the server.
      if (params.c && !cats.some((c) => c.slug === params.c)) {
        if (!cats.length) setError(t("market_networkUnavailable"));
        return;
      }
      if (!hasQuery) {
        setProducts([]);
        return;
      }
      const search = await fetchAutopartsSearch(searchParams(0), { token });
      if (version !== requestVersion.current) return;
      setProducts(search.listings || []);
      setOffset(search.pagination.offset);
      setHasMore(search.pagination.hasMore);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      setError(e?.message || "Error");
      setProducts([]);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [hasQuery, searchParams, token, params.c, browseCountry, allCountries, t]);

  useEffect(() => {
    if (isReady) void loadFirstPage();
    return () => { requestVersion.current += 1; };
  }, [loadFirstPage, isReady]);

  const loadMore = useCallback(async () => {
    if (!hasQuery || loading || loadingMore || loadingMoreRef.current || !hasMore) return;
    const version = requestVersion.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setPaginationError(null);
    try {
      const nextOffset = offset + PAGE_SIZE;
      const search = await fetchAutopartsSearch(searchParams(nextOffset), { token });
      if (version !== requestVersion.current) return;
      setProducts((previous) => {
        const combined = [...previous, ...(search.listings || [])];
        return Array.from(new Map(combined.map((item) => [item.id, item])).values());
      });
      setOffset(search.pagination.offset);
      setHasMore(search.pagination.hasMore);
    } catch {
      if (version === requestVersion.current) {
        setPaginationError(
          t("autoparts_loadMoreFailed") || "Impossible de charger les autres produits.",
        );
      }
    } finally {
      if (version === requestVersion.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [hasQuery, loading, loadingMore, hasMore, offset, searchParams, token, t]);

  const tiles = useMemo(() => {
    const bySlug = new Map(categories.map((c) => [c.slug, c]));
    const order = AUTOPARTS_CATEGORY_VISUALS.map((v) => v.slug);
    const slugs =
      categories.length > 0
        ? [...categories]
            .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.id - b.id)
            .map((c) => c.slug)
        : order;
    return slugs.map((slug) => {
      const cat = bySlug.get(slug);
      return {
        slug,
        label: localizedName(cat, slug, lang),
      };
    });
  }, [categories, lang]);

  const title = hasQuery
    ? t("autoparts_tabProducts") || "Products"
    : t("autoparts_allCategories") || "All Categories";

  const subtitle = [
    params.q ? `"${params.q}"` : null,
    params.c ? localizedName(categories.find((c) => c.slug === params.c), params.c, lang) : null,
    params.vehicleMake
      ? [params.vehicleYear, params.vehicleMake, params.vehicleModel, params.vehicleEngine, params.vehicleTrim].filter(Boolean).join(" ")
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const header = (
    <View>
      {showAllGrid ? (
        <View style={styles.grid}>
          {tiles.map((tile) => (
            <Pressable
              testID={`autoparts-category-${tile.slug}`}
              key={tile.slug}
              style={styles.tile}
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: "/autoparts/categories", params: { ...params, all: "0", c: tile.slug } })
              }
            >
              <AutopartsCategoryImage slug={tile.slug} />
              <Text style={styles.tileLabel}>
                {tile.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const addFab = (
    <Pressable
      testID="autoparts-categories-add"
      style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 8 }]}
      onPress={goAdd}
      accessibilityRole="button"
      accessibilityLabel={tx("autoparts_addProductCta", "Add product")}
    >
      <Feather name="plus" size={22} color="#fff" />
      <Text style={styles.fabText}>{tx("autoparts_addProductCta", "Add")}</Text>
    </Pressable>
  );

  if (!hasQuery) {
    return (
      <AutopartsShell title={title} subtitle={subtitle || undefined}>
        <View style={{ flex: 1, minHeight: 280 }}>
          {loading ? <ActivityIndicator color={T.accent} style={{ marginTop: 12 }} /> : header}
          {addFab}
        </View>
      </AutopartsShell>
    );
  }

  return (
    <AutopartsShell title={title} subtitle={subtitle || undefined} scroll={false}>
      <View style={{ flex: 1 }}>
        <FlatList
          data={loading ? [] : products}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: 88 }}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => (
            <Pressable
              testID="auto-categories-70d26886"
              style={styles.row}
              onPress={() => router.push(`/autoparts/product/${item.id}` as any)}
            >
              <CategoryResultImage uri={item.imageUrl} style={styles.thumb} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.brand || item.oemNumber ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    {[item.brand, item.oemNumber].filter(Boolean).join(" · ")}
                  </Text>
                ) : null}
                <Text style={styles.price}>
                  {formatAutopartsMoney(item.price, item.currency)}
                </Text>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
            ) : error ? (
              <View style={styles.empty}>
                <Text style={styles.err}>{error}</Text>
                <Pressable
                  testID="auto-categories-ce3b21dd"
                  style={styles.retry}
                  onPress={() => void loadFirstPage()}
                >
                  <Text style={styles.retryText}>{t("autoparts_retry") || "Retry"}</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.emptyText}>
                {t("autoparts_emptyProductsBody") || "Parts published by stores will appear here."}
              </Text>
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={T.accent} style={{ marginVertical: 12 }} />
            ) : paginationError ? (
              <View style={styles.empty}>
                <Text style={styles.err}>{paginationError}</Text>
                <Pressable style={styles.retry} onPress={() => void loadMore()}>
                  <Text style={styles.retryText}>{t("autoparts_retry") || "Retry"}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ height: 12 }} />
            )
          }
        />
        {addFab}
      </View>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
    marginBottom: 12,
  },
  tile: {
    width: "31.5%",
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
    paddingBottom: 6,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    textAlign: "center",
    marginTop: 4,
    paddingHorizontal: 2,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 10,
    marginBottom: 8,
    alignItems: "center",
  },
  thumb: { width: 64, height: 64, borderRadius: 10, overflow: "hidden" },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { marginTop: 2, fontSize: 11, color: T.muted },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { alignItems: "center", padding: 16 },
  emptyText: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", fontSize: 13, textAlign: "center" },
  retry: {
    marginTop: 10,
    backgroundColor: T.green,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: { color: T.white, fontWeight: "800", fontSize: 12 },
  fab: {
    position: "absolute",
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    zIndex: 2,
  },
  fabText: { color: "#fff", fontWeight: "900", fontSize: 15 },
});
