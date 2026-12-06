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
import { fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

export default function RestaurantMapScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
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
            country: user?.country,
            nearby: lat != null && lng != null,
            radiusKm: lat != null && lng != null ? 40 : undefined,
            lat: lat ?? undefined,
            lng: lng ?? undefined,
            sortBy: lat != null && lng != null ? "distance" : "rating",
            limit: 48,
            menuPreview: true,
          },
          { token },
        ),
      );
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError") || "Could not load restaurants");
      setRows([]);
    }
  }, [token, user?.country, lat, lng, t]);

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
        {lat != null && lng != null ? (
          <Text style={styles.gps}>
            GPS {lat.toFixed(3)}, {lng.toFixed(3)}
          </Text>
        ) : null}
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.text}>{t("restaurant_emptyNearbyTitle") || "No restaurants nearby"}</Text>
        ) : (
          rows.map((r) => {
            const distanceKm = (r as Restaurant & { distanceKm?: number | null }).distanceKm;
            return (
              <View key={r.id} style={styles.card}>
                <Pressable onPress={() => router.push(`/restaurant/${r.id}` as any)}>
                  <Text style={styles.title}>{r.name}</Text>
                  <Text style={styles.muted}>
                    {distanceKm != null ? `${Number(distanceKm).toFixed(1)} km · ` : ""}
                    {r.city}
                  </Text>
                </Pressable>
                {r.latitude != null && r.longitude != null ? (
                  <Pressable
                    style={styles.mapsBtn}
                    onPress={() =>
                      void Linking.openURL(
                        `https://www.google.com/maps/search/?api=1&query=${r.latitude},${r.longitude}`,
                      )
                    }
                  >
                    <Text style={styles.mapsText}>{t("restaurant_openMaps") || "Open in Maps"}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  gps: { color: T.muted, fontSize: 11, marginBottom: 8, paddingHorizontal: 4 },
  text: { fontWeight: "700", color: T.ink, marginTop: 12, paddingHorizontal: 4 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  mapsBtn: { marginTop: 10, alignSelf: "flex-start" },
  mapsText: { color: T.accent, fontWeight: "800", fontSize: 12 },
  err: { color: T.danger, marginTop: 12, paddingHorizontal: 4 },
});
