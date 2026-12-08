import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { RestaurantFeaturedCard } from "@/components/restaurant/RestaurantFeaturedCard";
import { RestaurantHeroBanner } from "@/components/restaurant/RestaurantHeroBanner";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { RESTAURANT_HOME_CUISINES } from "@/lib/restaurantHomeCatalog";
import { fetchRestaurantLaunch, fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";
import { isRestaurantCountryHardDisabled } from "@/lib/restaurantCountryPolicy";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const GAP = 10;

export default function RestaurantHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"auth" | "restricted" | "load" | "empty" | "country" | null>(null);
  const [disclaimer, setDisclaimer] = useState("");
  const browse = resolveStaffBrowseCountry({ user, marketCountry });

  const countryBlocked =
    !browse.allCountries && browse.country
      ? isRestaurantCountryHardDisabled(browse.country)
      : false;
  const cardWidth = useMemo(() => {
    const w = Dimensions.get("window").width;
    return Math.floor((w - 28 - GAP) / 2);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const launch = await fetchRestaurantLaunch({ token });
      setDisclaimer(launch.fulfillmentDisclaimer || "");
      if (countryBlocked) {
        setRows([]);
        setError("country");
        return;
      }
      const list = await fetchRestaurants(
        {
          q: q.trim() || undefined,
          country: browse.country,
          allCountries: browse.allCountries,
          status: "published",
          menuPreview: true,
          sortBy: "rating",
        },
        { token },
      );
      setRows(list);
      setError(list.length === 0 ? "empty" : null);
    } catch (e: any) {
      setRows([]);
      const raw = String(e?.message || "");
      if (/401|unauthorized/i.test(raw)) setError("auth");
      else if (/403|COUNTRY_|restricted|disabled|not available/i.test(raw)) setError("restricted");
      else setError("load");
    }
  }, [token, browse.country, browse.allCountries, q, countryBlocked]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const featured = useMemo(() => rows.slice(0, 8), [rows]);
  const openNow = useMemo(
    () => rows.filter((r) => r.openNow || r.isOpenNow).slice(0, 6),
    [rows],
  );

  const friendlyError =
    error === "auth"
      ? t("restaurant_authRequired") || "Sign in to browse Flexa Restaurant."
      : error === "restricted" || error === "country"
        ? t("restaurant_countryDisabled") || "Flexa Restaurant is not available in your country."
        : error === "load"
          ? t("restaurant_loadError") || "Unable to load restaurants. Please try again."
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
    <RestaurantShell scroll={false}>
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
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.freeNote} testID="restaurant-free-launch-note">
          {t("restaurant_freeLaunchNote")
            || "Free launch · restaurants keep 100% of sales · no Flexa commission."}
        </Text>
        {disclaimer ? <Text style={styles.disclaimer}>{disclaimer}</Text> : null}

        <RestaurantHeroBanner />

        <View style={styles.listCard} testID="restaurant-onboarding-card">
          <View style={styles.listCardTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.listTitle}>
                {t("restaurant_listCardTitle") || "List Your Restaurant on Flexa Restaurant"}
              </Text>
              <Text style={styles.listBody}>
                {t("restaurant_listCardBody") || "Reach hungry customers and grow your kitchen online."}
              </Text>
            </View>
            <View style={styles.listIcon}>
              <Feather name="shopping-bag" size={16} color={T.accent} />
            </View>
          </View>
          {[
            "restaurant_listStep1",
            "restaurant_listStep2",
            "restaurant_listStep3",
            "restaurant_listStep4",
          ].map((key, i) => (
            <View key={key} style={styles.listStep}>
              <Feather name="check-circle" size={14} color={T.accent} />
              <Text style={styles.listStepText}>
                {t(key)
                  || [
                    "Create your restaurant page",
                    "Add your menu and dishes",
                    "Receive orders and customers",
                    "Grow your business online",
                  ][i]}
              </Text>
            </View>
          ))}
          <Pressable
            style={styles.listCta}
            onPress={() => router.push("/restaurant/add" as any)}
            testID="restaurant-start-listing"
          >
            <Feather name="plus" size={16} color={T.white} />
            <Text style={styles.listCtaText}>{t("restaurant_addRestaurant") || "Add Restaurant"}</Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Feather name="search" size={16} color={T.muted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t("restaurant_searchPlaceholder") || "Search restaurants, cuisines or dishes…"}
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

        <View style={styles.sectionHead}>
          <View style={styles.sectionBar} />
          <Text style={styles.sectionTitle}>{t("restaurant_featured") || "Featured Restaurants"}</Text>
          <Pressable onPress={() => router.push("/restaurant/discover" as any)} hitSlop={8}>
            <Text style={styles.viewAll}>{t("restaurant_viewAll") || "View All"} →</Text>
          </Pressable>
        </View>

        {friendlyError ? <Text style={styles.err}>{friendlyError}</Text> : null}

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error === "empty" || featured.length === 0 ? (
          <View style={styles.empty} testID="restaurant-home-empty">
            <Text style={styles.emptyTitle}>
              {t("restaurant_emptyAreaTitle") || "No restaurants available in your area"}
            </Text>
            <Text style={styles.emptyBody}>
              {t("restaurant_emptyAreaBody") || "Change location or list your kitchen to get started."}
            </Text>
            <Pressable style={styles.listCta} onPress={() => router.push("/restaurant/add" as any)}>
              <Feather name="plus" size={16} color={T.white} />
              <Text style={styles.listCtaText}>{t("restaurant_addRestaurant") || "Add Restaurant"}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.grid} testID="restaurant-featured-grid">
            {featured.map((r) => (
              <RestaurantFeaturedCard key={r.id} restaurant={r} width={cardWidth} />
            ))}
          </View>
        )}

        {!loading && openNow.length > 0 ? (
          <>
            <View style={[styles.sectionHead, { marginTop: 18 }]}>
              <View style={styles.sectionBar} />
              <Text style={styles.sectionTitle}>{t("restaurant_openNow") || "Open Now"}</Text>
              <Pressable
                onPress={() => router.push("/restaurant/discover?openNow=1" as any)}
                hitSlop={8}
              >
                <Text style={styles.viewAll}>{t("restaurant_viewAll") || "View All"} →</Text>
              </Pressable>
            </View>
            <View style={styles.grid}>
              {openNow.map((r) => (
                <RestaurantFeaturedCard key={`open-${r.id}`} restaurant={r} width={cardWidth} />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 32 },
  freeNote: {
    fontSize: 11,
    fontWeight: "700",
    color: T.accent,
    marginBottom: 6,
  },
  disclaimer: { fontSize: 11, color: T.muted, marginBottom: 10, lineHeight: 15 },
  listCard: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
    marginBottom: 12,
  },
  listCardTop: { flexDirection: "row", gap: 10, marginBottom: 10 },
  listTitle: { fontSize: 14, fontWeight: "900", color: T.ink, lineHeight: 18 },
  listBody: { marginTop: 4, fontSize: 12, color: T.muted, lineHeight: 16 },
  listIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  listStep: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  listStepText: { flex: 1, fontSize: 12, fontWeight: "700", color: T.ink },
  listCta: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: T.forest,
    borderRadius: 10,
    paddingVertical: 12,
  },
  listCtaText: { color: T.white, fontWeight: "900", fontSize: 13 },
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
  },
  searchInput: { flex: 1, color: T.ink, fontSize: 13, fontWeight: "600", padding: 0 },
  searchBtn: {
    width: 44,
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
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  err: {
    color: T.danger,
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
    fontWeight: "700",
    fontSize: 12,
  },
  empty: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 16,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: "900", color: T.ink },
  emptyBody: { fontSize: 12, color: T.muted, lineHeight: 17 },
});
