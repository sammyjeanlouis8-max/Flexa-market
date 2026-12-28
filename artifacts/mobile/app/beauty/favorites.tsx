import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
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
    setError(null);
    try {
      setRows(await fetchBeautyFavorites({ token }));
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
      setRows([]);
    }
  }, [token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  return (
    <BeautyShell
      title={t("beauty_tabFavorites") || "Favorites"}
      subtitle={t("beauty_emptyFavoritesBody") || "Salons you saved"}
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
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <>
            <Text style={styles.text}>{t("beauty_emptyFavoritesTitle") || "No favorites yet"}</Text>
            <Pressable style={styles.btn} onPress={() => router.push("/beauty/discover" as any)}>
              <Text style={styles.btnText}>{t("beauty_tabDiscover") || "Discover"}</Text>
            </Pressable>
          </>
        ) : (
          rows.map((b) => (
            <Pressable
              key={b.id}
              style={styles.card}
              onPress={() => router.push(`/beauty/${b.id}` as any)}
            >
              <View style={styles.row}>
                <View style={styles.thumb}>
                  {(b.coverUrl || b.logoUrl) ? (
                    <Image source={{ uri: (b.coverUrl || b.logoUrl) as string }} style={styles.thumbImg} />
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{b.name}</Text>
                  <Text style={styles.muted}>
                    {(b.avgRating ?? 0) > 0 ? `★ ${(b.avgRating ?? 0).toFixed(1)} · ` : ""}
                    {b.city}
                  </Text>
                </View>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  text: { fontWeight: "700", color: T.ink, marginTop: 12 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: T.blushSoft,
    overflow: "hidden",
  },
  thumbImg: { width: "100%", height: "100%" },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  btn: {
    marginTop: 14,
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#b91c1c", marginTop: 12 },
});
