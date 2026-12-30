import { categoryName } from "@/lib/autopartsCategoryNames";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  TextInput,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchAutopartsCategories,
  fetchAutopartsFitmentVehicles,
  fetchAutopartsSearch,
  formatAutopartsMoney,
  type AutopartsCategory,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_CATEGORY_VISUALS,
  labelForAutopartsCategory,
  photoForAutopartsCategory,
  localAutopartsCategoryImage,
} from "@/lib/autopartsCategoriesCatalog";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

const PAGE_SIZE = 20;
type PickerKind = "make" | "model" | "year" | null;

function localizedName(cat: AutopartsCategory | undefined, slug: string, lang: string): string {
  return categoryName(cat, slug, lang, labelForAutopartsCategory(slug));
}

export default function AutopartsCategoriesScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, isReady } = useMarketplace();
  const browse = resolveStaffBrowseCountry({user, marketCountry});
  const browseCountry = browse.country;
  const router = useRouter();
  const params = useLocalSearchParams<{
    q?: string;
    c?: string;
    all?: string;
    search?: string;
    vehicleMake?: string;
    vehicleModel?: string;
    vehicleYear?: string;
    vehicleEngine?: string;
    vehicleTrim?: string;
  }>();

  const [categories, setCategories] = useState<AutopartsCategory[] | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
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
    params.search === "1" || params.q ||
      params.c ||
      params.vehicleMake ||
      params.vehicleModel ||
      params.vehicleYear || params.vehicleEngine || params.vehicleTrim,
  );
  const showAllGrid = params.all === "1" || !hasQuery;

  // Vehicle compatibility is an optional search filter, never a prerequisite to browse.
  const [make, setMake] = useState(params.vehicleMake || "");
  const [model, setModel] = useState(params.vehicleModel || "");
  const [year, setYear] = useState(params.vehicleYear || "");
  const [engine, setEngine] = useState(params.vehicleEngine || "");
  const [picker, setPicker] = useState<PickerKind>(null);
  const [facets, setFacets] = useState<Awaited<ReturnType<typeof fetchAutopartsFitmentVehicles>> | null>(null);
  const [fitmentEmpty, setFitmentEmpty] = useState(false);

  useEffect(() => {
    setMake(params.vehicleMake || "");
    setModel(params.vehicleModel || "");
    setYear(params.vehicleYear || "");
    setEngine(params.vehicleEngine || "");
    setPicker(null);
  }, [params.q, params.c, params.vehicleMake, params.vehicleModel, params.vehicleYear, params.vehicleEngine]);

  useEffect(() => {
    if (!hasQuery || !isReady) return;
    let active = true;
    fetchAutopartsFitmentVehicles({ token }).then((data) => {
      if (active) { setFacets(data); setFitmentEmpty(data.makes.length === 0); }
    }).catch(() => {
      if (active) { setFacets(null); setFitmentEmpty(false); }
    });
    return () => { active = false; };
  }, [hasQuery, isReady, token]);

  const makes = facets?.makes || [];
  const models = facets?.modelsByMake[make] || [];
  const years = facets?.yearsByMakeModel[`${make}||${model}`] || [];
  const pickerOptions = picker === "make" ? makes : picker === "model" ? models : picker === "year" ? years.map(String) : [];
  const validYear = !year.trim() || (/^\d{4}$/.test(year.trim()) && Number(year) >= 1886 && Number(year) <= new Date().getFullYear() + 1);

  function applyVehicle(clear = false) {
    if (!clear && (!make.trim() || !model.trim() || !validYear)) return;
    const next = new URLSearchParams({ search: "1" });
    if (params.q) next.set("q", params.q);
    if (params.c) next.set("c", params.c);
    if (!clear) {
      next.set("vehicleMake", make.trim());
      next.set("vehicleModel", model.trim());
      if (year.trim()) next.set("vehicleYear", year.trim());
      if (engine.trim()) next.set("vehicleEngine", engine.trim());
      if (params.vehicleTrim && make === params.vehicleMake && model === params.vehicleModel && year === (params.vehicleYear || "") && engine === (params.vehicleEngine || "")) next.set("vehicleTrim", params.vehicleTrim);
    } else {
      setMake(""); setModel(""); setYear(""); setEngine("");
    }
    router.replace(`/autoparts/categories?${next.toString()}` as any);
  }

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
      allCountries: browse.allCountries ? "1" : undefined,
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
      browseCountry, browse.allCountries,
    ],
  );

  const loadFirstPage = useCallback(async () => {
    if (!isReady) return;
    const version = ++requestVersion.current;
    setLoading(true);
    setProducts([]);
    setLoadingMore(false);
    loadingMoreRef.current = false;
    setError(null);
    setCategoryError(null);
    setPaginationError(null);
    setOffset(0);
    setHasMore(true);
    try {
      // Metadata failure must not hide bundled navigation or prevent an
      // independent country-scoped product search.
      try {
        const cats = await fetchAutopartsCategories({ token });
        if (version !== requestVersion.current) return;
        setCategories(cats);
      } catch (cause: any) {
        if (version !== requestVersion.current) return;
        setCategoryError(cause?.message || tr("Categories unavailable"));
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
      setError(e?.message || tr("Error"));
      setProducts([]);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [hasQuery, searchParams, token, isReady]);
  useFocusEffect(useCallback(() => {
    void loadFirstPage();
    return () => { requestVersion.current++; };
  }, [loadFirstPage]));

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
          t("autoparts_loadError"),
        );
      }
    } finally {
      if (version === requestVersion.current) { loadingMoreRef.current = false; setLoadingMore(false); }
    }
  }, [hasQuery, loading, loadingMore, hasMore, offset, searchParams, token, t]);

  const tiles = useMemo(() => {
    const bySlug = new Map((categories || []).map((c) => [c.slug, c]));
    const order = AUTOPARTS_CATEGORY_VISUALS.map((v) => v.slug);
    const slugs =
      categories !== null
        ? [...categories]
            .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.id - b.id)
            .map((c) => c.slug)
        : order;
    // Do not append unsupported category slugs to a successful server response.
    return slugs.map((slug) => {
      const cat = bySlug.get(slug);
      return {
        slug,
        label: localizedName(cat, slug, lang),
        photo: photoForAutopartsCategory(slug),
      };
    });
  }, [categories, lang]);

  const title = hasQuery
    ? t("autoparts_tabProducts") || "Products"
    : t("autoparts_allCategories") || "All Categories";

  const subtitle = [
    params.q ? `"${params.q}"` : null,
    params.c ? localizedName(categories?.find((c) => c.slug === params.c), params.c, lang) : null,
    params.vehicleMake
      ? [params.vehicleYear, params.vehicleMake, params.vehicleModel, params.vehicleEngine, params.vehicleTrim].filter(Boolean).join(" ")
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const header = (
    <View>
      {hasQuery ? (
        <View style={styles.vehicleCard} testID="autoparts-search-vehicle-filter">
          <Text style={styles.vehicleTitle}>{t("autoparts_shopByVehicle") || "Shop by Vehicle"}</Text>
          <Text style={styles.vehicleSub}>{t("autoparts_shopByVehicleSub") || "Find compatible parts for your car"}</Text>
          {([
            { kind: "make" as const, label: t("autoparts_make"), value: make, choices: makes, change: (value: string) => { setMake(value); setModel(""); setYear(""); setEngine(""); } },
            { kind: "model" as const, label: t("autoparts_model"), value: model, choices: models, change: (value: string) => { setModel(value); setYear(""); setEngine(""); } },
            { kind: "year" as const, label: t("autoparts_year"), value: year, choices: years.map(String), change: setYear },
          ]).map((field) => (
            <View key={field.kind} style={styles.vehicleField}>
              <TextInput
                accessibilityLabel={field.label}
                style={styles.vehicleInput}
                value={field.value}
                onChangeText={field.change}
                placeholder={field.label}
                placeholderTextColor={T.muted}
                keyboardType={field.kind === "year" ? "number-pad" : "default"}
                maxLength={field.kind === "year" ? 4 : 80}
                testID={`autoparts-vehicle-${field.kind}`}
              />
              {field.choices.length > 0 ? (
                <Pressable accessibilityRole="button" accessibilityLabel={field.label} style={styles.choiceBtn} onPress={() => setPicker(field.kind)}>
                  <Feather name="chevron-down" size={18} color={T.green} />
                </Pressable>
              ) : null}
            </View>
          ))}
          <View style={styles.vehicleField}>
            <TextInput accessibilityLabel={t("autoparts_engineOptional")} style={styles.vehicleInput} value={engine} onChangeText={setEngine} placeholder={t("autoparts_engineOptional")} placeholderTextColor={T.muted} maxLength={80} testID="autoparts-vehicle-engine" />
          </View>
          {fitmentEmpty ? <Text style={styles.fitmentNote}>{t("autoparts_fitmentEmpty")}</Text> : null}
          <Pressable accessibilityRole="button" style={styles.garageLink} onPress={() => router.push(token ? "/autoparts/garage" : "/auth/login" as any)}>
            <Feather name="plus-circle" size={18} color={T.green}/><Text style={styles.linkText}>{t("autoparts_myGarage")}</Text><Feather name="chevron-right" size={16} color={T.green}/>
          </Pressable>
          <View style={styles.vehicleActions}>
            <Pressable testID="auto-index-73eac5ef" accessibilityRole="button" disabled={!make.trim() || !model.trim() || !validYear} onPress={() => applyVehicle()} style={[styles.findPartsBtn, (!make.trim() || !model.trim() || !validYear) && styles.findPartsDisabled]}>
              <Text style={styles.findPartsText}>{t("autoparts_findParts") || "Find Parts"}</Text>
            </Pressable>
            {(make || model || year || engine || params.vehicleMake) ? (
              <Pressable accessibilityRole="button" onPress={() => applyVehicle(true)} style={styles.clearBtn} testID="autoparts-vehicle-clear">
                <Text style={styles.linkText}>{t("services_clearFilters")}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {showAllGrid && categoryError ? (
        <Pressable accessibilityRole="button" testID="autoparts-category-retry" onPress={() => void loadFirstPage()} style={[styles.retry, { marginBottom: 10 }]}>
          <Text style={styles.retryText}>{t("autoparts_categoryLoadError")} · {t("autoparts_retry") || "Retry"}</Text>
        </Pressable>
      ) : null}
      {showAllGrid ? (
        <View style={styles.grid}>
          {tiles.map((tile) => (
            <Pressable
              testID="auto-categories-be001855"
              key={tile.slug}
              style={styles.tile}
              onPress={() =>
                router.push(`/autoparts/categories?c=${encodeURIComponent(tile.slug)}` as any)
              }
            >
              <Image source={localAutopartsCategoryImage(tile.slug)} style={styles.tileImg} contentFit="cover" />
              <Text style={styles.tileLabel} numberOfLines={2}>
                {tile.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  if (!hasQuery) {
    return (
      <AutopartsShell title={title} subtitle={subtitle || undefined}>
        <View style={{ flex: 1, minHeight: 280 }}>
          {loading && categories === null && !categoryError ? <ActivityIndicator color={T.accent} style={{ marginTop: 12 }} /> : header}
        </View>
      </AutopartsShell>
    );
  }

  return (
    <AutopartsShell title={title} subtitle={subtitle || undefined} scroll={false}>
      <View style={{ flex: 1 }}>
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: 24 }}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable
              testID="auto-categories-70d26886"
              style={styles.row}
              onPress={() => router.push({ pathname: "/autoparts/product/[id]", params: { id: String(item.id), vehicleMake: params.vehicleMake, vehicleModel: params.vehicleModel, vehicleYear: params.vehicleYear, vehicleEngine: params.vehicleEngine, vehicleTrim: params.vehicleTrim } } as any)}
            >
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.brand || item.oemNumber ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    {[item.brand, item.oemNumber].filter(Boolean).join(" · ")}
                  </Text>
                ) : null}
                {item.store?.name ? <Text style={styles.meta} numberOfLines={1}>{item.store.name}</Text> : null}
                {item.stockQuantity != null ? <Text style={styles.meta}>{t("autoparts_stock")}: {item.stockQuantity}</Text> : null}
                {item.condition ? <Text style={styles.meta}>{t("autoparts_condition")}: {item.condition}</Text> : null}
                {params.vehicleMake && params.vehicleModel ? <Text style={[styles.meta,{color:T.greenSoft}]}>{t("autoparts_vehicleFilterMatch")}</Text> : null}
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
                <Text style={styles.err}>{t("autoparts_loadError")}</Text>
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
      </View>
      <Modal visible={picker != null} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <Pressable testID="autoparts-vehicle-picker-backdrop" style={styles.modalBackdrop} onPress={() => setPicker(null)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>
              {picker === "make"
                ? t("autoparts_make") || "Make"
                : picker === "model"
                  ? t("autoparts_model") || "Model"
                  : t("autoparts_year") || "Year"}
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {pickerOptions.length === 0 ? (
                <Text style={styles.fitmentNote}>
                  {t("autoparts_noOptions") || "No verified options"}
                </Text>
              ) : (
                pickerOptions.map((opt) => (
                  <Pressable testID="autoparts-vehicle-picker-option"
                    key={opt}
                    style={styles.modalOption}
                    onPress={() => {
                      if (picker === "make") {
                        setMake(opt);
                        setModel("");
                        setYear("");
                              setEngine("");
                      } else if (picker === "model") {
                        setModel(opt);
                        setYear("");
                  setEngine("");
                      } else if (picker === "year") {
                        setYear(opt);
                      }
                      setPicker(null);
                    }}
                  >
                    <Text style={styles.modalOptionText}>{opt}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  vehicleCard: { backgroundColor: T.vehicleCard, borderRadius: 14, padding: 12, marginBottom: 12 },
  vehicleTitle: { fontSize: 15, fontWeight: "800", color: T.ink },
  vehicleSub: { fontSize: 12, color: T.muted, marginTop: 3, marginBottom: 10 },
  fitmentNote: { fontSize: 11, color: T.muted, marginBottom: 8 },
  vehicleField: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: T.border, backgroundColor: T.white, marginBottom: 8 },
  vehicleInput: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, color: T.ink },
  choiceBtn: { padding: 12 },
  garageLink: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  linkText: { color: T.greenSoft, fontWeight: "700", fontSize: 12 },
  vehicleActions: { flexDirection: "row", gap: 8, alignItems: "center" },
  findPartsBtn: { flex: 1, backgroundColor: T.green, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  findPartsDisabled: { opacity: 0.45 },
  findPartsText: { color: T.white, fontWeight: "800", fontSize: 13 },
  clearBtn: { paddingVertical: 10, paddingHorizontal: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: T.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    paddingBottom: 28,
  },
  modalTitle: { fontSize: 16, fontWeight: "800", color: T.ink, marginBottom: 10 },
  modalOption: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.border,
  },
  modalOptionText: { fontSize: 14, color: T.ink, fontWeight: "600" },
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
  tileImg: { width: "100%", aspectRatio: 1, backgroundColor: T.blushSoft },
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
  thumb: { width: 86, height: 86, borderRadius: 10, overflow: "hidden" },
  thumbEmpty: { backgroundColor: T.blushSoft },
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

});
