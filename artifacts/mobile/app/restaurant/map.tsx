import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DEEP = T.forest;

export default function RestaurantMapScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);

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
        /* optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(
        await fetchRestaurants(
          {
            country: browse.country,
            allCountries: browse.allCountries,
            nearby: lat != null && lng != null,
            radiusKm: lat != null && lng != null ? 40 : undefined,
            lat: lat ?? undefined,
            lng: lng ?? undefined,
            sortBy: lat != null && lng != null ? "distance" : "rating",
            menuPreview: true,
          },
          { token },
        ),
      );
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError") || "Could not load restaurants");
      setRows([]);
    }
  }, [token, browse.country, browse.allCountries, lat, lng, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  return (
    <RestaurantShell
      title={t("restaurant_mapTitle") || "Map"}
      subtitle={t("restaurant_mapNativeHint") || "Nearby restaurants sorted by distance"}
      scroll={false}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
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
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Feather name="map-pin" size={22} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>
              {lat != null && lng != null ? tr("Near you") : tr("Explore")}
            </Text>
            <Text style={styles.heroTitle}>
              {t("restaurant_mapTitle") || "Restaurant map"}
            </Text>
            <Text style={styles.heroSub}>
              {lat != null && lng != null
                ? `Sorted by distance · GPS ${lat.toFixed(2)}, ${lng.toFixed(2)}`
                : t("restaurant_mapNativeHint") || "Enable location for distance sorting"}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={FOREST} />
            <Text style={styles.stateText}>{tr("Loading nearby restaurants…")}</Text>
          </View>
        ) : error ? (
          <View style={[styles.stateCard, styles.stateError]}>
            <Feather name="alert-circle" size={22} color={T.danger} />
            <Text style={styles.err}>{error}</Text>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.stateCard}>
            <Feather name="coffee" size={28} color={FOREST} />
            <Text style={styles.stateTitle}>
              {t("restaurant_emptyNearbyTitle") || "No restaurants nearby"}
            </Text>
            <Text style={styles.stateText}>{tr("Try refresh or browse Discover for more options.")}</Text>
          </View>
        ) : (
          rows.map((r) => {
            const distanceKm = (r as Restaurant & { distanceKm?: number | null }).distanceKm;
            const open = r.openNow ?? r.isOpenNow;
            const cuisine = (r.cuisineTags ?? []).slice(0, 3).join(" · ");
            return (
              <View key={r.id} style={styles.card}>
                <View style={styles.mapStripe} />
                <View style={styles.cardInner}>
                  <View style={styles.cardTop}>
                    {r.coverUrl || r.logoUrl ? (
                      <Image
                        source={{ uri: r.coverUrl || r.logoUrl || undefined }}
                        style={styles.cover}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={[styles.cover, styles.coverEmpty]}>
                        <Feather name="map" size={20} color={FOREST_DEEP} />
                      </View>
                    )}
                    <View style={styles.cardMeta}>
                      <Pressable onPress={() => router.push(`/restaurant/${r.id}` as any)}>
                        <Text style={styles.title}>{r.name}</Text>
                      </Pressable>
                      <View style={styles.pillRow}>
                        {distanceKm != null ? (
                          <View style={styles.distancePill}>
                            <Feather name="navigation" size={11} color={FOREST_DEEP} />
                            <Text style={styles.distanceText}>
                              {Number(distanceKm).toFixed(1)} km
                            </Text>
                          </View>
                        ) : null}
                        {open != null ? (
                          <View
                            style={[
                              styles.openPill,
                              open ? styles.openPillOn : styles.openPillOff,
                            ]}
                          >
                            <Text
                              style={[
                                styles.openPillText,
                                open ? styles.openPillTextOn : styles.openPillTextOff,
                              ]}
                            >
                              {open ? tr("Open now") : tr("Closed")}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.muted} numberOfLines={1}>
                        {r.city}
                        {r.country ? ` · ${r.country}` : ""}
                      </Text>
                      {cuisine ? (
                        <Text style={styles.cuisine} numberOfLines={1}>
                          {cuisine}
                        </Text>
                      ) : null}
                      {r.avgRating != null && r.avgRating > 0 ? (
                        <View style={styles.ratingRow}>
                          <Feather name="star" size={12} color={T.star} />
                          <Text style={styles.ratingText}>
                            {Number(r.avgRating).toFixed(1)}
                            {r.ratingCount ? ` (${r.ratingCount})` : ""}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  {r.latitude != null && r.longitude != null ? (
                    <Pressable
                      style={styles.mapsBtn}
                      onPress={() =>
                        void Linking.openURL(
                          `https://www.google.com/maps/search/?api=1&query=${r.latitude},${r.longitude}`,
                        )
                      }
                    >
                      <Feather name="external-link" size={14} color="#FFFFFF" />
                      <Text style={styles.mapsText}>
                        {t("restaurant_openMaps") || "Open in Maps"}
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      style={[styles.mapsBtn, styles.mapsBtnMuted]}
                      onPress={() => router.push(`/restaurant/${r.id}` as any)}
                    >
                      <Text style={styles.mapsTextMuted}>{tr("View restaurant")}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 24, paddingHorizontal: 4 },
  hero: {
    flexDirection: "row",
    gap: 12,
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    backgroundColor: FOREST,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  heroTitle: { fontSize: 20, fontWeight: "900", color: "#FFFFFF", marginTop: 2 },
  heroSub: { fontSize: 12, color: "rgba(255,255,255,0.88)", marginTop: 4, lineHeight: 17 },
  stateCard: {
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 28,
    borderRadius: 20,
    backgroundColor: T.mint,
    borderWidth: 1,
    borderColor: T.line,
    marginTop: 8,
  },
  stateError: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  stateTitle: { fontWeight: "800", color: T.ink, fontSize: 16 },
  stateText: { color: T.muted, fontSize: 13, textAlign: "center", lineHeight: 18 },
  card: {
    backgroundColor: T.white,
    borderRadius: 20,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  mapStripe: {
    height: 4,
    backgroundColor: FOREST_DEEP,
  },
  cardInner: { padding: 14 },
  cardTop: { flexDirection: "row", gap: 12 },
  cover: { width: 72, height: 72, borderRadius: 14, backgroundColor: T.mint },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  cardMeta: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontWeight: "900", color: T.ink, fontSize: 16 },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  distancePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.mint,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: T.line,
  },
  distanceText: { fontSize: 11, fontWeight: "800", color: FOREST_DEEP },
  openPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  openPillOn: { backgroundColor: T.mint },
  openPillOff: { backgroundColor: "#F1F5F9" },
  openPillText: { fontSize: 11, fontWeight: "800" },
  openPillTextOn: { color: FOREST_DEEP },
  openPillTextOff: { color: T.muted },
  muted: { color: T.muted, fontSize: 12 },
  cuisine: { color: FOREST_DEEP, fontSize: 12, fontWeight: "700" },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  ratingText: { fontSize: 12, fontWeight: "700", color: T.ink },
  mapsBtn: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: FOREST_DEEP,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  mapsBtnMuted: {
    backgroundColor: T.mint,
    borderWidth: 1,
    borderColor: T.line,
  },
  mapsText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  mapsTextMuted: { color: FOREST_DEEP, fontWeight: "800", fontSize: 13 },
  err: { color: T.danger, textAlign: "center", fontWeight: "700" },
});