import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  distanceKmBetween,
  fetchAutopartsStores,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AutopartsStoresScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState("");
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const stores = await fetchAutopartsStores(
        {
          country: browse.country,
          allCountries: browse.allCountries,
          city: city || undefined,
          limit: 40,
        },
        { token },
      );
      const withDist = stores.map((s) => ({
        ...s,
        distanceKm: coords
          ? distanceKmBetween(coords, { latitude: s.latitude, longitude: s.longitude })
          : null,
      }));
      if (coords) {
        withDist.sort((a, b) => {
          if (a.distanceKm == null && b.distanceKm == null) return 0;
          if (a.distanceKm == null) return 1;
          if (b.distanceKm == null) return -1;
          return a.distanceKm - b.distanceKm;
        });
      }
      setRows(withDist);
      setError(null);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || tr("Error"));
    } finally {
      setLoading(false);
    }
  }, [token, browse.country, browse.allCountries, city, coords]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" || cancelled) return;
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (cancelled) return;
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      } catch {
        /* manual city filter remains available */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AutopartsShell
      title={t("autoparts_storesDirectory") || "Auto Parts stores"}
      subtitle={t("autoparts_nearbyStoresSub") || "Stores near your location"}
    >
      <View style={styles.filterRow}>
        <TextInput
          style={styles.input}
          value={city}
          onChangeText={setCity}
          placeholder={t("autoparts_manualCity") || "City / commune"}
          placeholderTextColor={T.muted}
          returnKeyType="search"
          onSubmitEditing={() => void load()}
        />
        <Pressable testID="auto-stores-0ccda7f8" style={styles.apply} onPress={() => void load()}>
          <Text style={styles.applyText}>{t("autoparts_applyLocation") || "Apply"}</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <View style={styles.empty}>
          <Text style={styles.err}>{error}</Text>
          <Pressable testID="auto-stores-2f2b7f74" style={styles.retry} onPress={() => void load()}>
            <Text style={styles.retryText}>{t("autoparts_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t("autoparts_emptyStoresTitle") || "No stores yet"}</Text>
          <Text style={styles.emptyBody}>
            {t("autoparts_emptyStoresBody") ||
              "Approved Auto Parts stores for your country will appear here."}
          </Text>
        </View>
      ) : (
        rows.map((s) => {
          const img = s.logoUrl || s.coverUrl;
          const hasRating = (s.ratingCount || 0) > 0 && (s.avgRating || 0) > 0;
          return (
            <Pressable testID="auto-stores-72337fbc"
              key={s.id}
              style={styles.row}
              onPress={() => router.push(`/autoparts/${s.id}` as any)}
            >
              <View style={styles.logoWrap}>
                {img ? (
                  <Image source={{ uri: img }} style={styles.thumbImg} contentFit="cover" />
                ) : (
                  <Text style={styles.letter}>{s.name.slice(0, 1).toUpperCase()}</Text>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.title} numberOfLines={1}>
                    {s.name}
                  </Text>
                  {s.identityVerifiedBadge ? (
                    <Feather name="check-circle" size={14} color={T.greenBright} />
                  ) : null}
                </View>
                {hasRating ? (
                  <Text style={styles.meta}>
                    ★ {(s.avgRating || 0).toFixed(1)} ({s.ratingCount})
                  </Text>
                ) : (
                  <Text style={styles.meta}>{t("autoparts_noRatingsYet") || "No ratings yet"}</Text>
                )}
                {s.distanceKm != null ? <Text style={styles.meta}>{s.distanceKm} km</Text> : null}
                <Text style={styles.meta} numberOfLines={1}>
                  {[s.address, s.city, s.country].filter(Boolean).join(", ")}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  input: {
    flex: 1,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    fontSize: 13,
  },
  apply: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  applyText: { color: T.white, fontWeight: "800", fontSize: 12 },
  row: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    padding: 10,
    marginBottom: 8,
    alignItems: "center",
  },
  logoWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: T.blushSoft,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: T.blushSoft,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  letter: { fontSize: 22, fontWeight: "900", color: T.green },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { flex: 1, fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { marginTop: 3, fontSize: 12, color: T.muted },
  empty: { padding: 20, alignItems: "center" },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", marginTop: 6 },
  err: { color: "#B91C1C", fontSize: 13, textAlign: "center" },
  retry: {
    marginTop: 10,
    backgroundColor: T.green,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: { color: T.white, fontWeight: "800", fontSize: 12 },
});
