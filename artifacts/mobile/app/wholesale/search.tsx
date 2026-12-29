import { catalogText } from "../../../../lib/wholesale/catalog";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  fetchWholesaleProductsPage,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesaleSearchScreen() {
  const tr = useScreenText();
  const { token, user } = useAuth();
  const { t, lang } = useLanguage();
  const copy = catalogText(lang);
  const { country: marketCountry } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; category?: string }>();
  const initialQ = typeof params.q === "string" ? params.q : "";
  const initialCategory = typeof params.category === "string" ? params.category : "";
  const [q, setQ] = useState(initialQ);
  const [category, setCategory] = useState(initialCategory);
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
  const [searched, setSearched] = useState(true);
  const [revision, setRevision] = useState(0);
  const active = useRef<AbortController | null>(null);
  const country = browse.allCountries
    ? undefined
    : (browse.country || user?.country || marketCountry || "Haiti");

  const search = useCallback(
    async (nextOffset = 0) => {
      if (active.current) return;

      const controller = new AbortController();
      active.current = controller;

      const append = nextOffset > 0;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      setError(null);

      try {
        if (!country && !browse.allCountries) {
          throw new Error("Set a marketplace country to search Flexa Wholesale.");
        }

        const filters = {
          q: q.trim() || undefined,
          country,
          category: category || undefined,
          minPrice: minPrice.trim() ? Number(minPrice.replace(",", ".")) : undefined,
          maxPrice: maxPrice.trim() ? Number(maxPrice.replace(",", ".")) : undefined,
          maxMoq: maxMoq.trim() ? Number(maxMoq) : undefined,
          inStockOnly,
          limit: 40,
        };

        let cursor = nextOffset;

        while (!controller.signal.aborted) {
          const page = await fetchWholesaleProductsPage(
            {
              ...filters,
              offset: cursor,
            },
            {
              token,
              signal: controller.signal,
            },
          );

          if (controller.signal.aborted) return;

          const next = page.pagination.offset + page.pagination.limit;
          const more = page.pagination.hasMore && next > cursor;
          cursor = next;

          if (!page.products.length && more) {
            continue;
          }

          setProducts((previous) => {
            const combined = append ? [...previous, ...page.products] : page.products;
            return Array.from(new Map(combined.map((product) => [product.id, product])).values());
          });

          setHasMore(more);
          setOffset(cursor);
          break;
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : tr("Search failed"));
        }
      } finally {
        if (active.current === controller) {
          active.current = null;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      token,
      q,
      country,
      browse.allCountries,
      category,
      minPrice,
      maxPrice,
      maxMoq,
      inStockOnly,
    ],
  );

  const submit = () => {
    setSearched(true);
    setRevision((value) => value + 1);
  };

  useEffect(() => {
    setQ(initialQ);
    setCategory(initialCategory);
    if (initialQ.trim() || initialCategory.trim()) {
      setSearched(true);
      setRevision((value) => value + 1);
    }
  }, [initialQ, initialCategory]);

  useEffect(() => {
    if (!searched) return;

    setProducts([]);
    setOffset(0);
    setHasMore(false);
    setLoadingMore(false);
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      void search(0);
    }, 250);

    return () => {
      clearTimeout(timer);
      active.current?.abort();
      active.current = null;
    };
  }, [searched, revision, search]);

  return (
    <WholesaleGate>
      <WholesaleShell title={undefined} subtitle={undefined}>
        <Text style={styles.pageTitle}>{copy("search")}</Text>
        <Text style={styles.pageSub}>{country || tr("Your country")}</Text>
        <View style={styles.searchRow}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={copy("search")}
            placeholderTextColor={T.muted}
            style={styles.search}
            returnKeyType="search"
            onSubmitEditing={submit}
            testID="wholesale-native-search"
          />
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Search")}
            hitSlop={{ top: 0, bottom: 0, left: 1, right: 1 }}
            testID="wholesale-native-search-go"
            style={styles.searchBtn}
            onPress={submit}
          >
            <Feather name="search" size={18} color={T.white} />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable
            style={[styles.chip, !category && styles.chipOn]}
            onPress={() => { setCategory(""); setSearched(true); }}
            testID="wholesale-search-cat-all"
          >
            <Text style={[styles.chipText, !category && styles.chipTextOn]}>{copy("all")}</Text>
          </Pressable>
          {WHOLESALE_CATEGORIES.map((c) => {
            const on = category === c.slug;
            return (
              <Pressable
                key={c.slug}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => { setCategory(on ? "" : c.slug); setSearched(true); }}
                testID={`wholesale-search-cat-${c.slug}`}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                  {copy(c.slug)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.filters}>
          <TextInput
            value={minPrice}
            onChangeText={(value) => { setMinPrice(value); setSearched(true); }}
            placeholder={copy("minPrice")}
            keyboardType="decimal-pad"
            placeholderTextColor={T.muted}
            style={styles.filterInput}
            testID="wholesale-search-min-price"
          />
          <TextInput
            value={maxPrice}
            onChangeText={(value) => { setMaxPrice(value); setSearched(true); }}
            placeholder={copy("maxPrice")}
            keyboardType="decimal-pad"
            placeholderTextColor={T.muted}
            style={styles.filterInput}
            testID="wholesale-search-max-price"
          />
          <TextInput
            value={maxMoq}
            onChangeText={(value) => { setMaxMoq(value); setSearched(true); }}
            placeholder={copy("maxMoq")}
            keyboardType="number-pad"
            placeholderTextColor={T.muted}
            style={styles.filterInput}
            testID="wholesale-search-max-moq"
          />
          <Pressable
            style={[styles.stockChip, inStockOnly && styles.chipOn]}
            onPress={() => { setInStockOnly((v) => !v); setSearched(true); }}
            testID="wholesale-search-in-stock"
          >
            <Text style={[styles.chipText, inStockOnly && styles.chipTextOn]}>{copy("inStock")}</Text>
          </Pressable>
        </View>

        {!searched && !loading ? (
          <Text style={styles.empty}>{tr("Find wholesale products near you in")} {country || tr("your country")}.</Text>
        ) : (
          <WholesaleProductList
            products={products}
            loading={loading}
            error={error}
            empty={t("wholesale_noSearchMatches") || "No products match your search."}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={() => {
              if (hasMore && !loading && !loadingMore) {
                void search(offset);
              }
            }}
          />
        )}
        <Pressable style={styles.link} onPress={() => router.push("/wholesale/categories")}>
          <Text style={styles.linkText}>{tr("Browse categories")}</Text>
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
