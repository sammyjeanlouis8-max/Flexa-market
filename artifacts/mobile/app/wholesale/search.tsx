import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleProductList } from "@/components/wholesale/WholesaleProductList";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  fetchWholesaleProductsPage,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleSearchScreen() {
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxMoq, setMaxMoq] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [searched, setSearched] = useState(false);
  const country = browse.allCountries
    ? undefined
    : (browse.country || user?.country || marketCountry || "Haiti");
  const limit = 40;

  const search = useCallback(
    async (nextOffset = 0, append = false) => {
      if (!country && !browse.allCountries) {
        setError("Set a marketplace country to search Flexa Wholesale.");
        return;
      }
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      setSearched(true);
      try {
        const page = await fetchWholesaleProductsPage(
          {
            q: q.trim() || undefined,
            country,
            category: category || undefined,
            limit,
            offset: nextOffset,
          },
          { token },
        );
        setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
        setHasMore(page.pagination.hasMore);
        setOffset(nextOffset + page.products.length);
      } catch (e: any) {
        setError(e?.message || "Search failed");
        if (!append) setProducts([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, q, country, browse.allCountries, category],
  );

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const minP = minPrice.trim() ? Number(minPrice) : null;
      const maxP = maxPrice.trim() ? Number(maxPrice) : null;
      const moq = maxMoq.trim() ? Number(maxMoq) : null;
      if (minP != null && Number.isFinite(minP) && p.unitPrice < minP) return false;
      if (maxP != null && Number.isFinite(maxP) && p.unitPrice > maxP) return false;
      if (moq != null && Number.isFinite(moq) && p.minOrderQty > moq) return false;
      if (inStockOnly) {
        if (p.stockVisible === false || p.stockQuantity == null || p.stockQuantity <= 0) return false;
      }
      return true;
    });
  }, [products, minPrice, maxPrice, maxMoq, inStockOnly]);

  return (
    <WholesaleGate>
      <WholesaleShell title={undefined} subtitle={undefined}>
        <Text style={styles.pageTitle}>Search</Text>
        <Text style={styles.pageSub}>{country || "Your country"}</Text>
        <View style={styles.searchRow}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search products, suppliers…"
            placeholderTextColor={T.muted}
            style={styles.search}
            returnKeyType="search"
            onSubmitEditing={() => void search(0, false)}
            testID="wholesale-native-search"
          />
          <Pressable
            testID="wholesale-native-search-go"
            style={styles.searchBtn}
            onPress={() => void search(0, false)}
          >
            <Feather name="search" size={18} color={T.white} />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable
            style={[styles.chip, !category && styles.chipOn]}
            onPress={() => setCategory("")}
            testID="wholesale-search-cat-all"
          >
            <Text style={[styles.chipText, !category && styles.chipTextOn]}>All</Text>
          </Pressable>
          {WHOLESALE_CATEGORIES.map((c) => {
            const on = category === c.slug;
            return (
              <Pressable
                key={c.slug}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => setCategory(on ? "" : c.slug)}
                testID={`wholesale-search-cat-${c.slug}`}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                  {c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.filters}>
          <TextInput
            value={minPrice}
            onChangeText={setMinPrice}
            placeholder="Min $"
            keyboardType="decimal-pad"
            placeholderTextColor={T.muted}
            style={styles.filterInput}
            testID="wholesale-search-min-price"
          />
          <TextInput
            value={maxPrice}
            onChangeText={setMaxPrice}
            placeholder="Max $"
            keyboardType="decimal-pad"
            placeholderTextColor={T.muted}
            style={styles.filterInput}
            testID="wholesale-search-max-price"
          />
          <TextInput
            value={maxMoq}
            onChangeText={setMaxMoq}
            placeholder="Max MOQ"
            keyboardType="number-pad"
            placeholderTextColor={T.muted}
            style={styles.filterInput}
            testID="wholesale-search-max-moq"
          />
          <Pressable
            style={[styles.stockChip, inStockOnly && styles.chipOn]}
            onPress={() => setInStockOnly((v) => !v)}
            testID="wholesale-search-in-stock"
          >
            <Text style={[styles.chipText, inStockOnly && styles.chipTextOn]}>In stock</Text>
          </Pressable>
        </View>

        {!searched && !loading ? (
          <Text style={styles.empty}>Find wholesale products near you in {country || "your country"}.</Text>
        ) : (
          <WholesaleProductList
            products={filtered}
            loading={loading}
            error={error}
            empty={`No matches in ${country || "your country"}.`}
            hasMore={hasMore && !minPrice && !maxPrice && !maxMoq && !inStockOnly}
            loadingMore={loadingMore}
            onLoadMore={() => void search(offset, true)}
          />
        )}
        <Pressable style={styles.link} onPress={() => router.push("/wholesale/categories")}>
          <Text style={styles.linkText}>Browse categories</Text>
        </Pressable>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  pageTitle: { fontSize: 20, fontWeight: "800", color: T.ink, marginBottom: 2 },
  pageSub: { fontSize: 13, color: T.muted, marginBottom: 12, fontWeight: "500" },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  search: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    color: T.ink,
  },
  searchBtn: {
    width: 46,
    borderRadius: 12,
    backgroundColor: T.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  chips: { gap: 8, paddingBottom: 10 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    maxWidth: 160,
  },
  chipOn: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 11, fontWeight: "700", color: T.ink },
  chipTextOn: { color: T.white },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  filterInput: {
    width: 88,
    backgroundColor: T.white,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    color: T.ink,
    fontSize: 13,
  },
  stockChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
  },
  empty: { color: T.muted },
  link: { marginTop: 16 },
  linkText: { color: T.accent, fontWeight: "700" },
});
