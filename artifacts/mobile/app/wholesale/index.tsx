import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useLanguage } from "@/context/LanguageContext";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleHeroBanner } from "@/components/wholesale/WholesaleHeroBanner";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import {
  fetchWholesaleProductsPage,
  type WholesalePagination,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

const PAGE_SIZE = 20;
const GRID_GAP = 12;

export default function WholesaleCatalogScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - 32 - GRID_GAP) / 2);

  const [q, setQ] = useState("");
  const [country, setCountry] = useState(user?.country ?? "");
  const [countryOpen, setCountryOpen] = useState(false);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxMoq, setMaxMoq] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [pagination, setPagination] = useState<WholesalePagination | null>(null);

  useEffect(() => {
    if (user?.country && !country) setCountry(user.country);
  }, [user?.country, country]);

  const load = useCallback(
    async (offset = 0, append = false) => {
      if (!token) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const page = await fetchWholesaleProductsPage(
          {
            q: q.trim() || undefined,
            country: country || undefined,
            limit: PAGE_SIZE,
            offset,
          },
          { token },
        );
        setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
        setPagination(page.pagination);
      } catch (e: any) {
        setError(e?.message || "Failed to load");
        if (!append) setProducts([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, q, country],
  );

  useEffect(() => {
    void load(0, false);
  }, [load]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const minP = minPrice.trim() ? Number(minPrice) : null;
      const maxP = maxPrice.trim() ? Number(maxPrice) : null;
      const moq = maxMoq.trim() ? Number(maxMoq) : null;
      if (minP != null && Number.isFinite(minP) && p.unitPrice < minP) return false;
      if (maxP != null && Number.isFinite(maxP) && p.unitPrice > maxP) return false;
      if (moq != null && Number.isFinite(moq) && p.minOrderQty > moq) return false;
      if (inStockOnly) {
        const visible = (p as any).stockVisible !== false;
        if (!visible || p.stockQuantity == null || p.stockQuantity <= 0) return false;
      }
      return true;
    });
  }, [products, minPrice, maxPrice, maxMoq, inStockOnly]);

  const countryLabel = country
    ? `${COUNTRY_FLAGS[country] ? `${COUNTRY_FLAGS[country]} ` : ""}${country}`
    : t("wholesale_allCountries");

  const leadText = country
    ? `Wholesale only — chat with verified vendors in ${country} who stock a warehouse.`
    : t("wholesale_tagline");

  return (
    <WholesaleGate>
      <WholesaleShell
        headerRight={
          <Pressable
            style={styles.sellBtn}
            onPress={() => router.push("/wholesale/seller/new")}
            testID="wholesale-sell-cta"
          >
            <Feather name="plus" size={14} color={T.forest} />
            <Text style={styles.sellBtnText}>{t("wholesale_sellCta") || "Sell Wholesale"}</Text>
          </Pressable>
        }
      >
        <WholesaleHeroBanner />

        <Text style={styles.lead}>{leadText}</Text>

        <View style={styles.chips}>
          {[
            { label: t("wholesale_categoriesTitle") || "Categories", href: "/wholesale/categories", icon: "tag" as const },
            { label: t("wholesale_depotsTitle") || "Warehouses & Depots", href: "/wholesale/warehouses", icon: "home" as const },
            { label: t("wholesale_searchTitle") || "Search", href: "/wholesale/search", icon: "search" as const },
            { label: t("wholesale_helpTitle") || "How it works", href: "/wholesale/help", icon: "info" as const },
            {
              label: countryLabel || "Haiti",
              href: `/wholesale/country/${encodeURIComponent(country || "Haiti")}`,
              icon: "globe" as const,
            },
          ].map((c) => (
            <Pressable key={c.href} style={styles.chip} onPress={() => router.push(c.href as any)}>
              <Feather name={c.icon} size={12} color={T.accent} />
              <Text style={styles.chipText}>{c.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.searchRow}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t("wholesale_searchPlaceholder") || "Search wholesale products..."}
            placeholderTextColor={T.muted}
            style={styles.search}
            returnKeyType="search"
            onSubmitEditing={() => void load(0, false)}
            testID="wholesale-search-input"
          />
          <Pressable style={styles.searchBtn} onPress={() => void load(0, false)}>
            <Feather name="search" size={18} color={T.white} />
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          <Pressable
            style={styles.countryBtn}
            onPress={() => setCountryOpen(true)}
            testID="wholesale-country-filter"
          >
            <Feather name="globe" size={16} color={T.accent} />
            <Text style={styles.countryBtnText} numberOfLines={1}>
              {countryLabel}
            </Text>
            <Feather name="chevron-down" size={16} color={T.muted} />
          </Pressable>
          <Pressable style={styles.filterToggle} onPress={() => setFiltersOpen((v) => !v)}>
            <Feather name="sliders" size={14} color={T.forest} />
            <Text style={styles.filterToggleText}>{filtersOpen ? "Hide" : "Filters"}</Text>
          </Pressable>
        </View>

        {filtersOpen ? (
          <View style={styles.filtersPanel}>
            <TextInput
              value={minPrice}
              onChangeText={setMinPrice}
              placeholder="Min price"
              placeholderTextColor={T.muted}
              keyboardType="decimal-pad"
              style={styles.filterInput}
            />
            <TextInput
              value={maxPrice}
              onChangeText={setMaxPrice}
              placeholder="Max price"
              placeholderTextColor={T.muted}
              keyboardType="decimal-pad"
              style={styles.filterInput}
            />
            <TextInput
              value={maxMoq}
              onChangeText={setMaxMoq}
              placeholder="Max MOQ"
              placeholderTextColor={T.muted}
              keyboardType="number-pad"
              style={styles.filterInput}
            />
            <Pressable style={styles.stockToggle} onPress={() => setInStockOnly((v) => !v)}>
              <Feather name={inStockOnly ? "check-square" : "square"} size={16} color={T.accent} />
              <Text style={styles.stockToggleText}>In stock only</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="package" size={28} color={T.accent} />
            <Text style={styles.emptyTitle}>
              {t("wholesale_emptyTitle") || "No wholesale products available yet."}
            </Text>
            <Text style={styles.emptyBody}>
              {t("wholesale_emptyBody") || "Live depot stock will appear here. Demo catalogs are never shown."}
            </Text>
            <Pressable style={styles.primary} onPress={() => router.push("/wholesale/seller/new")}>
              <Text style={styles.primaryText}>+ {t("wholesale_createFirst") || "Create wholesale product"}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.grid}>
            {filtered.map((p) => (
              <WholesaleProductCard key={p.id} product={p} width={cardWidth} />
            ))}
            {pagination?.hasMore ? (
              <Pressable
                style={[styles.loadMore, { width: "100%" }]}
                onPress={() => void load(products.length, true)}
                disabled={loadingMore}
                testID="wholesale-load-more"
              >
                {loadingMore ? (
                  <ActivityIndicator color={T.forest} />
                ) : (
                  <Text style={styles.loadMoreText}>
                    Load more ({products.length}/{pagination.total})
                  </Text>
                )}
              </Pressable>
            ) : pagination ? (
              <Text style={[styles.footer, { width: "100%" }]}>
                Showing {filtered.length} of {pagination.total}
                {country ? ` · ${country}` : ""}
              </Text>
            ) : null}
          </View>
        )}

        <Text style={styles.footer}>{t("wholesale_nativeNote")}</Text>
      </WholesaleShell>

      <Modal
        visible={countryOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCountryOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setCountryOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{t("wholesale_allCountries")}</Text>
            <FlatList
              data={["", ...SUPPORTED_COUNTRIES]}
              keyExtractor={(item) => item || "__all__"}
              renderItem={({ item }) => {
                const selected = item === country;
                const label = item
                  ? `${COUNTRY_FLAGS[item] ? `${COUNTRY_FLAGS[item]} ` : ""}${item}`
                  : t("wholesale_allCountries");
                return (
                  <Pressable
                    style={styles.countryRow}
                    onPress={() => {
                      setCountry(item);
                      setCountryOpen(false);
                    }}
                  >
                    <Text style={styles.countryName}>{label}</Text>
                    {selected ? <Feather name="check" size={18} color={T.accent} /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 13, color: T.muted, fontWeight: "600", marginBottom: 12, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  search: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  searchBtn: {
    width: 46,
    borderRadius: 999,
    backgroundColor: T.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  countryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  countryBtnText: { flex: 1, fontSize: 14, fontWeight: "700", color: T.ink },
  filterToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.mint,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  filterToggleText: { fontSize: 12, fontWeight: "800", color: T.forest },
  filtersPanel: { gap: 8, marginBottom: 14 },
  filterInput: {
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    color: T.ink,
  },
  stockToggle: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  stockToggleText: { fontSize: 13, fontWeight: "700", color: T.ink },
  sellBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },
  sellBtnText: { color: T.forest, fontSize: 11, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP },
  loadMore: {
    marginTop: 4,
    backgroundColor: T.mint,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  loadMoreText: { color: T.forest, fontWeight: "800" },
  empty: {
    alignItems: "center",
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: T.line,
    backgroundColor: T.white,
  },
  emptyTitle: { marginTop: 10, fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { marginTop: 6, fontSize: 13, color: T.muted, textAlign: "center", lineHeight: 18 },
  primary: {
    marginTop: 14,
    backgroundColor: T.accent,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryText: { color: T.white, fontWeight: "800", fontSize: 13 },
  error: { color: T.danger, marginTop: 16, fontWeight: "700" },
  footer: { marginTop: 24, textAlign: "center", fontSize: 11, color: T.muted },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "70%",
    backgroundColor: T.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 16,
    paddingBottom: 24,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: T.ink,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  countryName: { flex: 1, fontSize: 15, fontWeight: "600", color: T.ink },
});
