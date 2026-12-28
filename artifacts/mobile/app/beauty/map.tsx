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
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchBeautyBusinesses, type BeautyBusiness } from "@/lib/beautyApi";
import { resolveBeautyBrowseCountry } from "@/lib/beautyBrowseCountry";
import { beautyTheme as T } from "@/lib/beautyTheme";

export default function BeautyMapScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browse = resolveBeautyBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const [rows, setRows] = useState<BeautyBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);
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
        await fetchBeautyBusinesses(
          {
            country: browse.country,
            allCountries: browse.allCountries,
            nearby: lat != null && lng != null,
            radiusKm: lat != null && lng != null ? 40 : undefined,
            lat: lat ?? undefined,
            lng: lng ?? undefined,
            sortBy: lat != null && lng != null ? "distance" : "rating",
            limit: 48,
          },
          { token },
        ),
      );
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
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
    <BeautyShell
      title={t("beauty_mapTitle") || "Map"}
      subtitle={t("beauty_mapNativeHint") || "Nearby salons sorted by distance"}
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
          <Text style={styles.text}>{t("beauty_emptyNearbyTitle") || "No salons nearby"}</Text>
        ) : (
          rows.map((b) => (
            <View key={b.id} style={styles.card}>
              <Pressable onPress={() => router.push(`/beauty/${b.id}` as any)}>
                <Text style={styles.title}>{b.name}</Text>
                <Text style={styles.muted}>
                  {b.distanceKm != null ? `${Number(b.distanceKm).toFixed(1)} km · ` : ""}
                  {b.city}
                </Text>
              </Pressable>
              {b.latitude != null && b.longitude != null ? (
                <Pressable
                  style={styles.mapsBtn}
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/search/?api=1&query=${b.latitude},${b.longitude}`,
                    )
                  }
                >
                  <Text style={styles.mapsText}>{t("beauty_openMaps") || "Open in Maps"}</Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  gps: { color: T.muted, fontSize: 11, marginBottom: 8 },
  text: { fontWeight: "700", color: T.ink, marginTop: 12 },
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
  err: { color: "#b91c1c", marginTop: 12 },
});
