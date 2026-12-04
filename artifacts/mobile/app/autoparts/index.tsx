import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  distanceKmBetween,
  fetchAutopartsCategories,
  fetchAutopartsGarage,
  fetchAutopartsStores,
  fetchAutopartsVehicleMakes,
  fetchAutopartsVehicleModels,
  fetchAutopartsVehicleYears,
  type AutopartsCategory,
  type AutopartsGarageVehicle,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_CATEGORY_PHOTOS,
  AUTOPARTS_HERO_BANNER,
  AUTOPARTS_HOME_CATEGORIES,
  AUTOPARTS_PRIMARY_CATEGORIES,
  AUTOPARTS_VEHICLE_PHOTO,
} from "@/lib/autopartsCategoriesCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type PickerKind = "make" | "model" | "year" | null;

type StoreRow = AutopartsStore & { distanceKm?: number | null };

function categoryLabel(cat: AutopartsCategory, lang: string) {
  if (lang.startsWith("fr") && cat.nameFr) return cat.nameFr;
  if (lang.startsWith("ht") && cat.nameHt) return cat.nameHt;
  if (lang.startsWith("es") && cat.nameEs) return cat.nameEs;
  return cat.nameEn;
}

export default function AutopartsHubScreen() {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketplaceCountry } = useMarketplace();
  const router = useRouter();

  const [rows, setRows] = useState<StoreRow[]>([]);
  const [garage, setGarage] = useState<AutopartsGarageVehicle[]>([]);
  const [apiCategories, setApiCategories] = useState<AutopartsCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  const [makes, setMakes] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [select, setSelect] = useState<PickerKind>(null);
  const [vehicleError, setVehicleError] = useState(false);

  const resolvedCountry = (user?.country || marketplaceCountry || "").trim() || null;

  const load = useCallback(async () => {
    setError(null);
    setLocationNote(null);
    try {
      const storeQuery: { country?: string; limit: number } = { limit: 12 };
      if (resolvedCountry) storeQuery.country = resolvedCountry;
      else {
        setLocationNote(
          t("autoparts_locationRequired") ||
            "Set your country in profile or marketplace filters to see nearby stores.",
        );
      }
      const [stores, vehicles, cats] = await Promise.all([
        fetchAutopartsStores(storeQuery, { token }),
        fetchAutopartsGarage({ token }).catch(() => [] as AutopartsGarageVehicle[]),
        fetchAutopartsCategories({ token }).catch(() => [] as AutopartsCategory[]),
      ]);
      const approved = stores.filter((s) => !s.status || s.status === "approved" || s.status === "active");
      const withDistance: StoreRow[] = approved.map((s) => ({
        ...s,
        distanceKm: coords
          ? distanceKmBetween(coords, { latitude: s.latitude, longitude: s.longitude })
          : null,
      }));
      withDistance.sort((a, b) => {
        if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm != null) return -1;
        if (b.distanceKm != null) return 1;
        return 0;
      });
      setRows(withDistance);
      setGarage(vehicles);
      setApiCategories(cats);
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Could not load stores");
      setRows([]);
    }
  }, [token, resolvedCountry, t, coords]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" || cancelled) return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) {
          setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        }
      } catch {
        /* GPS optional — distances stay hidden when unavailable */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    setVehicleError(false);
    Promise.all([
      fetchAutopartsVehicleMakes({ token, signal: controller.signal }),
      fetchAutopartsVehicleYears({ token, signal: controller.signal }),
    ])
      .then(([m, y]) => {
        if (controller.signal.aborted) return;
        const garageMakes = garage.map((v) => v.make).filter(Boolean);
        setMakes([...new Set([...m.map((v) => v.name), ...garageMakes])].filter(Boolean).sort());
        setYears(y.map(String));
      })
      .catch(() => {
        if (!controller.signal.aborted) setVehicleError(true);
      });
    return () => controller.abort();
  }, [token, garage]);

  useEffect(() => {
    setModels([]);
    if (!make) return;
    const controller = new AbortController();
    fetchAutopartsVehicleModels(make, { token, signal: controller.signal })
      .then((m) => {
        if (controller.signal.aborted) return;
        const fromGarage = garage.filter((v) => v.make === make).map((v) => v.model).filter(Boolean);
        setModels([...new Set([...m.map((v) => v.name), ...fromGarage])].filter(Boolean).sort());
      })
      .catch(() => {
        if (!controller.signal.aborted) setVehicleError(true);
      });
    return () => controller.abort();
  }, [make, token, garage]);

  const homeCategories = useMemo(() => {
    const preferred = [
      "braking",
      "suspension",
      "batteries",
      "lubricants",
      "tires",
      "filters",
      "lighting",
      "electrical",
      "engine",
      "accessories",
    ];
    if (apiCategories.length > 0) {
      const bySlug = new Map(apiCategories.map((c) => [c.slug, c]));
      const ordered = preferred
        .map((slug) => bySlug.get(slug))
        .filter(Boolean) as AutopartsCategory[];
      const rest = apiCategories.filter((c) => !preferred.includes(c.slug));
      return [...ordered, ...rest].slice(0, 10).map((c) => ({
        slug: c.slug,
        label: categoryLabel(c, lang || "en"),
        photo:
          (c.imageUrl && /^https?:\/\//i.test(c.imageUrl) ? { uri: c.imageUrl } : null) ||
          AUTOPARTS_CATEGORY_PHOTOS[c.slug] ||
          AUTOPARTS_HOME_CATEGORIES[0]?.photo,
      }));
    }
    return AUTOPARTS_HOME_CATEGORIES.map((c) => ({
      slug: c.slug,
      label: t(c.labelKey) || c.fallback,
      photo: c.photo,
    }));
  }, [apiCategories, lang, t]);

  const categoryTotal =
    apiCategories.length > 0 ? apiCategories.length : AUTOPARTS_PRIMARY_CATEGORIES.length;

  const goSearch = () => {
    router.push(
      `/autoparts/categories${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}` as any,
    );
  };

  const goVehicle = () => {
    if (!make || !model || !year) return;
    const params = new URLSearchParams({ make, model, year });
    router.push(`/autoparts/categories?${params.toString()}` as any);
  };

  const pickerOptions =
    select === "make" ? makes : select === "model" ? models : select === "year" ? years : [];

  return (
    <AutopartsShell compactHeader scroll={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Image source={AUTOPARTS_HERO_BANNER} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <View style={styles.heroScrim} />
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>
              {t("autoparts_heroTitle") || "Find the Right Part"}
            </Text>
            <Text style={[styles.heroTitle, styles.heroAccent]}>
              {t("autoparts_heroTitleAccent") || "for Your Vehicle"}
            </Text>
            <Text style={styles.heroBody}>
              {t("autoparts_heroSubtitle") || "Quality parts and trusted sellers."}
            </Text>
            <Pressable
              style={styles.exploreBtn}
              onPress={() => router.push("/autoparts/categories" as any)}
              testID="autoparts-explore-parts"
            >
              <Text style={styles.exploreBtnText}>
                {t("autoparts_exploreParts") || "Explore Parts"} →
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.searchWrap}>
          <View style={styles.searchRow}>
            <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
            <TextInput
              style={styles.searchInput}
              value={q}
              onChangeText={setQ}
              placeholder={t("autoparts_searchPlaceholder") || "Search parts, OEM, brand…"}
              placeholderTextColor={T.muted}
              returnKeyType="search"
              onSubmitEditing={goSearch}
              testID="autoparts-search-input"
            />
            <Pressable
              style={styles.scanIconBtn}
              onPress={() => router.push("/smart-scan?mode=barcode" as any)}
              accessibilityLabel={t("autoparts_scanBarcode") || "Scan"}
              testID="autoparts-search-scanner"
            >
              <Feather name="maximize" size={16} color={T.green} />
            </Pressable>
          </View>
          <Pressable style={styles.searchBtn} onPress={goSearch} testID="autoparts-search-btn">
            <Text style={styles.searchBtnText}>{t("search") || "Search"}</Text>
          </Pressable>
        </View>

        <View style={styles.scanRow} testID="autoparts-scan-actions">
          {(
            [
              {
                mode: "photo",
                icon: "camera" as const,
                bg: "#E0F4E9",
                label: t("autoparts_searchByPhoto") || "Search by Photo",
              },
              {
                mode: "barcode",
                icon: "bar-chart-2" as const,
                bg: "#FFF3D9",
                label: t("autoparts_scanBarcode") || "Scan Barcode",
              },
              {
                mode: "qr",
                icon: "grid" as const,
                bg: "#E8EAFB",
                label: t("autoparts_scanQr") || "Scan QR Code",
              },
            ] as const
          ).map((card) => (
            <Pressable
              key={card.mode}
              style={[styles.scanCard, { backgroundColor: card.bg }]}
              onPress={() => router.push(`/smart-scan?mode=${card.mode}` as any)}
              testID={`autoparts-scan-${card.mode}`}
            >
              <Feather name={card.icon} size={22} color={T.green} />
              <Text style={styles.scanTitle}>{card.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.vehicleCard} testID="autoparts-shop-by-vehicle">
          <View style={styles.vehicleHead}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.sectionTitle}>
                {t("autoparts_shopByVehicle") || "Shop by Vehicle"}
              </Text>
              <Text style={styles.vehicleSub}>
                {t("autoparts_shopByVehicleSub") || "Find compatible parts for your car."}
              </Text>
            </View>
            <Image source={AUTOPARTS_VEHICLE_PHOTO} style={styles.vehiclePhoto} contentFit="cover" />
          </View>

          <View style={styles.vehicleRow}>
            {(
              [
                { key: "make" as const, value: make, label: t("autoparts_make") || "Make", disabled: makes.length === 0 },
                { key: "model" as const, value: model, label: t("autoparts_model") || "Model", disabled: !make },
                { key: "year" as const, value: year, label: t("autoparts_year") || "Year", disabled: years.length === 0 },
              ] as const
            ).map((sel) => (
              <Pressable
                key={sel.key}
                style={[styles.selectBtn, sel.disabled && styles.selectDisabled]}
                disabled={sel.disabled}
                onPress={() => setSelect(select === sel.key ? null : sel.key)}
                testID={`autoparts-vehicle-${sel.key}`}
              >
                <Text numberOfLines={1} style={[styles.selectText, !sel.value && styles.selectPlaceholder]}>
                  {sel.value || sel.label}
                </Text>
                <Feather name="chevron-down" size={12} color={T.green} />
              </Pressable>
            ))}
            <Pressable
              disabled={!make || !model || !year}
              style={[styles.findPartsBtn, (!make || !model || !year) && styles.findPartsDisabled]}
              onPress={goVehicle}
              testID="autoparts-find-parts"
            >
              <Text style={styles.findPartsText}>{t("autoparts_findParts") || "Find Parts"}</Text>
            </Pressable>
          </View>

          {vehicleError ? (
            <Text style={styles.err}>
              {t("autoparts_vehicleCatalogUnavailable") || "Vehicle catalog unavailable"}
            </Text>
          ) : null}

          <Pressable onPress={() => router.push("/autoparts/garage" as any)} testID="autoparts-my-garage-link">
            <Text style={styles.garageHint}>
              {t("autoparts_myGarage") || "My Garage"}
              {garage.length ? ` (${garage.length})` : ""} —{" "}
              {t("autoparts_emptyGarageBody") || "Add a vehicle to filter compatible parts."}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>
            {t("autoparts_popularCategories") || t("autoparts_categoriesTitle") || "Popular Categories"}
          </Text>
          <Pressable onPress={() => router.push("/autoparts/categories?all=1" as any)}>
            <Text style={styles.seeAll}>
              {(t("autoparts_seeAllCount") || "See All ({{count}})").replace(
                "{{count}}",
                String(Math.max(categoryTotal, 20)),
              )}
            </Text>
          </Pressable>
        </View>
        <View style={styles.catGrid} testID="autoparts-category-grid">
          {homeCategories.map((c) => (
            <Pressable
              key={c.slug}
              style={styles.catTile}
              onPress={() => router.push(`/autoparts/categories?c=${encodeURIComponent(c.slug)}` as any)}
              testID={`autoparts-cat-${c.slug}`}
            >
              <View style={styles.catPhotoWrap}>
                <Image source={c.photo as any} style={styles.catPhoto} contentFit="contain" />
              </View>
              <Text style={styles.catLabel} numberOfLines={2}>
                {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={[styles.sectionHead, { marginTop: 14 }]}>
          <Text style={styles.sectionTitle}>
            {t("autoparts_nearbyStoresTitle") || t("autoparts_storesDirectory") || "Nearby Auto Parts Stores"}
          </Text>
          <Pressable onPress={() => router.push("/autoparts/stores" as any)}>
            <Text style={styles.seeAll}>{t("autoparts_seeAll") || "See all"}</Text>
          </Pressable>
        </View>

        {locationNote ? <Text style={styles.locationNote}>{locationNote}</Text> : null}
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {t("autoparts_emptyStoresTitle") || "No stores available in your area yet."}
            </Text>
            <Text style={styles.emptyBody}>
              {t("autoparts_emptyStoresBody") ||
                "Approved Auto Parts stores will appear here when available."}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingVertical: 4 }}
          >
            {rows.map((store) => {
              const hasRating = (store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0;
              const address = [store.streetAddress, store.city, store.country].filter(Boolean).join(", ");
              return (
                <Pressable
                  key={store.id}
                  style={styles.storeCard}
                  onPress={() => router.push(`/autoparts/${store.id}` as any)}
                  testID={`autoparts-store-${store.id}`}
                >
                  <View style={styles.storeCover}>
                    {store.coverUrl || store.logoUrl ? (
                      <Image
                        source={{ uri: (store.coverUrl || store.logoUrl) as string }}
                        style={StyleSheet.absoluteFillObject}
                        contentFit="cover"
                      />
                    ) : (
                      <Text style={styles.thumbLetter}>{store.name.slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={styles.storeNameRow}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {store.name}
                    </Text>
                    {store.identityVerifiedBadge ? (
                      <Feather name="check-circle" size={14} color={T.greenSoft} />
                    ) : null}
                  </View>
                  {hasRating ? (
                    <Text style={styles.rating}>
                      ★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})
                    </Text>
                  ) : null}
                  {store.distanceKm != null ? (
                    <Text style={styles.cardMeta}>{store.distanceKm} km</Text>
                  ) : null}
                  <Text style={styles.cardMeta} numberOfLines={2}>
                    {address}
                  </Text>
                  <Text style={styles.viewStore}>{t("autoparts_viewStore") || "View Store"} →</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        <Pressable
          style={styles.registerCta}
          onPress={() => router.push("/autoparts/register" as any)}
          testID="autoparts-register-cta"
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.registerTitle}>
              {t("autoparts_registerCta") || "Become an Auto Parts Seller"}
            </Text>
            <Text style={styles.registerBody}>
              {t("autoparts_registerHint") ||
                "Reach customers looking for automotive parts and accessories."}
            </Text>
          </View>
          <View style={styles.registerPill}>
            <Text style={styles.registerPillText}>{t("autoparts_register") || "Register Store"}</Text>
          </View>
        </Pressable>
      </ScrollView>

      <Modal visible={select != null} transparent animationType="fade" onRequestClose={() => setSelect(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelect(null)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>
              {select === "make"
                ? t("autoparts_make") || "Make"
                : select === "model"
                  ? t("autoparts_model") || "Model"
                  : t("autoparts_year") || "Year"}
            </Text>
            <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
              {pickerOptions.length === 0 ? (
                <Text style={styles.locationNote}>
                  {t("autoparts_noOptions") || "No options available"}
                </Text>
              ) : (
                pickerOptions.map((opt) => (
                  <Pressable
                    key={opt}
                    style={styles.modalOption}
                    onPress={() => {
                      if (select === "make") {
                        setMake(opt);
                        setModel("");
                        setYear("");
                      } else if (select === "model") {
                        setModel(opt);
                      } else if (select === "year") {
                        setYear(opt);
                      }
                      setSelect(null);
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
  hero: {
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    overflow: "hidden",
    minHeight: 168,
    justifyContent: "center",
  },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(11,57,41,0.72)",
  },
  heroCopy: { width: "62%", zIndex: 1 },
  heroTitle: { color: T.white, fontSize: 22, fontWeight: "900", lineHeight: 28 },
  heroAccent: { color: "#76EF8C" },
  heroBody: { color: "rgba(255,255,255,0.88)", fontSize: 13, marginTop: 8, lineHeight: 18 },
  exploreBtn: {
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: "#FF7915",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  exploreBtnText: { color: T.white, fontSize: 13, fontWeight: "800" },
  searchWrap: { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 10 },
  searchRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    minHeight: 42,
  },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, fontSize: 14, color: T.ink },
  scanIconBtn: {
    width: 36,
    height: 36,
    marginRight: 4,
    borderRadius: 10,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBtn: {
    backgroundColor: "#087445",
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 42,
    justifyContent: "center",
    alignItems: "center",
  },
  searchBtnText: { color: T.white, fontSize: 12, fontWeight: "800" },
  scanRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  scanCard: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 88,
  },
  scanTitle: { marginTop: 8, fontSize: 11, fontWeight: "800", color: T.ink, textAlign: "center" },
  vehicleCard: {
    backgroundColor: "#EAF2F1",
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  vehicleHead: { flexDirection: "row", gap: 10, alignItems: "center" },
  vehicleSub: { fontSize: 11, color: T.muted, marginTop: 2 },
  vehiclePhoto: { width: 84, height: 56, borderRadius: 10, backgroundColor: T.white },
  vehicleRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  selectBtn: {
    flexGrow: 1,
    flexBasis: "28%",
    minWidth: "28%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#CEDCD7",
    paddingHorizontal: 8,
    paddingVertical: 9,
    gap: 4,
  },
  selectDisabled: { opacity: 0.5 },
  selectText: { flex: 1, color: T.green, fontSize: 11, fontWeight: "700" },
  selectPlaceholder: { color: T.muted, fontWeight: "600" },
  findPartsBtn: {
    backgroundColor: "#087445",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  findPartsDisabled: { opacity: 0.5 },
  findPartsText: { color: T.white, fontSize: 12, fontWeight: "800" },
  garageHint: { marginTop: 10, fontSize: 11, color: T.muted, lineHeight: 15 },
  locationNote: { fontSize: 12, color: T.muted, marginBottom: 8 },
  registerCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 14,
    marginTop: 16,
    marginBottom: 8,
  },
  registerTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  registerBody: { fontSize: 12, color: T.muted, marginTop: 2 },
  registerPill: { backgroundColor: T.orange, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  registerPillText: { color: T.white, fontSize: 11, fontWeight: "800" },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 4,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: T.ink },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.orange },
  catGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  catTile: {
    width: "19%",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 2,
  },
  catPhotoWrap: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: T.blushSoft,
  },
  catPhoto: { width: "100%", height: "100%" },
  catLabel: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: "800",
    color: T.green,
    textAlign: "center",
  },
  storeCard: {
    width: 220,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 10,
  },
  storeCover: {
    height: 96,
    borderRadius: 12,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 8,
  },
  storeNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  thumbLetter: { fontSize: 18, fontWeight: "900", color: T.green },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: "800", color: T.ink },
  cardMeta: { fontSize: 11, color: T.muted, marginTop: 2 },
  rating: { fontSize: 12, fontWeight: "700", color: T.ink, marginTop: 4 },
  viewStore: { marginTop: 8, fontSize: 12, fontWeight: "800", color: T.greenSoft },
  empty: { padding: 20, alignItems: "center" },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", marginTop: 6 },
  err: { color: "#B91C1C", fontSize: 12, marginTop: 8 },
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
    maxHeight: "60%",
  },
  modalTitle: { fontSize: 16, fontWeight: "800", color: T.ink, marginBottom: 8 },
  modalOption: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  modalOptionText: { fontSize: 14, color: T.ink, fontWeight: "600" },
});
