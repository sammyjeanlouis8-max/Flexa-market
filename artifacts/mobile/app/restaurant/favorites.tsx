import { resolveMediaUrl } from "@/lib/mediaUrl";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchRestaurant, type Restaurant } from "@/lib/restaurantApi";
import { getFavoriteIds } from "@/lib/restaurantFavorites";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function RestaurantFavoritesScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browseCountry = user?.country || marketCountry || "Haiti";
  const router = useRouter();
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const ids = await getFavoriteIds();
      const list: Restaurant[] = [];
      for (const id of ids) {
        try {
          list.push(await fetchRestaurant(id, { token, country: browseCountry }));
        } catch {
          /* skip missing */
        }
      }
      setRows(list);
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError"));
    }
  }, [token, t, browseCountry]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const summary = useMemo(() => {
    let open = 0;
    for (const r of rows) {
      if (r.openNow || r.isOpenNow) open += 1;
    }
    return { total: rows.length, open };
  }, [rows]);

  return (
    <RestaurantShell title={t("restaurant_favorites") || "Favorites"} subtitle={t("restaurant_favoritesSubtitle") || ""} scroll={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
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
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("restaurant_favorites") || "Favorites"}</Text>
          <Text style={styles.heroTitle}>{t("restaurant_favoritesSubtitle") || "Your saved places"}</Text>
          {!loading && rows.length > 0 ? (
            <View style={styles.heroPill}>
              <Feather name="heart" size={14} color={FOREST_DARK} />
              <Text style={styles.heroPillText}>
                {summary.total} saved
              </Text>
            </View>
          ) : null}
        </LinearGradient>

        {!loading && rows.length > 0 ? (
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.total}</Text>
              <Text style={styles.statLabel}>{t("restaurant_favorites") || "Saved"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.open}</Text>
              <Text style={styles.statLabel}>{t("restaurant_openNow")}</Text>
            </View>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconTile}>
              <Feather name="heart" size={22} color={FOREST_DARK} />
            </View>
            <Text style={styles.emptyTitle}>{t("restaurant_noFavorites") || "No favorites yet."}</Text>
            <Text style={styles.muted}>{t("restaurant_discoverTitle") || "Discover restaurants to save your go-to spots."}</Text>
            <Pressable testID="auto-favorites-05544789" style={styles.btn} onPress={() => router.push("/restaurant/discover" as any)}>
              <Text style={styles.btnText}>{t("restaurant_discoverTitle")}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-favorites-f98b760c" key={r.id} style={styles.card} onPress={() => router.push(`/restaurant/${r.id}` as any)}>
              <View style={styles.cardRow}>
                <View style={styles.thumb}>
                  {r.coverUrl ? (
                    <Image source={{ uri: resolveMediaUrl(r.coverUrl) }} style={styles.thumbImg} />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Feather name="coffee" size={20} color={FOREST} />
                    </View>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{r.name}</Text>
                  <View style={styles.metaRow}>
                    <Feather name="map-pin" size={12} color={T.muted} />
                    <Text style={styles.muted}>
                      {r.city}, {r.country}
                    </Text>
                  </View>
                  {(r.avgRating ?? 0) > 0 ? (
                    <View style={styles.metaRow}>
                      <Feather name="star" size={12} color={ORANGE} />
                      <Text style={styles.muted}>
                        {(r.avgRating ?? 0).toFixed(1)} ({r.ratingCount ?? 0})
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Feather name="chevron-right" size={18} color="#CBD5E1" />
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
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  statTile: {
    flex: 1,
    minWidth: "46%",
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statVal: { fontWeight: "900", color: FOREST_DARK, fontSize: 18 },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 4, fontWeight: "700", textAlign: "center" },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 14,
    backgroundColor: MINT,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  thumbImg: { width: "100%", height: "100%" },
  thumbPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  muted: { fontSize: 12, color: T.muted },
  err: { color: "#b91c1c", marginTop: 12, fontWeight: "700" },
  emptyCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 10,
    marginTop: 4,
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
  emptyTitle: { fontWeight: "900", color: T.ink, fontSize: 15 },
  btn: {
    marginTop: 8,
    backgroundColor: ORANGE,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
  },
  btnText: { color: T.white, fontWeight: "900", fontSize: 14 },
});