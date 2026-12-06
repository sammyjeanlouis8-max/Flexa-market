/**
 * Categories / Search tab — uses fetchGlobalSearch when q length >= 2.
 */
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ListingCard } from "@/components/ListingCard";
import { SearchBar } from "@/components/SearchBar";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchCategories, fetchListings, recordHomeSearch, type Listing } from "@/lib/api";
import {
  fetchGlobalSearch,
  moduleLabel,
  nativeRouteForHit,
  type GlobalSearchHit,
} from "@/lib/globalSearchApi";

type Category = { id: number | string; name: string; slug: string; icon?: string };

export default function CategoriesTab() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string; q?: string; boosted?: string }>();
  const { token } = useAuth();
  const { country } = useMarketplace();
  const { t } = useLanguage();

  const [query, setQuery] = useState(params.q ? String(params.q) : "");
  const debouncedQuery = useDebouncedValue(query, 350);
  const [category, setCategory] = useState<string | null>(
    params.category ? String(params.category) : null,
  );
  const [boostedOnly, setBoostedOnly] = useState(params.boosted === "true");
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [globalHits, setGlobalHits] = useState<GlobalSearchHit[]>([]);
  const [usingGlobal, setUsingGlobal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    const q = debouncedQuery.trim();
    try {
      if (q.length >= 2) {
        const global = await fetchGlobalSearch(
          { q, country, limit: 40 },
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
              country,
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
  }, [boostedOnly, category, country, debouncedQuery, token, t]);

  useEffect(() => {
    void load();
    return () => {
      abortRef.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (params.category) setCategory(String(params.category));
    if (params.q) setQuery(String(params.q));
    if (params.boosted === "true") setBoostedOnly(true);
  }, [params.boosted, params.category, params.q]);

  return (
    <View style={styles.root}>
      <AppHeader title={t("market_categoriesTitle")} showBrand={false} />
      <View style={styles.body}>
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

        <FlatList
          horizontal
          data={[{ id: "all", name: t("allCategories"), slug: "", icon: "" }, ...categories]}
          keyExtractor={(c) => String(c.id)}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          renderItem={({ item }) => {
            const selected = (item.slug || null) === category || (!item.slug && !category);
            return (
              <Pressable
                testID="auto-search-378d1bba"
                onPress={() => setCategory(item.slug || null)}
                style={[styles.chip, selected && styles.chipActive]}
              >
                {item.icon ? <Text>{item.icon} </Text> : null}
                <Text style={[styles.chipText, selected && styles.chipTextActive]}>{item.name}</Text>
              </Pressable>
            );
          }}
        />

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
          <ActivityIndicator color={colors.flexaGreen} style={{ marginTop: 40 }} />
        ) : error ? (
          <Text style={styles.message}>{error}</Text>
        ) : usingGlobal ? (
          <FlatList
            data={globalHits}
            keyExtractor={(item) => `${item.module}-${item.id}`}
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.flexaGreen} />
            }
            ListEmptyComponent={<Text style={styles.message}>{t("searchNoResults")}</Text>}
            renderItem={({ item }) => (
              <Pressable
                style={styles.hit}
                onPress={() => router.push(nativeRouteForHit(item) as any)}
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
            data={listings}
            keyExtractor={(item) => String(item.id)}
            numColumns={2}
            columnWrapperStyle={styles.row}
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.flexaGreen} />
            }
            ListEmptyComponent={
              <Text style={styles.message}>
                {t("market_noProductsIn")} {country}.
              </Text>
            }
            renderItem={({ item }) => <ListingCard item={item} />}
            ListFooterComponent={<View style={{ height: 24 }} />}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  body: { flex: 1, paddingHorizontal: 12, paddingTop: 10, gap: 10 },
  chips: { gap: 8, paddingVertical: 4 },
  chip: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
  },
  chipActive: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  chipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  chipTextActive: { color: "#FFFFFF" },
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
  },
  boostFilterOn: { backgroundColor: colors.flexaOrange, borderColor: colors.flexaOrange },
  boostText: { color: colors.flexaOrange, fontWeight: "700", fontSize: 12 },
  globalHint: { fontSize: 12, fontWeight: "700", color: "#0369A1" },
  row: { gap: 8, marginBottom: 8 },
  list: { paddingBottom: 40, paddingTop: 4 },
  message: { textAlign: "center", color: "#64748B", marginTop: 32 },
  hit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
  },
  hitTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  hitMeta: { fontSize: 12, color: "#64748B", marginTop: 2, fontWeight: "600" },
});
