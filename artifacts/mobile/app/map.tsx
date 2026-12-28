/**
 * Flexa Market listing map — nearby listings with GPS, open in Maps.
 */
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
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchListings, type Listing } from "@/lib/api";
import colors from "@/constants/colors";

export default function MarketMapScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Listing[]>([]);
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
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!cancelled) {
          setLat(pos.coords.latitude);
          setLng(pos.coords.longitude);
        }
      } catch {
        /* optional GPS */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    const country = (user?.country || "").trim();
    if (!country) {
      setError(t("market_mapCountryRequired") || "Set your country in profile to browse the map.");
      setRows([]);
      return;
    }
    setError(null);
    try {
      const page = await fetchListings(
        {
          country,
          scope: lat != null && lng != null ? "nearby" : "country",
          limit: 48,
        },
        { token },
      );
      const withCoords = (page.listings || []).filter(
        (l) =>
          l.latitude != null &&
          l.longitude != null &&
          Number.isFinite(Number(l.latitude)) &&
          Number.isFinite(Number(l.longitude)),
      );
      setRows(withCoords);
    } catch (e: any) {
      setError(e?.message || t("market_mapLoadError") || "Could not load listings");
      setRows([]);
    }
  }, [token, user?.country, lat, lng, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const openMaps = (listing: Listing) => {
    const la = Number(listing.latitude);
    const lo = Number(listing.longitude);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${la},${lo}`;
    void Linking.openURL(url);
  };

  return (
    <View style={styles.root} testID="market-map-screen">
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} testID="market-map-back">
          <Text style={styles.back}>←</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("market_mapTitle") || "Map"}</Text>
          <Text style={styles.sub}>
            {t("market_mapHint") || "Listings with GPS near you"}
          </Text>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={colors.flexaOrange}
          />
        }
      >
        {lat != null && lng != null ? (
          <Text style={styles.gps}>
            GPS {lat.toFixed(3)}, {lng.toFixed(3)}
          </Text>
        ) : null}
        {loading ? (
          <ActivityIndicator color={colors.flexaOrange} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>
            {t("market_mapEmpty") || "No mapped listings nearby yet."}
          </Text>
        ) : (
          rows.map((l) => (
            <View key={l.id} style={styles.card} testID={`market-map-listing-${l.id}`}>
              <Pressable onPress={() => router.push(`/listing/${l.id}` as any)}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {l.title}
                </Text>
                <Text style={styles.muted}>
                  {l.distanceKm != null ? `${Number(l.distanceKm).toFixed(1)} km · ` : ""}
                  {l.city || l.location || l.country || ""}
                </Text>
                <Text style={styles.coords}>
                  {Number(l.latitude).toFixed(4)}, {Number(l.longitude).toFixed(4)}
                </Text>
              </Pressable>
              <Pressable
                style={styles.mapBtn}
                onPress={() => openMaps(l)}
                testID={`market-map-open-${l.id}`}
              >
                <Text style={styles.mapBtnText}>
                  {t("market_openInMaps") || "Open in Maps"}
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 56,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e8f0",
  },
  back: { fontSize: 22, fontWeight: "700", color: colors.flexaOrange, width: 28 },
  title: { fontSize: 18, fontWeight: "900", color: "#0f172a" },
  sub: { fontSize: 12, color: "#64748b", marginTop: 2 },
  gps: {
    marginHorizontal: 16,
    marginTop: 12,
    fontSize: 11,
    fontWeight: "600",
    color: "#64748b",
  },
  err: { margin: 16, color: "#b91c1c", fontWeight: "600" },
  empty: { margin: 16, color: "#64748b" },
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#fff",
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  muted: { marginTop: 4, fontSize: 12, color: "#64748b" },
  coords: { marginTop: 2, fontSize: 11, color: "#94a3b8", fontVariant: ["tabular-nums"] },
  mapBtn: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  mapBtnText: { fontWeight: "800", color: colors.flexaOrange, fontSize: 13 },
});
