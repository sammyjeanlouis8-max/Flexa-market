import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { RestaurantFeaturedCard } from "@/components/restaurant/RestaurantFeaturedCard";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { RESTAURANT_HOME_CUISINES } from "@/lib/restaurantHomeCatalog";
import { fetchRestaurantLaunch, fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";
import { isRestaurantCountryHardDisabled } from "@/lib/restaurantCountryPolicy";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { RESTAURANT_COLORS, restaurantTheme as T } from "@/lib/restaurantTheme";

const HORIZONTAL_PADDING = 16;
const GAP = 12;

export default function RestaurantHubScreen() {
  const { t } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"auth" | "restricted" | "load" | "empty" | "country" | null>(null);
  const [disclaimer, setDisclaimer] = useState("");
  const requestVersion = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const browse = resolveStaffBrowseCountry({ user, marketCountry });

  const localizedDisclaimer = useMemo(() => {
    if (!disclaimer) return "";
    if (/managed directly by this business|delivery is managed/i.test(disclaimer)) {
      return tx(
        "restaurant_deliveryManagedByBusiness",
        "Delivery is managed directly by this business.",
      );
    }
    return disclaimer;
  }, [disclaimer, t]);

  const countryBlocked =
    !browse.allCountries && browse.country
      ? isRestaurantCountryHardDisabled(browse.country)
      : false;

  const columns = width >= 1024 ? 3 : width >= 768 ? 2 : 1;
  const cardWidth = Math.floor(
    (width - HORIZONTAL_PADDING * 2 - GAP * (columns - 1)) / columns,
  );
  const railCardWidth = Math.floor(width * 0.78);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(q.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const launch = await fetchRestaurantLaunch({ token });
        if (!cancelled) setDisclaimer(launch.fulfillmentDisclaimer || "");
      } catch {
        if (!cancelled) setDisclaimer("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, browse.country, browse.allCountries]);

  const loadRestaurants = useCallback(async () => {
    const version = ++requestVersion.current;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError(null);
    try {
      if (countryBlocked) {
        if (version !== requestVersion.current) return;
        setRows([]);
        setError("country");
        return;
      }
      const list = await fetchRestaurants(
        {
          q: debouncedQuery || undefined,
          country: browse.country,
          allCountries: browse.allCountries,
          status: "published",
          menuPreview: true,
          sortBy: "rating",
        },
        { token, signal: ac.signal },
      );
      if (version !== requestVersion.current) return;
      setRows(list);
      setError(list.length === 0 ? "empty" : null);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      if (e?.name === "AbortError") return;
      setRows([]);
      const raw = String(e?.message || "");
      if (/401|unauthorized/i.test(raw)) setError("auth");
      else if (/403|COUNTRY_|restricted|disabled|not available/i.test(raw)) setError("restricted");
      else setError("load");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [token, browse.country, browse.allCountries, debouncedQuery, countryBlocked]);

  useEffect(() => {
    void loadRestaurants();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadRestaurants]);

  const openNow = useMemo(
    () =>
      rows
        .filter(
          (restaurant) =>
            !restaurant.temporarilyClosed
            && (restaurant.openNow || restaurant.isOpenNow),
        )
        .slice(0, 6),
    [rows],
  );

  const featured = useMemo(() => {
    const openIds = new Set(openNow.map((restaurant) => restaurant.id));
    const rest = rows.filter((restaurant) => !openIds.has(restaurant.id));
    // Prefer non-overlapping set; if catalog is tiny, fall back so discovery still works.
    const pool = rest.length >= 3 ? rest : rows;
    return pool.slice(0, 8);
  }, [rows, openNow]);

  const nearby = useMemo(() => {
    const used = new Set([...openNow, ...featured].map((r) => r.id));
    return rows.filter((r) => !used.has(r.id)).slice(0, 8);
  }, [rows, openNow, featured]);

  const friendlyError =
    error === "auth"
      ? tx("restaurant_authRequired", "Sign in to browse Flexa Restaurant.")
      : error === "restricted" || error === "country"
        ? tx("restaurant_countryDisabled", "Flexa Restaurant is not available in your country.")
        : error === "load"
          ? tx("restaurant_loadError", "Unable to load restaurants. Please try again.")
          : null;

  const onSearchSubmit = () => {
    const next = q.trim();
    if (next) {
      router.push(`/restaurant/discover?q=${encodeURIComponent(next)}` as any);
    } else {
      router.push("/restaurant/discover" as any);
    }
  };

  return (
    <RestaurantShell scroll={false} showHeaderAdd={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadRestaurants().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        testID="restaurant-home"
      >
        <Text style={styles.freeNote} testID="restaurant-free-launch-note">
          {tx(
            "restaurant_freeLaunchNote",
            "Free launch · restaurants keep 100% of sales · no Flexa commission.",
          )}
        </Text>
        {localizedDisclaimer ? (
          <Text style={styles.disclaimer}>{localizedDisclaimer}</Text>
        ) : null}

        <View style={styles.locationRow} testID="restaurant-delivery-location">
          <Feather name="map-pin" size={14} color={RESTAURANT_COLORS.primary} />
          <Text style={styles.locationText} numberOfLines={1}>
            {browse.country || tx("restaurant_browseLocation", "Your area")}
          </Text>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Feather name="search" size={16} color={T.muted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={tx(
                "restaurant_searchPlaceholder",
                "Search restaurants, cuisines or dishes…",
              )}
              placeholderTextColor={T.muted}
              style={styles.searchInput}
              returnKeyType="search"
              onSubmitEditing={onSearchSubmit}
              testID="restaurant-home-search"
            />
          </View>
          <Pressable style={styles.searchBtn} onPress={onSearchSubmit} testID="restaurant-home-search-btn">
            <Feather name="search" size={16} color={T.white} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cuisineRow}
          testID="restaurant-cuisine-grid"
        >
          {RESTAURANT_HOME_CUISINES.map((c) => (
            <Pressable
              key={c.slug}
              style={styles.cuisineItem}
              onPress={() =>
                router.push(
                  `/restaurant/discover?cuisine=${encodeURIComponent(c.cuisineQuery)}` as any,
                )}
              testID={`restaurant-home-cuisine-${c.slug}`}
            >
              <Image source={{ uri: c.image }} style={styles.cuisineImg} contentFit="cover" />
              <Text style={styles.cuisineLabel} numberOfLines={2}>
                {t(c.labelKey) || c.fallback}
              </Text>
            </Pressable>
          ))}
          <Pressable
            style={styles.cuisineItem}
            onPress={() => router.push("/restaurant/discover" as any)}
            testID="restaurant-home-cuisine-more"
          >
            <View style={[styles.cuisineImg, styles.cuisineMore]}>
              <Feather name="grid" size={22} color={T.accent} />
            </View>
            <Text style={styles.cuisineLabel} numberOfLines={2}>
              {t("restaurant_moreCuisines") || "More Cuisines"}
            </Text>
          </Pressable>
        </ScrollView>

        {friendlyError ? (
          <View style={styles.errBox}>
            <Text style={styles.err}>{friendlyError}</Text>
            <Pressable style={styles.retry} onPress={() => void loadRestaurants()}>
              <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} testID="restaurant-home-loading" />
        ) : error === "empty" || rows.length === 0 ? (
          <View style={styles.empty} testID="restaurant-home-empty">
            <Text style={styles.emptyTitle}>
              {debouncedQuery
                ? (t("restaurant_noSearchResults") || "No matching restaurants")
                : (t("restaurant_emptyAreaTitle") || "No restaurants available in your area")}
            </Text>
            <Text style={styles.emptyBody}>
              {t("restaurant_emptyAreaBody") || "Change location or list your kitchen from your profile."}
            </Text>
            <Pressable
              style={styles.secondaryCta}
              onPress={() => router.push("/restaurant/owner" as any)}
              testID="restaurant-home-owner-link"
            >
              <Text style={styles.secondaryCtaText}>
                {t("restaurant_myRestaurant") || "Mon restaurant"}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {openNow.length > 0 ? (
              <>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionBar} />
                  <Text style={styles.sectionTitle}>{t("restaurant_openNow") || "Open Now"}</Text>
                  <Pressable
                    onPress={() => router.push("/restaurant/map" as any)}
                    hitSlop={8}
                    testID="restaurant-home-map"
                  >
                    <Text style={styles.viewAll}>{t("restaurant_viewMap") || "View map"} →</Text>
                  </Pressable>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rail}
                  testID="restaurant-open-rail"
                >
                  {openNow.map((r) => (
                    <RestaurantFeaturedCard
                      key={`open-${r.id}`}
                      restaurant={r}
                      width={railCardWidth}
                      compact
                    />
                  ))}
                </ScrollView>
              </>
            ) : null}

            {featured.length > 0 ? (
              <>
                <View style={[styles.sectionHead, { marginTop: 18 }]}>
                  <View style={styles.sectionBar} />
                  <Text style={styles.sectionTitle}>
                    {t("restaurant_featured") || "Featured Restaurants"}
                  </Text>
                  <Pressable onPress={() => router.push("/restaurant/discover" as any)} hitSlop={8}>
                    <Text style={styles.viewAll}>{t("restaurant_viewAll") || "View All"} →</Text>
                  </Pressable>
                </View>
                <View style={styles.grid} testID="restaurant-featured-grid">
                  {featured.map((r) => (
                    <RestaurantFeaturedCard key={r.id} restaurant={r} width={cardWidth} />
                  ))}
                </View>
              </>
            ) : null}

            {nearby.length > 0 ? (
              <>
                <View style={[styles.sectionHead, { marginTop: 18 }]}>
                  <View style={styles.sectionBar} />
                  <Text style={styles.sectionTitle}>
                    {t("restaurant_nearby") || "Nearby"}
                  </Text>
                </View>
                <View style={styles.grid} testID="restaurant-nearby-grid">
                  {nearby.map((r) => (
                    <RestaurantFeaturedCard key={`near-${r.id}`} restaurant={r} width={cardWidth} />
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: HORIZONTAL_PADDING, paddingTop: 12, paddingBottom: 32 },
  freeNote: {
    fontSize: 11,
    fontWeight: "700",
    color: T.accent,
    marginBottom: 6,
  },
  disclaimer: { fontSize: 11, color: T.muted, marginBottom: 10, lineHeight: 15 },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  locationText: { flex: 1, fontSize: 13, fontWeight: "700", color: RESTAURANT_COLORS.text },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
  },
  searchInput: { flex: 1, color: T.ink, fontSize: 13, fontWeight: "600", padding: 0 },
  searchBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: T.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  cuisineRow: { gap: 12, paddingBottom: 14 },
  cuisineItem: { width: 72, alignItems: "center", gap: 6 },
  cuisineImg: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  cuisineMore: { alignItems: "center", justifyContent: "center", backgroundColor: T.white },
  cuisineLabel: { fontSize: 10, fontWeight: "700", color: T.ink, textAlign: "center", lineHeight: 13 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  sectionBar: { width: 3, height: 16, borderRadius: 2, backgroundColor: T.forest },
  sectionTitle: { flex: 1, fontSize: 16, fontWeight: "900", color: T.ink },
  viewAll: { fontSize: 12, fontWeight: "800", color: T.accent },
  rail: { gap: GAP, paddingBottom: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  errBox: {
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    gap: 8,
  },
  err: { color: T.danger, fontWeight: "700", fontSize: 12 },
  retry: {
    alignSelf: "flex-start",
    backgroundColor: T.white,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: { fontWeight: "800", color: T.accent },
  empty: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 16,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: "900", color: T.ink },
  emptyBody: { fontSize: 12, color: T.muted, lineHeight: 17 },
  secondaryCta: {
    marginTop: 8,
    alignSelf: "flex-start",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.forest,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  secondaryCtaText: { color: T.forest, fontWeight: "800", fontSize: 13 },
});
