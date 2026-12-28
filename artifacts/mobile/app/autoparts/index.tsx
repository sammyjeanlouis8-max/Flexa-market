import { categoryName } from "@/lib/autopartsCategoryNames";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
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
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  distanceKmBetween,
  fetchAutopartsCategories,
  fetchAutopartsStores,
  type AutopartsCategory,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_BANNER_SLIDES,
  AUTOPARTS_HOME_CATEGORY_SLUGS,
  labelForAutopartsCategory,
  photoForAutopartsCategory,
  localAutopartsCategoryImage,
} from "@/lib/autopartsCategoriesCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

const BANNER_WIDTH = Dimensions.get("window").width - 28;

function categoryLabel(
  cat: AutopartsCategory | undefined,
  slug: string,
  lang: string,
): string {
  return categoryName(cat, slug, lang, labelForAutopartsCategory(slug));
}

export default function AutopartsHubScreen() {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, isReady: marketReady } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const bannerRef = useRef<ScrollView>(null);

  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsCountry, setNeedsCountry] = useState(false);
  const [q, setQ] = useState("");
  const [bannerIndex, setBannerIndex] = useState(0);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locLabel, setLocLabel] = useState<string | null>(null);
  const [manualCity, setManualCity] = useState("");
  const [showManualLoc, setShowManualLoc] = useState(false);

  const catBySlug = useMemo(() => {
    const map = new Map<string, AutopartsCategory>();
    for (const c of categories) map.set(c.slug, c);
    return map;
  }, [categories]);

  const homeCats = useMemo(() => {
    // Curated home labels + photos match the approved reference (EN defaults).
    // Localized API names are used for non-English when available.
    return AUTOPARTS_HOME_CATEGORY_SLUGS.map((slug) => ({
      slug,
      label:
        lang && lang !== "en"
          ? categoryLabel(catBySlug.get(slug), slug, lang)
          : labelForAutopartsCategory(slug),
      photo: photoForAutopartsCategory(slug),
    }));
  }, [catBySlug, lang]);

  const load = useCallback(async () => {
    setError(null);
    // Never invent a country (no Haiti hardcode). Prefer staff marketplace / All → profile → GPS.
    const country = browse.allCountries
      ? ""
      : String(browse.country || user?.country || marketCountry || locLabel || "").trim();
    setNeedsCountry(!country && !browse.allCountries);
    try {
      const [storeRows, cats] = await Promise.all([
        country || browse.allCountries
          ? fetchAutopartsStores(
              {
                country: country || undefined,
                allCountries: browse.allCountries,
                city: manualCity || undefined,
                // Fetch the full approved-store page (server caps at 100), then
                // sort client-side by GPS distance when available — not a geo DB query.
                limit: 100,
              },
              { token },
            )
          : Promise.resolve([] as AutopartsStore[]),
        fetchAutopartsCategories({ token }),
      ]);

      let withDist = storeRows.map((s) => ({ ...s }));
      if (coords) {
        withDist = withDist
          .map((s) => ({
            ...s,
            distanceKm: distanceKmBetween(coords, {
              latitude: s.latitude,
              longitude: s.longitude,
            }),
          }))
          .sort((a, b) => {
            if (a.distanceKm == null && b.distanceKm == null) return 0;
            if (a.distanceKm == null) return 1;
            if (b.distanceKm == null) return -1;
            return a.distanceKm - b.distanceKm;
          });
      }
      setStores(withDist);
      setCategories(cats);
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Could not load stores");
      setStores([]);
    }
  }, [token, user?.country, marketCountry, browse.country, browse.allCountries, locLabel, manualCity, coords, t]);

  useEffect(() => {
    if (!marketReady) return;
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load, marketReady]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" || cancelled) {
          if (!cancelled) setShowManualLoc(true);
          return;
        }
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (cancelled) return;
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        const places = await Location.reverseGeocodeAsync({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        const place = places[0];
        if (place) {
          const country = place.country || place.isoCountryCode || "";
          const city = place.city || place.subregion || "";
          if (city) setManualCity(city);
          if (country) setLocLabel(country);
        }
      } catch {
        if (!cancelled) setShowManualLoc(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      setBannerIndex((i) => {
        const next = (i + 1) % AUTOPARTS_BANNER_SLIDES.length;
        bannerRef.current?.scrollTo({ x: next * BANNER_WIDTH, animated: true });
        return next;
      });
    }, 5000);
    return () => clearInterval(id);
  }, []);

  function onBannerScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / BANNER_WIDTH);
    if (idx !== bannerIndex && idx >= 0 && idx < AUTOPARTS_BANNER_SLIDES.length) {
      setBannerIndex(idx);
    }
  }

  function runSearch() {
    const query = q.trim();
    const search = new URLSearchParams({ search: "1" });
    if (query) search.set("q", query);
    router.push(`/autoparts/categories?${search}` as any);
  }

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
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Search */}
        <View style={styles.searchRow}>
          <View style={styles.searchField}>
            <Feather name="search" size={16} color={T.muted} />
            <TextInput
              style={styles.searchInput}
              value={q}
              onChangeText={setQ}
              placeholder={
                t("autoparts_searchPlaceholder") ||
                "Search parts, OEM, brand, or part number..."
              }
              placeholderTextColor={T.muted}
              returnKeyType="search"
              onSubmitEditing={runSearch}
            />
          </View>
          <Pressable testID="auto-index-e191c9fe" style={styles.searchBtn} onPress={runSearch}>
            <Text style={styles.searchBtnText}>{t("autoparts_searchBtn") || "Search"}</Text>
          </Pressable>
        </View>

        {/* Photo + unified Scan Code */}
        <View style={styles.scanRow}>
          <Pressable
            testID="auto-index-f561a3df"
            style={[styles.scanCard, { backgroundColor: T.photoCard }]}
            accessibilityHint={t("autoparts_searchByPhotoSub") || "Take or upload a part photo"}
            onPress={() => router.push("/smart-scan?mode=photo&module=autoparts" as any)}
          >
            <View style={[styles.scanIconWrap, { backgroundColor: "rgba(40,122,85,0.12)" }]}>
              <Feather name="camera" size={18} color={T.greenSoft} />
            </View>
            <Text style={styles.scanTitle}>{t("autoparts_searchByPhoto") || "Search by Photo"}</Text>
          </Pressable>
          <Pressable
            testID="auto-index-91d850d5"
            style={[styles.scanCard, { backgroundColor: T.barcodeCard }]}
            accessibilityHint={t("autoparts_scanCodeSub") || "Barcode or QR — auto detect"}
            onPress={() => router.push("/smart-scan?mode=code&module=autoparts" as any)}
          >
            <View style={[styles.scanIconWrap, { backgroundColor: "rgba(15,23,42,0.08)" }]}>
              <Feather name="maximize" size={18} color={T.ink} />
            </View>
            <Text style={styles.scanTitle}>{t("autoparts_scanCode") || "Scan Code"}</Text>
          </Pressable>
        </View>

        {/* Popular Categories */}
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>
            {t("autoparts_popularCategories") || "Popular Categories"}
          </Text>
          <Pressable testID="auto-index-ccf4493a" onPress={() => router.push("/autoparts/categories?all=1" as any)}>
            <Text style={styles.seeAll}>
              {(t("autoparts_seeAllCount") || "See All ({count}) >").replace(
                "{count}",
                String(categories.length || AUTOPARTS_HOME_CATEGORY_SLUGS.length),
              )}
            </Text>
          </Pressable>
        </View>

        <View style={styles.catGrid}>
          {homeCats.map((c) => (
            <Pressable testID="auto-index-b4c095dc"
              key={c.slug}
              style={styles.catTile}
              onPress={() => router.push(`/autoparts/categories?c=${encodeURIComponent(c.slug)}` as any)}
            >
              <Image source={localAutopartsCategoryImage(c.slug)} style={styles.catImg} contentFit="cover" />
              <Text style={styles.catLabel} numberOfLines={2}>
                {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Promotional banner carousel */}
        <View style={styles.bannerWrap}>
          <ScrollView
            ref={bannerRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onBannerScroll}
            decelerationRate="fast"
            snapToInterval={BANNER_WIDTH}
          >
            {AUTOPARTS_BANNER_SLIDES.map((slide) => {
              const headline = t(slide.headlineKey) || slide.headlineFallback;
              const highlight = slide.highlightFallback;
              const parts = headline.includes(highlight)
                ? headline.split(highlight)
                : [headline, ""];
              return (
                <View key={slide.id} style={[styles.bannerSlide, { width: BANNER_WIDTH }]}>
                  <Image
                    source={{ uri: slide.image }}
                    style={StyleSheet.absoluteFillObject}
                    contentFit="cover"
                  />
                  <View style={styles.bannerOverlay} />
                  <View style={styles.bannerCopy}>
                    <Text style={styles.bannerTitle}>
                      {parts[0]}
                      {parts[1] !== undefined && highlight ? (
                        <Text style={styles.bannerHighlight}>{highlight}</Text>
                      ) : null}
                      {parts[1] || ""}
                    </Text>
                    <Text style={styles.bannerBody}>
                      {t(slide.bodyKey) || slide.bodyFallback}
                    </Text>
                    <Pressable testID="auto-index-858f6738"
                      style={styles.bannerCta}
                      onPress={() => router.push("/autoparts/categories" as any)}
                    >
                      <Text style={styles.bannerCtaText}>
                        {(t(slide.ctaKey) || slide.ctaFallback) + " →"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.dots}>
            {AUTOPARTS_BANNER_SLIDES.map((s, i) => (
              <View key={s.id} style={[styles.dot, i === bannerIndex && styles.dotActive]} />
            ))}
          </View>
        </View>

        {/* Nearby stores */}
        <View style={[styles.sectionHead, { marginTop: 18 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.vehicleTitleRow}>
              <Feather name="map-pin" size={14} color={T.green} />
              <Text style={styles.sectionTitle}>
                {t("autoparts_nearbyStores") || "Nearby Auto Parts Stores"}
              </Text>
            </View>
            <Text style={styles.nearbySub}>
              {coords
                ? (t("autoparts_nearbyStoresSorted") ||
                    "Sorted by distance from your location (preview of approved stores)")
                : (t("autoparts_nearbyStoresSub") || "Stores near your location")}
              {manualCity ? ` · ${manualCity}` : ""}
            </Text>
          </View>
          <Pressable testID="auto-index-f0dd7f44" onPress={() => router.push("/autoparts/stores" as any)}>
            <Text style={styles.seeAll}>{(t("autoparts_seeAll") || "See All") + " >"}</Text>
          </Pressable>
        </View>

        {showManualLoc ? (
          <View style={styles.manualLoc}>
            <TextInput
              style={styles.manualInput}
              value={manualCity}
              onChangeText={setManualCity}
              placeholder={t("autoparts_manualCity") || "City / commune"}
              placeholderTextColor={T.muted}
            />
            <Pressable testID="auto-index-529a1b26"
              style={styles.manualBtn}
              onPress={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
            >
              <Text style={styles.manualBtnText}>{t("autoparts_applyLocation") || "Apply"}</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <View style={styles.empty}>
            <Text style={styles.err}>{t("autoparts_loadError")}</Text>
            <Pressable testID="auto-index-cce3f569"
              style={styles.retryBtn}
              onPress={() => {
                setLoading(true);
                void load().finally(() => setLoading(false));
              }}
            >
              <Text style={styles.retryText}>{t("autoparts_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : needsCountry ? (
          <View style={styles.empty} testID="autoparts-hub-country-required">
            <Text style={styles.emptyTitle}>
              {t("autoparts_countryRequiredTitle") || "Select a country"}
            </Text>
            <Text style={styles.emptyBody}>
              {t("autoparts_countryRequiredBody") ||
                "Choose your marketplace country or enable location to see nearby Auto Parts stores. We never invent a country."}
            </Text>
            <Pressable
              testID="autoparts-hub-open-settings"
              style={styles.retryBtn}
              onPress={() => router.push("/settings" as any)}
            >
              <Text style={styles.retryText}>{t("autoparts_settings") || "Settings"}</Text>
            </Pressable>
          </View>
        ) : stores.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {t("autoparts_emptyStoresTitle") || "No stores yet"}
            </Text>
            <Text style={styles.emptyBody}>
              {t("autoparts_emptyStoresBody") ||
                "Approved Auto Parts stores for your country will appear here."}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingVertical: 8 }}
          >
            {stores.map((store) => {
              const hasRating = (store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0;
              const img = store.coverUrl || store.logoUrl;
              return (
                <Pressable testID="auto-index-95fe6df9"
                  key={store.id}
                  style={styles.storeCard}
                  onPress={() => router.push(`/autoparts/${store.id}` as any)}
                >
                  <View style={styles.storeThumb}>
                    {img ? (
                      <Image source={{ uri: img }} style={styles.storeThumbImg} contentFit="cover" />
                    ) : (
                      <Text style={styles.storeLetter}>{store.name.slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={styles.storeNameRow}>
                    <Text style={styles.storeName} numberOfLines={1}>
                      {store.name}
                    </Text>
                    {store.identityVerifiedBadge ? (
                      <Feather name="check-circle" size={14} color={T.greenBright} />
                    ) : null}
                  </View>
                  {hasRating ? (
                    <Text style={styles.storeRating}>
                      ★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})
                    </Text>
                  ) : (
                    <Text style={styles.storeMeta}>
                      {t("autoparts_noRatingsYet") || "No ratings yet"}
                    </Text>
                  )}
                  {store.distanceKm != null ? (
                    <Text style={styles.storeMeta}>{store.distanceKm} km</Text>
                  ) : null}
                  <Text style={styles.storeMeta} numberOfLines={1}>
                    {[store.city, store.country].filter(Boolean).join(", ")}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </ScrollView>

    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  bannerWrap: { marginBottom: 14 },
  bannerSlide: {
    height: 168,
    borderRadius: 16,
    overflow: "hidden",
    marginRight: 0,
  },
  bannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(6, 24, 16, 0.55)",
  },
  bannerCopy: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    maxWidth: "72%",
  },
  bannerTitle: { color: T.white, fontSize: 20, fontWeight: "900", lineHeight: 26 },
  bannerHighlight: { color: T.greenBright },
  bannerBody: { color: "rgba(255,255,255,0.88)", fontSize: 12, marginTop: 6, lineHeight: 16 },
  bannerCta: {
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: T.orange,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerCtaText: { color: T.white, fontSize: 12, fontWeight: "800" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#CBD5E1" },
  dotActive: { backgroundColor: T.greenBright },

  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  searchField: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  searchInput: { flex: 1, fontSize: 14, color: T.ink, paddingVertical: 0, fontWeight: "400" },
  searchBtn: {
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  searchBtnText: { color: T.white, fontWeight: "700", fontSize: 13 },

  scanRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  scanCard: {
    flexDirection: "row",
    flex: 1,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 8,
    minHeight: 64,
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(11,57,41,0.08)",
  },
  scanIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  scanTitle: {
    flexShrink: 1, fontSize: 13, fontWeight: "700", color: T.ink, textAlign: "center" },

  vehicleTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },

  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: T.ink },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.greenSoft },
  nearbySub: { fontSize: 11, color: T.muted, marginTop: 2 },

  catGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  catTile: {
    width: "31.5%",
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
    paddingBottom: 6,
  },
  catImg: { width: "100%", aspectRatio: 1, backgroundColor: T.blushSoft },
  catLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    textAlign: "center",
    marginTop: 4,
    paddingHorizontal: 2,
  },

  storeCard: {
    width: 168,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
    paddingBottom: 10,
  },
  storeThumb: {
    width: "100%",
    height: 96,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  storeThumbImg: { width: "100%", height: "100%" },
  storeLetter: { fontSize: 28, fontWeight: "900", color: T.green },
  storeNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  storeName: { flex: 1, fontSize: 13, fontWeight: "800", color: T.ink },
  storeRating: { paddingHorizontal: 10, marginTop: 4, fontSize: 12, fontWeight: "700", color: T.ink },
  storeMeta: { paddingHorizontal: 10, marginTop: 2, fontSize: 11, color: T.muted },

  manualLoc: { flexDirection: "row", gap: 8, marginBottom: 8 },
  manualInput: {
    flex: 1,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: T.ink,
  },
  manualBtn: {
    backgroundColor: T.greenSoft,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  manualBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },

  registerCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    minHeight: 48,
    marginBottom: 12,
  },
  registerTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  registerBody: { fontSize: 12, color: T.muted, marginTop: 2 },
  registerPill: { backgroundColor: T.orange, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, maxWidth: "44%" },
  registerPillText: { color: T.white, fontSize: 11, fontWeight: "800", textAlign: "center" },

  empty: { padding: 20, alignItems: "center" },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", marginTop: 6 },
  err: { color: "#B91C1C", fontSize: 13, textAlign: "center" },
  retryBtn: {
    marginTop: 10,
    backgroundColor: T.green,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: { color: T.white, fontWeight: "800", fontSize: 12 },


});
