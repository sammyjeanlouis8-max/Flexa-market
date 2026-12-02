import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setRows([]);
      setError(null);
      return;
    }
    setError(null);
    try {
      setRows(await fetchBeautyFavorites({ token }));
    } catch (e: any) {
      setRows([]);
      setError(e?.message || t("beauty_loadError") || "Could not load favorites");
    }
  }, [token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <BeautyShell title={t("beauty_tabFavorites") || "Favorites"} scroll={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.rose}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
        testID="beauty-favorites"
      >
        {!token ? (
          <View style={styles.empty}>
            <Feather name="heart" size={28} color={T.muted} />
            <Text style={styles.emptyTitle}>{t("beauty_signInFavorites") || "Sign in to see favorites"}</Text>
            <Pressable style={styles.cta} onPress={() => router.push("/auth/login" as any)}>
              <Text style={styles.ctaText}>{t("common_signIn") || "Sign in"}</Text>
            </Pressable>
          </View>
        ) : loading ? (
          <ActivityIndicator color={T.rose} style={{ marginTop: 24 }} />
        ) : error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{error}</Text>
            <Pressable style={styles.cta} onPress={() => void load()}>
              <Text style={styles.ctaText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="heart" size={28} color={T.muted} />
            <Text style={styles.emptyTitle}>
              {t("beauty_emptyFavoritesTitle") || "No favorites yet"}
            </Text>
            <Text style={styles.emptyBody}>
              {t("beauty_emptyFavoritesBody") || "Heart a studio or barbershop to find it quickly."}
            </Text>
            <Pressable style={styles.cta} onPress={() => router.push("/beauty/discover" as any)}>
              <Text style={styles.ctaText}>{t("beauty_discoverTitle") || "Discover"}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((b) => (
            <Pressable
              key={b.id}
              style={styles.card}
              onPress={() => router.push(`/beauty/${b.id}` as any)}
              testID={`beauty-favorite-${b.id}`}
            >
              {b.coverUrl || b.logoUrl ? (
                <Image
                  source={{ uri: (b.coverUrl || b.logoUrl)! }}
                  style={styles.thumb}
                />
              ) : (
                <View style={[styles.thumb, styles.thumbPlaceholder]}>
                  <Feather name="scissors" size={18} color={T.rose} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {b.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {(b.avgRating ?? 0) > 0 ? `★ ${(b.avgRating ?? 0).toFixed(1)} · ` : ""}
                  {[b.city, b.country].filter(Boolean).join(", ")}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={T.muted} />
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
  emptyTitle: { fontWeight: "800", color: T.ink, fontSize: 15, marginTop: 8, textAlign: "center" },
  emptyBody: { color: T.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
  cta: {
    marginTop: 12,
    backgroundColor: T.rose,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 13 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: T.blushSoft },
  thumbPlaceholder: { alignItems: "center", justifyContent: "center" },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  meta: { color: T.muted, fontSize: 12, marginTop: 3 },
});
