import { CategoryResultImage } from "@/components/CategoryResultImage";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const TYPE_META: Record<string, { labelKey: string; nearKey: string }> = {
  traditional: { labelKey: "restaurant_catRestaurants", nearKey: "restaurant_nearYouRestaurants" },
  food_truck: { labelKey: "restaurant_catFoodTruck", nearKey: "restaurant_nearYouFoodTrucks" },
  home_kitchen: { labelKey: "restaurant_catHomeKitchen", nearKey: "restaurant_nearYouHomeKitchens" },
  bakery: { labelKey: "restaurant_catBakery", nearKey: "restaurant_nearYouBakeries" },
  catering: { labelKey: "restaurant_catCatering", nearKey: "restaurant_nearYouCatering" },
};

/** Shared category listing — used by /restaurant/restaurants|food-trucks|home-kitchens via redirects or query. */
export default function RestaurantCategoryScreen() {
  const { t, tx } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, isReady } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const businessType = String(type || "traditional");
  const meta = TYPE_META[businessType] || TYPE_META.traditional;

  const goAdd = () => {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    router.push("/restaurant/add" as any);
  };

  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title = useMemo(() => t(meta.nearKey), [meta.nearKey, t]);

  const requestVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      if (!Object.prototype.hasOwnProperty.call(TYPE_META, businessType) || (!browse.country && !browse.allCountries)) {
        setRows([]);
        setError(t("restaurant_loadError"));
        return;
      }
      const result = await fetchRestaurants(
        {
          country: browse.country,
          allCountries: browse.allCountries,
          businessType,
          menuPreview: true,
          status: "published",
        },
        { token },
      );
      if (version !== requestVersion.current) return;
      setRows(result);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      setError(e?.message || t("restaurant_loadError"));
      setRows([]);
    }
  }, [token, browse.country, browse.allCountries, businessType, t]);

  useEffect(() => {
    if (isReady) void load();
    return () => { requestVersion.current += 1; };
  }, [load, isReady]);

  return (
    <RestaurantShell title={t(meta.labelKey)} subtitle={title} scroll={false}>
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 88 }}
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
        >
          {loading ? (
            <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
          ) : error ? (
            <Text style={styles.err}>{error}</Text>
          ) : rows.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.muted}>
                {tx("restaurant_emptyTitle", "No restaurants in this category yet.")}
              </Text>
              <Pressable
                testID="restaurant-category-empty-add"
                style={styles.emptyCta}
                onPress={goAdd}
              >
                <Text style={styles.emptyCtaText}>
                  {tx("restaurant_addCta", "Add restaurant")}
                </Text>
              </Pressable>
            </View>
          ) : (
            rows.map((r) => (
              <Pressable
                testID={`restaurant-result-${r.id}`}
                key={r.id}
                style={styles.card}
                onPress={() => router.push(`/restaurant/${r.id}` as any)}
              >
                <View style={styles.cardRow}>
                  <CategoryResultImage uri={r.coverUrl || r.menuPreview?.[0]?.photos?.[0]} style={styles.thumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{r.name}</Text>
                    <Text style={styles.muted}>{r.serviceArea || `${r.city}, ${r.country}`}</Text>
                    {r.openNow || r.isOpenNow ? (
                      <Text style={styles.open}>{t("restaurant_openNow")}</Text>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
        <Pressable
          testID="restaurant-category-add"
          style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 8 }]}
          onPress={goAdd}
          accessibilityRole="button"
          accessibilityLabel={tx("restaurant_addCta", "Add restaurant")}
        >
          <Feather name="plus" size={22} color="#fff" />
          <Text style={styles.fabText}>{tx("restaurant_addCta", "Add")}</Text>
        </Pressable>
      </View>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 12,
    marginTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  cardRow: { flexDirection: "row", gap: 12 },
  thumb: { width: 88, height: 88, borderRadius: 14, backgroundColor: "rgba(26,107,71,0.08)", overflow: "hidden" },
  cardTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  open: { marginTop: 6, color: T.accent, fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  err: { color: "#b91c1c", marginTop: 12 },
  emptyWrap: { gap: 12, paddingVertical: 24, paddingHorizontal: 4 },
  emptyCta: {
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyCtaText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  fab: {
    position: "absolute",
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  fabText: { color: "#fff", fontWeight: "900", fontSize: 15 },
});
