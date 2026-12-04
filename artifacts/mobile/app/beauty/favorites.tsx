import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { fetchBeautyFavorites, type BeautyBusiness } from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";

export default function BeautyFavoritesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<BeautyBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await fetchBeautyFavorites({ token }));
    } catch {
      setRows([]);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <BeautyShell title={t("beauty_favorites") || "Favorites"} scroll={false}>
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
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="heart" size={28} color={T.muted} />
            <Text style={styles.emptyTitle}>{t("beauty_emptyFavoritesTitle") || "No favorites yet"}</Text>
            <Text style={styles.emptyBody}>
              {t("beauty_emptyFavoritesBody") || "Save studios and barbershops you love."}
            </Text>
            <Pressable style={styles.cta} onPress={() => router.push("/beauty/discover" as any)}>
              <Text style={styles.ctaText}>{t("beauty_discover") || "Discover"}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable
              key={r.id}
              style={styles.card}
              onPress={() => router.push(`/beauty/${r.id}` as any)}
            >
              <Text style={styles.title}>{r.name}</Text>
              <Text style={styles.meta}>
                {(r.avgRating ?? 0) > 0 ? `★ ${(r.avgRating ?? 0).toFixed(1)} · ` : ""}
                {r.city}, {r.country}
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: "center",
    padding: 28,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  emptyTitle: { fontWeight: "800", color: T.ink, fontSize: 15, marginTop: 8 },
  emptyBody: { color: T.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
  cta: {
    marginTop: 8,
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
    marginBottom: 10,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
});
