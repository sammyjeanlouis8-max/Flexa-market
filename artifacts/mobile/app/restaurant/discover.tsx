import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { restaurantCanonicalId, uniqueByCanonicalId } from "@/lib/restaurantHomeDedupe";
import { fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

import { isHomeKitchenAvailable } from "@/lib/restaurantCountryPolicy";

const CATEGORIES = [
  { id: "all", labelKey: "restaurant_catAll", photo: require("../../assets/restaurant/categories/all.webp") },
  { id: "traditional", labelKey: "restaurant_catRestaurants", photo: require("../../assets/restaurant/categories/restaurants.webp") },
  { id: "home_kitchen", labelKey: "restaurant_catHomeKitchen", photo: require("../../assets/restaurant/categories/home-kitchen.webp") },
  { id: "food_truck", labelKey: "restaurant_catFoodTruck", photo: require("../../assets/restaurant/categories/food-truck.webp") },
  { id: "bakery", labelKey: "restaurant_catBakery", photo: require("../../assets/restaurant/categories/bakery.webp") },
  { id: "catering", labelKey: "restaurant_catCatering", photo: require("../../assets/restaurant/categories/catering.webp") },
] as const;

export default function RestaurantDiscoverScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; cuisine?: string; openNow?: string }>();
  const initialQ = typeof params.q === "string" ? params.q : Array.isArray(params.q) ? params.q[0] : "";
  const initialCuisine =
    typeof params.cuisine === "string"
      ? params.cuisine
      : Array.isArray(params.cuisine)
        ? params.cuisine[0]
        : "";
  const [q, setQ] = useState(initialQ || "");
  const [cuisine, setCuisine] = useState(initialCuisine || "");
  const [businessType, setBusinessType] = useState("all");
  const [openNow, setOpenNow] = useState(params.openNow === "1");
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"auth" | "restricted" | "load" | null>(null);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [radiusKm, setRadiusKm] = useState(40);
  const { country: marketCountry, setCountry: setMarketCountry } = useMarketplace();
  const staffBrowse = resolveStaffBrowseCountry({ user, marketCountry });
  const [country, setCountry] = useState(
    staffBrowse.allCountries ? "" : (staffBrowse.country || user?.country || "Haiti"),
  );
  const [allCountries, setAllCountries] = useState(staffBrowse.allCountries || staffBrowse.staffBrowse);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [previewAsCustomer, setPreviewAsCustomer] = useState(false);
  const [adminStatus, setAdminStatus] = useState<string>("all");

  const homeKitchenAvailable = isHomeKitchenAvailable(user?.country || country) && isHomeKitchenAvailable(country);
  useEffect(() => {
    if (!homeKitchenAvailable && businessType === "home_kitchen") setBusinessType("all");
  }, [homeKitchenAvailable, businessType]);

  useEffect(() => {
    if (initialQ) setQ(initialQ);
    if (initialCuisine) setCuisine(initialCuisine);
    if (params.openNow === "1") setOpenNow(true);
  }, [initialQ, initialCuisine, params.openNow]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" || cancelled) return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) {
          setLat(pos.coords.latitude);
          setLng(pos.coords.longitude);
        }
      } catch {
        /* manual country browse still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (businessType === "home_kitchen" && !homeKitchenAvailable) { setRows([]); setLoading(false); return; }
    try {
      const staffOps = staffBrowse.staffBrowse && !previewAsCustomer;
      const list = await fetchRestaurants(
        {
          q: q.trim() || undefined,
          cuisine: cuisine.trim() || undefined,
          country: allCountries ? undefined : (country || undefined),
          allCountries: allCountries || undefined,
          businessType: businessType === "all" ? undefined : businessType,
          openNow: openNow || undefined,
          menuPreview: true,
          // Super Admin ops: all statuses, no 40 km radius. Preview restores customer rules.
          status: staffOps
            ? (adminStatus !== "all" ? adminStatus : undefined)
            : "published",
          nearby: !staffOps && lat != null && lng != null,
          radiusKm: !staffOps && lat != null && lng != null ? radiusKm : undefined,
          lat: lat ?? undefined,
          lng: lng ?? undefined,
          sortBy: !staffOps && lat != null && lng != null ? "distance" : "rating",
          adminView: staffOps || undefined,
          includeAllStatuses: staffOps || undefined,
          skipDistance: staffOps || undefined,
          previewAsCustomer: previewAsCustomer || undefined,
        },
        { token },
      );
      setRows(uniqueByCanonicalId(list, (r) => restaurantCanonicalId(r)));
    } catch (e: any) {
      const raw = String(e?.message || "");
      const code = String(e?.code || "");
      if (/401|unauthorized/i.test(raw)) setError("auth");
      else if (
        /403|COUNTRY_|CATEGORY_|restricted|disabled|preview|not available|regulatory|approval/i.test(`${code} ${raw}`)
      ) {
        setError("restricted");
      } else setError("load");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [
    token,
    country,
    allCountries,
    q,
    cuisine,
    businessType,
    homeKitchenAvailable,
    openNow,
    lat,
    lng,
    radiusKm,
    staffBrowse.staffBrowse,
    previewAsCustomer,
    adminStatus,
  ]);

  useEffect(() => {
    if (staffBrowse.allCountries) {
      setAllCountries(true);
      setCountry("");
      return;
    }
    setAllCountries(false);
    if (staffBrowse.country) setCountry(staffBrowse.country);
    else if (user?.country) setCountry(user.country);
  }, [staffBrowse.allCountries, staffBrowse.country, user?.country]);

  async function useMyLocation() {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLat(pos.coords.latitude);
      setLng(pos.coords.longitude);
    } catch {
      /* keep manual country browse */
    }
  }

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(id);
  }, [load]);

  const staffOps = staffBrowse.staffBrowse && !previewAsCustomer;
  const title = useMemo(
    () =>
      staffOps
        ? t("restaurant_adminAllRestaurants") || "All restaurants (admin)"
        : t("restaurant_nearYou") || "Near You",
    [t, staffOps],
  );
  const openCount = useMemo(() => rows.filter((r) => r.openNow || r.isOpenNow).length, [rows]);

  return (
    <RestaurantShell title={t("restaurant_discoverTitle")} subtitle={t("restaurant_hubSubtitle")} scroll={false}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={styles.scrollContent}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("restaurant_discoverTitle")}</Text>
          <Text style={styles.heroTitle}>{t("restaurant_hubSubtitle")}</Text>
          <View style={styles.heroMeta}>
            <View style={styles.heroPill}>
              <Feather name="map-pin" size={13} color={FOREST_DARK} />
              <Text style={styles.heroPillText} numberOfLines={1}>
                {allCountries || (staffOps && !country)
                  ? t("restaurant_allCountries") || "All countries"
                  : country || "—"}
                {!staffOps && lat != null && lng != null ? ` · ${radiusKm} km` : ""}
                {staffOps ? ` · ${t("restaurant_adminNoRadius") || "no radius"}` : ""}
              </Text>
            </View>
            {!loading && rows.length > 0 ? (
              <View style={styles.heroPill}>
                <Feather name="compass" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>{rows.length} venues</Text>
              </View>
            ) : null}
          </View>
        </LinearGradient>

        <View style={styles.searchWrap}>
          <Feather name="search" size={18} color={T.muted} style={styles.searchIcon} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t("restaurant_searchPlaceholder")}
            placeholderTextColor={T.muted}
            style={styles.search}
          />
          {q.length > 0 ? (
            <Pressable testID="auto-discover-clear-q" onPress={() => setQ("")} hitSlop={8}>
              <Feather name="x-circle" size={18} color={T.muted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
          {CATEGORIES.filter((cat) => cat.id !== "home_kitchen" || homeKitchenAvailable).map((cat) => {
            const active = businessType === cat.id;
            return (
              <Pressable testID="auto-discover-cedf5978"
                key={cat.id}
                onPress={() => setBusinessType(cat.id)}
                style={[styles.cat, active && styles.catActive]}
              >
                <Image source={cat.photo} style={[styles.catPhoto, active && styles.catPhotoActive]} />
                <Text style={[styles.catText, active && styles.catTextActive]} numberOfLines={1}>
                  {t(cat.labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.filterRow}>
          <Pressable
            testID="restaurant-discover-map"
            style={styles.chip}
            onPress={() => router.push("/restaurant/map" as any)}
          >
            <Text style={styles.chipText}>{t("restaurant_viewMap") || "View map"}</Text>
          </Pressable>
          <Pressable testID="auto-discover-6f2b99f5" style={[styles.chip, openNow && styles.chipOn]} onPress={() => setOpenNow((v) => !v)}>
            <Feather name="clock" size={13} color={openNow ? T.white : FOREST_DARK} />
            <Text style={[styles.chipText, openNow && styles.chipTextOn]}>{t("restaurant_openNow")}</Text>
          </Pressable>
          {staffBrowse.staffBrowse ? (
            <Pressable
              testID="restaurant-preview-as-customer"
              style={[styles.chip, previewAsCustomer && styles.chipOn]}
              onPress={() => setPreviewAsCustomer((v) => !v)}
            >
              <Feather name="eye" size={13} color={previewAsCustomer ? T.white : FOREST_DARK} />
              <Text style={[styles.chipText, previewAsCustomer && styles.chipTextOn]}>
                {t("restaurant_previewAsCustomer") || "Preview"}
              </Text>
            </Pressable>
          ) : null}
          {!loading && rows.length > 0 && openCount > 0 ? (
            <View style={styles.countChip}>
              <Text style={styles.countChipText}>
                {openCount} {t("restaurant_openNow")}
              </Text>
            </View>
          ) : null}
        </View>

        {staffOps ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {(
              [
                ["all", t("restaurant_statusAll") || "All statuses"],
                ["published", "Published"],
                ["under_review", "In review"],
                ["suspended", "Suspended"],
                ["rejected", "Rejected"],
                ["draft", "Unpublished"],
              ] as const
            ).map(([id, label]) => (
              <Pressable
                key={id}
                testID={`restaurant-admin-status-${id}`}
                style={[styles.chip, adminStatus === id && styles.chipOn]}
                onPress={() => setAdminStatus(id)}
              >
                <Text style={[styles.chipText, adminStatus === id && styles.chipTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <Text style={styles.section}>
          {title}
          {!loading && !error ? ` (${rows.length})` : ""}
        </Text>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error === "load" ? (
          <View style={styles.emptyCard}>
            <Feather name="alert-circle" size={22} color="#b91c1c" />
            <Text style={styles.err}>Unable to load nearby businesses. Please try again.</Text>
            <Pressable testID="auto-discover-2c66851b" style={styles.retry} onPress={() => void load()}>
              <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : error || rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconTile}>
              <Feather name="coffee" size={22} color={FOREST_DARK} />
            </View>
            <Text style={styles.emptyTitle}>
              {error === "restricted"
                ? t("restaurant_countryDisabled") || "Flexa Restaurant is not available for this location."
                : error === "auth"
                  ? "Sign in to browse Flexa Restaurant (staff preview)."
                  : t("restaurant_emptyTitle") || "No restaurants available near you yet."}
            </Text>
            <Text style={styles.muted}>
              {t("restaurant_emptyBody") ||
                "Try another location, expand your search, or browse available businesses."}
            </Text>
            {showLocationPicker ? (
              <View style={styles.row}>
                {staffBrowse.staffBrowse ? (
                  <Pressable
                    testID="restaurant-country-all"
                    style={[styles.chip, allCountries && styles.chipOn]}
                    onPress={() => {
                      setAllCountries(true);
                      setCountry("");
                      void setMarketCountry("__ALL__");
                      setShowLocationPicker(false);
                    }}
                  >
                    <Text style={[styles.chipText, allCountries && styles.chipTextOn]}>
                      🌍 All Countries
                    </Text>
                  </Pressable>
                ) : null}
                {["Haiti", "United States", "Canada", "Dominican Republic"].map((c) => (
                  <Pressable testID="auto-discover-ad20b958"
                    key={c}
                    style={[styles.chip, !allCountries && country === c && styles.chipOn]}
                    onPress={() => {
                      setAllCountries(false);
                      setCountry(c);
                      void setMarketCountry(c);
                      setShowLocationPicker(false);
                    }}
                  >
                    <Text style={[styles.chipText, !allCountries && country === c && styles.chipTextOn]}>{c}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.emptyActions}>
              <Pressable testID="auto-discover-bf6496d2" style={styles.secondaryBtn} onPress={() => setShowLocationPicker(true)}>
                <Feather name="globe" size={14} color={FOREST} />
                <Text style={styles.secondaryBtnText}>
                  {t("restaurant_changeLocation") || "Change location"}
                </Text>
              </Pressable>
              <Pressable testID="auto-discover-8d8d4a98"
                style={styles.secondaryBtn}
                onPress={() => setRadiusKm((r) => Math.min(200, r + 20))}
              >
                <Feather name="maximize" size={14} color={FOREST} />
                <Text style={styles.secondaryBtnText}>
                  {t("restaurant_expandRadius") || "Expand search radius"}
                </Text>
              </Pressable>
              <Pressable testID="auto-discover-736d0ba7" style={styles.secondaryBtn} onPress={() => void useMyLocation()}>
                <Feather name="navigation" size={14} color={FOREST} />
                <Text style={styles.secondaryBtnText}>
                  {t("restaurant_useMyLocation") || "Use my current location"}
                </Text>
              </Pressable>
              <Pressable testID="auto-discover-24612270" style={styles.retry} onPress={() => router.push("/restaurant" as any)}>
                <Text style={styles.retryText}>
                  {t("restaurant_browseAvailable") || "Browse available businesses"}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-discover-874faaa8" key={restaurantCanonicalId(r)} style={styles.card} onPress={() => router.push(`/restaurant/${r.id}` as any)}>
              <View style={styles.cardRow}>
                <View style={styles.thumb}>
                  {(r.coverUrl || r.menuPreview?.[0]?.photos?.[0]) ? (
                    <Image
                      source={{ uri: (r.coverUrl || r.menuPreview![0].photos[0]) as string }}
                      style={styles.thumbImg}
                    />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Feather name="image" size={20} color={FOREST} />
                    </View>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{r.name}</Text>
                  <View style={styles.metaRow}>
                    <Feather name="star" size={12} color={ORANGE} />
                    <Text style={styles.muted}>
                      {(r.avgRating ?? 0) > 0
                        ? `${(r.avgRating ?? 0).toFixed(1)} (${r.ratingCount ?? 0})`
                        : r.businessType || "—"}
                      {r.cuisineTags?.[0] ? ` · ${r.cuisineTags[0]}` : ""}
                    </Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Feather name="map-pin" size={12} color={T.muted} />
                    <Text style={styles.muted} numberOfLines={1}>
                      {r.serviceArea || r.publicPickupAddress || `${r.city}, ${r.country}`}
                    </Text>
                  </View>
                  <Text style={[styles.badge, r.openNow || r.isOpenNow ? styles.badgeOpen : null]}>
                    {r.openNow || r.isOpenNow ? t("restaurant_openNow") : t("restaurant_closed")}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color="#CBD5E1" style={{ alignSelf: "center" }} />
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 28 },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 16, fontWeight: "700", color: MINT, lineHeight: 22 },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: "100%",
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  searchIcon: { marginRight: 8 },
  search: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
  },
  cats: { gap: 10, paddingBottom: 8 },
  cat: {
    width: 82,
    backgroundColor: T.white,
    borderRadius: 16,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    gap: 6,
  },
  catActive: { backgroundColor: FOREST, borderColor: FOREST },
  catPhoto: { width: 56, height: 56, borderRadius: 12 },
  catPhotoActive: { borderWidth: 2, borderColor: MINT },
  catText: { fontSize: 11, fontWeight: "800", color: T.ink, textAlign: "center" },
  catTextActive: { color: T.white },
  filterRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  chipOn: { backgroundColor: FOREST, borderColor: FOREST },
  chipText: { color: FOREST_DARK, fontWeight: "800", fontSize: 12 },
  chipTextOn: { color: T.white },
  countChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  countChipText: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  section: { fontSize: 16, fontWeight: "800", color: FOREST_DARK, marginTop: 8, marginBottom: 8 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardRow: { flexDirection: "row", gap: 12 },
  thumb: {
    width: 88,
    height: 88,
    borderRadius: 14,
    backgroundColor: MINT,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  thumbImg: { width: "100%", height: "100%" },
  thumbPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  muted: { color: T.muted, fontSize: 12, flex: 1 },
  badge: {
    alignSelf: "flex-start",
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
    color: "#64748B",
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  badgeOpen: { backgroundColor: MINT, color: FOREST_DARK, borderWidth: 1, borderColor: "#A7F3D0" },
  err: { color: "#b91c1c", marginTop: 8, fontWeight: "800" },
  emptyCard: {
    marginTop: 8,
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
  },
  emptyIconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyTitle: { color: T.ink, fontWeight: "900", fontSize: 15 },
  emptyActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: FOREST,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: T.white,
  },
  secondaryBtnText: { color: FOREST, fontWeight: "800", fontSize: 12 },
  retry: {
    marginTop: 0,
    alignSelf: "flex-start",
    backgroundColor: ORANGE,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: T.white, fontWeight: "900", fontSize: 12 },
});