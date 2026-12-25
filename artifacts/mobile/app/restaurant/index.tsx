import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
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
import { RestaurantDishCard } from "@/components/restaurant/RestaurantDishCard";
import { RestaurantFeaturedCard } from "@/components/restaurant/RestaurantFeaturedCard";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { RESTAURANT_HERO_SLIDES } from "@/lib/restaurantHomeCatalog";
import {
  browseCategoryLabel,
  fallbackBrowseCategories,
  type BrowseCuisineCategory,
} from "@/lib/restaurantCountryCuisines";
import {
  dishCanonicalId,
  mergeUniqueById,
  restaurantCanonicalId,
  uniqueByCanonicalId,
} from "@/lib/restaurantHomeDedupe";
import {
  fetchRestaurantBrowseCategories,
  fetchRestaurantHomeFeed,
  fetchRestaurantLaunch,
  type HomeFeedDish,
  type Restaurant,
} from "@/lib/restaurantApi";
import { isRestaurantCountryHardDisabled } from "@/lib/restaurantCountryPolicy";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { RESTAURANT_COLORS, restaurantTheme as T } from "@/lib/restaurantTheme";

const HORIZONTAL_PADDING = 16;
const GAP = 12;

export default function RestaurantHubScreen() {
  const { t, lang } = useLanguage();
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
  const [selectedCuisine, setSelectedCuisine] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [openNow, setOpenNow] = useState(false);
  const [fulfillment, setFulfillment] = useState<"delivery" | "pickup" | "">("");
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [dailyMenu, setDailyMenu] = useState<HomeFeedDish[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"auth" | "restricted" | "load" | "empty" | "country" | null>(null);
  const [disclaimer, setDisclaimer] = useState("");
  const [bannerIndex, setBannerIndex] = useState(0);
  const [screenFocused, setScreenFocused] = useState(true);
  const requestVersion = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const [browseCategories, setBrowseCategories] = useState<BrowseCuisineCategory[]>(
    fallbackBrowseCategories(browse.country),
  );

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

  const nearbyCardWidth = Math.min(260, Math.max(168, Math.floor(width * 0.46)));
  const dishCardWidth = Math.min(180, Math.max(140, Math.floor(width * 0.38)));

  const banners = useMemo(() => {
    // Country-aware: Haiti may see Haitian promo; others get generic + list slides only.
    const country = String(browse.country || "").toLowerCase();
    const isHaiti = /haiti|haïti|ayiti/.test(country);
    return RESTAURANT_HERO_SLIDES.filter((s) => s.id !== "haitian" || isHaiti);
  }, [browse.country]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(q.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    setBrowseCategories(fallbackBrowseCategories(browse.country));
    void fetchRestaurantBrowseCategories(browse.country, { token })
      .then((rows) => {
        if (!cancelled && rows.length) setBrowseCategories(rows);
      })
      .catch(() => {
        if (!cancelled) setBrowseCategories(fallbackBrowseCategories(browse.country));
      });
    return () => {
      cancelled = true;
    };
  }, [browse.country, token]);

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

  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      return () => setScreenFocused(false);
    }, []),
  );

  useEffect(() => {
    if (!screenFocused || banners.length <= 1) return;
    const id = setInterval(() => {
      setBannerIndex((i) => (i + 1) % banners.length);
    }, 6000);
    return () => clearInterval(id);
  }, [screenFocused, banners.length]);

  const loadHome = useCallback(async (opts?: { append?: boolean }) => {
    const version = ++requestVersion.current;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    if (!opts?.append) setLoading(true);
    setError(null);
    try {
      if (countryBlocked) {
        if (version !== requestVersion.current) return;
        setRestaurants([]);
        setDailyMenu([]);
        setError("country");
        return;
      }
      const feed = await fetchRestaurantHomeFeed(
        {
          q: debouncedQuery || undefined,
          country: browse.country,
          allCountries: browse.allCountries,
          cuisine: selectedCuisine || undefined,
          openNow: openNow || undefined,
          fulfillment: fulfillment || undefined,
          restaurantLimit: 20,
          dishLimit: 20,
        },
        { token, signal: ac.signal },
      );
      if (version !== requestVersion.current) return;

      const nextRestaurants = uniqueByCanonicalId(feed.restaurants, restaurantCanonicalId);
      const nextDishes = uniqueByCanonicalId(
        feed.dailyMenu.map((d) => ({
          ...d,
          restaurantId: Number(d.restaurantId),
        })),
        dishCanonicalId,
      );

      if (opts?.append) {
        setRestaurants((prev) => mergeUniqueById(prev, nextRestaurants, restaurantCanonicalId));
        setDailyMenu((prev) => mergeUniqueById(prev, nextDishes, dishCanonicalId));
      } else {
        setRestaurants(nextRestaurants);
        setDailyMenu(nextDishes);
      }
      setError(nextRestaurants.length === 0 && nextDishes.length === 0 ? "empty" : null);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      if (e?.name === "AbortError") return;
      setRestaurants([]);
      setDailyMenu([]);
      const raw = String(e?.message || "");
      if (/401|unauthorized/i.test(raw)) setError("auth");
      else if (/403|COUNTRY_|restricted|disabled|not available/i.test(raw)) setError("restricted");
      else setError("load");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [
    token,
    browse.country,
    browse.allCountries,
    debouncedQuery,
    selectedCuisine,
    openNow,
    fulfillment,
    countryBlocked,
  ]);

  useEffect(() => {
    // Reset collections when query/country/category/filters change (TEST G/I).
    setRestaurants([]);
    setDailyMenu([]);
    void loadHome();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadHome]);

  const friendlyError =
    error === "auth"
      ? tx("restaurant_authRequired", "Sign in to browse Flexa Restaurant.")
      : error === "restricted" || error === "country"
        ? tx("restaurant_countryDisabled", "Flexa Restaurant is not available in your country.")
        : error === "load"
          ? tx("restaurant_loadError", "Unable to load restaurants. Please try again.")
          : null;

  const activeBanner = banners[bannerIndex] || banners[0] || null;

  const headerSearch = (
    <View style={styles.searchRow}>
      <View style={styles.searchBox}>
        <Feather name="search" size={16} color={T.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={tx(
            "restaurant_searchPlaceholder",
            "Rechercher un restaurant, un plat...",
          )}
          placeholderTextColor={T.muted}
          style={styles.searchInput}
          returnKeyType="search"
          onSubmitEditing={() => {
            const next = q.trim();
            if (next) {
              router.push(`/restaurant/discover?q=${encodeURIComponent(next)}` as any);
            }
          }}
          testID="restaurant-home-search"
        />
      </View>
      <Pressable hitSlop={1} testID="restaurant-home-map" accessibilityRole="button"
        accessibilityLabel={tx("restaurant_viewMap", "Map")} style={styles.filterBtn}
        onPress={() => router.push("/restaurant/map" as any)}>
        <Feather name="map" size={18} color={T.forest} />
      </Pressable>
      <Pressable
        hitSlop={1}
        style={[styles.filterBtn, showFilters && styles.filterBtnOn]}
        onPress={() => setShowFilters((v) => !v)}
        testID="restaurant-home-filter"
        accessibilityLabel={tx("restaurant_filters", "Filters")}
      >
        <Feather name="sliders" size={16} color={showFilters ? T.white : T.forest} />
      </Pressable>
    </View>
  );

  return (
    <RestaurantShell scroll={false} showHeaderAdd={false} headerExtra={headerSearch}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadHome().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        testID="restaurant-home"
      >
        {showFilters ? (
          <View style={styles.filterPanel} testID="restaurant-home-filter-panel">
            <Pressable
              style={[styles.chip, openNow && styles.chipOn]}
              onPress={() => setOpenNow((v) => !v)}
            >
              <Text style={[styles.chipText, openNow && styles.chipTextOn]}>
                {tx("restaurant_openNow", "Open now")}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.chip, fulfillment === "delivery" && styles.chipOn]}
              onPress={() => setFulfillment((v) => (v === "delivery" ? "" : "delivery"))}
            >
              <Text style={[styles.chipText, fulfillment === "delivery" && styles.chipTextOn]}>
                {tx("restaurant_delivery", "Delivery")}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.chip, fulfillment === "pickup" && styles.chipOn]}
              onPress={() => setFulfillment((v) => (v === "pickup" ? "" : "pickup"))}
            >
              <Text style={[styles.chipText, fulfillment === "pickup" && styles.chipTextOn]}>
                {tx("restaurant_pickup", "Pickup")}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {localizedDisclaimer ? (
          <Text style={styles.disclaimer}>{localizedDisclaimer}</Text>
        ) : null}

        {activeBanner ? (
          <Pressable
            style={styles.banner}
            onPress={() => router.push(activeBanner.href as any)}
            testID="restaurant-home-banner"
          >
            <Image
              source={{ uri: activeBanner.image }}
              style={styles.bannerImg}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <View style={styles.bannerOverlay} />
            <View style={styles.bannerCopy}>
              <Text style={styles.bannerTitle} numberOfLines={2}>
                {tx(activeBanner.headlineKey, "Discover & Order from Local Restaurants")}
              </Text>
              <Text style={styles.bannerBody} numberOfLines={2}>
                {tx(activeBanner.bodyKey, "Find restaurants, explore menus, order food.")}
              </Text>
              <View style={styles.bannerCta}>
                <Text style={styles.bannerCtaText}>
                  {tx(activeBanner.ctaKey, "Explore")}
                </Text>
              </View>
            </View>
            {banners.length > 1 ? (
              <View style={styles.bannerDots} testID="restaurant-home-banner-dots">
                {banners.map((b, i) => (
                  <View
                    key={b.id}
                    style={[styles.dot, i === bannerIndex && styles.dotOn]}
                  />
                ))}
              </View>
            ) : null}
          </Pressable>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cuisineRow}
          testID="restaurant-cuisine-grid"
        >
          {browseCategories.map((c) => {
            const selected = (c.query || "") === selectedCuisine;
            return (
              <Pressable
                key={c.slug}
                style={[styles.cuisineItem, selected && styles.cuisineItemOn]}
                onPress={() => setSelectedCuisine(c.query || "")}
                testID={`restaurant-home-cuisine-${c.slug}`}
              >
                <Image
                  source={{ uri: c.image }}
                  style={styles.cuisineImg}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
                <Text
                  style={[styles.cuisineLabel, selected && styles.cuisineLabelOn]}
                  numberOfLines={2}
                >
                  {browseCategoryLabel(c, lang)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {friendlyError ? (
          <View style={styles.errBox}>
            <Text style={styles.err}>{friendlyError}</Text>
            <Pressable style={styles.retry} onPress={() => void loadHome()}>
              <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} testID="restaurant-home-loading" />
        ) : error === "empty" || (restaurants.length === 0 && dailyMenu.length === 0) ? (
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
            {restaurants.length > 0 ? (
              <>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionBar} />
                  <Text style={styles.sectionTitle}>
                    {tx("restaurant_nearYouRestaurants", "Restaurants près de vous")}
                  </Text>
                  <Pressable
                    onPress={() => router.push("/restaurant/discover" as any)}
                    hitSlop={8}
                    testID="restaurant-home-nearby-all"
                  >
                    <Text style={styles.viewAll}>{tx("restaurant_viewAll", "Voir tout")}</Text>
                  </Pressable>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rail}
                  testID="restaurant-nearby-rail"
                >
                  {restaurants.map((r) => (
                    <RestaurantFeaturedCard
                      key={restaurantCanonicalId(r)}
                      restaurant={r}
                      width={nearbyCardWidth}
                      compact
                    />
                  ))}
                </ScrollView>
              </>
            ) : null}

            {dailyMenu.length > 0 ? (
              <>
                <View style={[styles.sectionHead, { marginTop: 18 }]}>
                  <View style={styles.sectionBar} />
                  <Text style={styles.sectionTitle}>
                    {tx("restaurant_menuOfTheDay", "Menu du jour")}
                  </Text>
                  <Pressable
                    onPress={() => router.push("/restaurant/discover" as any)}
                    hitSlop={8}
                    testID="restaurant-home-menu-all"
                  >
                    <Text style={styles.viewAll}>{tx("restaurant_viewAll", "Voir tout")}</Text>
                  </Pressable>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rail}
                  testID="restaurant-daily-menu-rail"
                >
                  {dailyMenu.map((d) => (
                    <RestaurantDishCard
                      key={dishCanonicalId(d)}
                      dish={d}
                      width={dishCardWidth}
                    />
                  ))}
                </ScrollView>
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
  disclaimer: { fontSize: 11, color: T.muted, marginBottom: 10, lineHeight: 15 },
  searchRow: { flexDirection: "row", gap: 8 },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 46,
  },
  searchInput: { flex: 1, color: T.ink, fontSize: 13, fontWeight: "600", padding: 0 },
  filterBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBtnOn: { backgroundColor: T.forest },
  filterPanel: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: { backgroundColor: T.forest, borderColor: T.forest },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextOn: { color: T.white },
  banner: {
    height: 160,
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 14,
    backgroundColor: T.forestDark,
  },
  bannerImg: { ...StyleSheet.absoluteFillObject },
  bannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,92,45,0.55)",
  },
  bannerCopy: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 14,
    gap: 6,
  },
  bannerTitle: { color: T.white, fontSize: 18, fontWeight: "900", maxWidth: "85%" },
  bannerBody: { color: "rgba(255,255,255,0.88)", fontSize: 12, fontWeight: "600", maxWidth: "90%" },
  bannerCta: {
    alignSelf: "flex-start",
    marginTop: 4,
    backgroundColor: T.yellow,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  bannerCtaText: { color: T.ink, fontSize: 12, fontWeight: "900" },
  bannerDots: {
    position: "absolute",
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  dotOn: { backgroundColor: T.white, width: 14 },
  cuisineRow: { gap: 10, paddingBottom: 14 },
  cuisineItem: {
    width: 78,
    alignItems: "center",
    gap: 6,
    borderRadius: 16,
    backgroundColor: RESTAURANT_COLORS.surface,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  cuisineItemOn: { backgroundColor: T.forest },
  cuisineImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: T.white,
  },
  cuisineLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    textAlign: "center",
    lineHeight: 13,
    paddingHorizontal: 2,
  },
  cuisineLabelOn: { color: T.white },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  sectionBar: { width: 3, height: 16, borderRadius: 2, backgroundColor: T.forest },
  sectionTitle: { flex: 1, fontSize: 16, fontWeight: "900", color: T.ink },
  viewAll: { fontSize: 12, fontWeight: "800", color: T.accent },
  rail: { gap: GAP, paddingBottom: 4, paddingRight: 4 },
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
