import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  distanceKmBetween,
  fetchAutopartsStores,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type StoreRow = AutopartsStore & { distanceKm?: number | null };

export default function AutopartsStoresScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketplaceCountry } = useMarketplace();
  const router = useRouter();
  const [rows, setRows] = useState<StoreRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        let coords: { latitude: number; longitude: number } | null = null;
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status === "granted") {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
          }
        } catch {
          /* optional */
        }
        const country = (user?.country || marketplaceCountry || "").trim() || undefined;
        const stores = await fetchAutopartsStores({ country, limit: 40 }, { token });
        if (cancelled) return;
        const approved = stores.filter((s) => !s.status || s.status === "approved" || s.status === "active");
        const withDistance: StoreRow[] = approved.map((s) => ({
          ...s,
          distanceKm: coords
            ? distanceKmBetween(coords, { latitude: s.latitude, longitude: s.longitude })
            : null,
        }));
        withDistance.sort((a, b) => {
          if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
          if (a.distanceKm != null) return -1;
          if (b.distanceKm != null) return 1;
          return 0;
        });
        setRows(withDistance);
        setError(null);
      } catch (e: any) {
        if (!cancelled) {
          setRows([]);
          setError(e?.message || "Error");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, user?.country, marketplaceCountry]);

  return (
    <AutopartsShell title={t("autoparts_storesDirectory") || "Stores"}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyStoresBody") || "No stores yet."}</Text>
      ) : (
        rows.map((s) => {
          const hasRating = (s.ratingCount || 0) > 0 && (s.avgRating || 0) > 0;
          const address = [s.streetAddress, s.city, s.country].filter(Boolean).join(", ");
          return (
            <Pressable
              key={s.id}
              style={styles.row}
              onPress={() => router.push(`/autoparts/${s.id}` as any)}
              testID={`autoparts-stores-row-${s.id}`}
            >
              <View style={styles.logoWrap}>
                {s.coverUrl || s.logoUrl ? (
                  <Image
                    source={{ uri: (s.coverUrl || s.logoUrl) as string }}
                    style={styles.logo}
                    contentFit="cover"
                  />
                ) : (
                  <Text style={styles.logoFallback}>{s.name.slice(0, 1).toUpperCase()}</Text>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.title} numberOfLines={1}>
                    {s.name}
                  </Text>
                  {s.identityVerifiedBadge ? (
                    <Feather name="check-circle" size={14} color={T.greenSoft} />
                  ) : null}
                </View>
                {hasRating ? (
                  <Text style={styles.meta}>
                    ★ {(s.avgRating || 0).toFixed(1)} ({s.ratingCount})
                  </Text>
                ) : null}
                {s.distanceKm != null ? <Text style={styles.meta}>{s.distanceKm} km</Text> : null}
                <Text style={styles.meta} numberOfLines={2}>
                  {address}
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
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  logoWrap: {
    width: 64,
    height: 64,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { width: "100%", height: "100%" },
  logoFallback: { fontWeight: "900", color: T.greenSoft, fontSize: 18 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { flex: 1, fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, fontSize: 12, color: T.muted },
  empty: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", fontSize: 13 },
});
