/**
 * Categories / Search tab — market browse + cross-module global search.
 * Global hits open the original module detail screen (not Marketplace Home).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useMarketplace } from "@/context/MarketplaceContext";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";
import { fetchCategories, fetchListings, type Listing } from "@/lib/api";
import {
  fetchGlobalSearch,
  moduleLabel,
  nativeRouteForHit,
  type GlobalSearchHit,
  type GlobalSearchModule,
} from "@/lib/globalSearchApi";

type Category = { id: number | string; name: string; slug: string; icon?: string };

type SearchRow =
  | { kind: "header"; module: GlobalSearchModule; title: string }
  | { kind: "hit"; hit: GlobalSearchHit };

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export default function CategoriesTab() {
  const params = useLocalSearchParams<{ category?: string; q?: string; boosted?: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const { country } = useMarketplace();
  const listPadBottom = useTabContentPaddingBottom();

  const [query, setQuery] = useState(params.q ? String(params.q) : "");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [category, setCategory] = useState<string | null>(
    params.category ? String(params.category) : null,
  );
  const [boostedOnly, setBoostedOnly] = useState(params.boosted === "true");
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [globalHits, setGlobalHits] = useState<GlobalSearchHit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const activeQuery = debouncedQuery.trim();
  const useGlobal = activeQuery.length >= 2;

  const load = useCallback(async (opts?: { immediateQuery?: string }) => {
    const qNow = (opts?.immediateQuery ?? debouncedQuery).trim();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError(null);
    try {
      const cats = await fetchCategories({ token }).catch(() => []);
      if (requestId !== requestIdRef.current) return;
      const catList = Array.isArray(cats)
        ? cats
        : Array.isArray((cats as { categories?: Category[] })?.categories)
          ? (cats as { categories: Category[] }).categories
          : [];
      setCategories(catList as Category[]);

      if (qNow.length >= 2) {
        const global = await fetchGlobalSearch(
          { q: qNow, country, limit: 24 },
          { token, signal: controller.signal },
        );
        if (requestId !== requestIdRef.current) return;
        if (global.code === "COUNTRY_REQUIRED") {
          setError(global.error || "Select a marketplace country to search.");
          setGlobalHits([]);
          setListings([]);
          return;
        }
        if (global.error && global.total === 0) {
          setError(global.error);
        }
        setGlobalHits(global.results);
        setListings([]);
      } else {
        setGlobalHits([]);
        const page1 = await fetchListings(
          {
            country,
            q: undefined,
            category: category || undefined,
            page: 1,
            limit: 40,
          },
          { token },
        );
        if (requestId !== requestIdRef.current) return;
        let rows = page1.listings ?? [];
        if (boostedOnly) rows = rows.filter((l) => l.isBoosted);
        setListings(rows);
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      if (requestId !== requestIdRef.current) return;
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [boostedOnly, category, country, debouncedQuery, token]);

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

  const globalRows: SearchRow[] = useMemo(() => {
    const order: GlobalSearchModule[] = [
      "market",
      "auto-parts",
      "wholesale",
      "services",
      "digital-services",
      "restaurant",
      "beauty",
    ];
    const byModule = new Map<GlobalSearchModule, GlobalSearchHit[]>();
    for (const hit of globalHits) {
      const list = byModule.get(hit.module) ?? [];
      list.push(hit);
      byModule.set(hit.module, list);
    }
    const rows: SearchRow[] = [];
    for (const mod of order) {
      const hits = byModule.get(mod);
      if (!hits?.length) continue;
      rows.push({ kind: "header", module: mod, title: moduleLabel(mod) });
      for (const hit of hits) rows.push({ kind: "hit", hit });
    }
    return rows;
  }, [globalHits]);

  const openHit = (hit: GlobalSearchHit) => {
    // Preserve originating query for back navigation via params on search tab.
    router.push({
      pathname: nativeRouteForHit(hit) as any,
      params: {
        fromSearch: "1",
        q: activeQuery,
        module: hit.module,
      },
    } as any);
  };

  return (
    <View style={styles.root}>
      <AppHeader title="Search" showBrand={false} />
      <View style={styles.body}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onSubmit={() => void load({ immediateQuery: query })}
          onCameraPress={() => router.push("/smart-scan" as any)}
          placeholder="Search Market, Auto Parts, Services…"
        />

        {!useGlobal ? (
          <>
            <FlatList
              horizontal
              data={[{ id: "all", name: "All", slug: "", icon: "" }, ...categories]}
              keyExtractor={(c) => String(c.id)}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              renderItem={({ item }) => {
                const selected =
                  (item.slug || null) === category || (!item.slug && !category);
                return (
                  <Pressable
                    onPress={() => setCategory(item.slug || null)}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    {item.icon ? <Text>{item.icon} </Text> : null}
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              }}
            />
            <Pressable
              style={[styles.boostFilter, boostedOnly && styles.boostFilterOn]}
              onPress={() => setBoostedOnly((v) => !v)}
            >
              <Feather
                name="zap"
                size={14}
                color={boostedOnly ? "#FFFFFF" : colors.flexaOrange}
              />
              <Text style={[styles.boostText, boostedOnly && { color: "#FFFFFF" }]}>
                Flexa Picks / Boosted
              </Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.hint}>
            Cross-module results for “{activeQuery}” · {country || "select country"}
          </Text>
        )}

        {loading ? (
          <ActivityIndicator color={colors.flexaGreen} style={{ marginTop: 40 }} />
        ) : error && !useGlobal ? (
          <Text style={styles.message}>{error}</Text>
        ) : useGlobal ? (
          <FlatList
            data={globalRows}
            keyExtractor={(row, idx) =>
              row.kind === "header"
                ? `h-${row.module}`
                : `hit-${row.hit.module}-${row.hit.id}-${idx}`
            }
            contentContainerStyle={[styles.list, { paddingBottom: listPadBottom }]}
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={load}
                tintColor={colors.flexaGreen}
              />
            }
            ListEmptyComponent={
              <Text style={styles.message}>
                {error || `No matching products or services in ${country || "your country"}.`}
              </Text>
            }
            renderItem={({ item }) => {
              if (item.kind === "header") {
                return <Text style={styles.section}>{item.title}</Text>;
              }
              const hit = item.hit;
              return (
                <Pressable style={styles.hitRow} onPress={() => openHit(hit)}>
                  {hit.image ? (
                    <Image source={{ uri: hit.image }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Feather name="package" size={18} color="#94A3B8" />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.hitTitle} numberOfLines={2}>
                      {hit.title}
                    </Text>
                    <Text style={styles.hitMeta} numberOfLines={1}>
                      {moduleLabel(hit.module)}
                      {hit.price != null
                        ? ` · ${hit.currency || "USD"} ${Number(hit.price).toFixed(2)}`
                        : ""}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94A3B8" />
                </Pressable>
              );
            }}
          />
        ) : (
          <FlatList
            data={listings}
            keyExtractor={(item) => String(item.id)}
            numColumns={2}
            columnWrapperStyle={styles.row}
            contentContainerStyle={[styles.list, { paddingBottom: listPadBottom }]}
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={load}
                tintColor={colors.flexaGreen}
              />
            }
            ListEmptyComponent={
              <Text style={styles.message}>No products in {country}.</Text>
            }
            renderItem={({ item }) => <ListingCard item={item} />}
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
  hint: { fontSize: 12, color: "#64748B", fontWeight: "600" },
  section: {
    marginTop: 10,
    marginBottom: 6,
    fontSize: 12,
    fontWeight: "800",
    color: "#94A3B8",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  hitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: "#F1F5F9" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  hitTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  hitMeta: { fontSize: 12, color: "#64748B", marginTop: 2 },
  row: { gap: 8, marginBottom: 8 },
  list: { paddingBottom: 40, paddingTop: 4 },
  message: { textAlign: "center", color: "#64748B", marginTop: 32 },
});
