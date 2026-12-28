import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import { fetchAutopartsFavorites, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsFavoritesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await fetchAutopartsFavorites({ token }));
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Error");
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
    <AutopartsShell title={t("autoparts_tabFavorites") || "Favorites"} scroll={false}>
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
            <Text style={styles.empty}>{t("autoparts_emptyFavoritesTitle") || "No favorites yet"}</Text>
            <Pressable style={styles.btn} onPress={() => router.push("/autoparts/stores" as any)}>
              <Text style={styles.btnText}>{t("autoparts_tabStores") || "Stores"}</Text>
            </Pressable>
          </>
        ) : (
          rows.map((s) => (
            <Pressable
              key={s.id}
              style={styles.card}
              onPress={() => router.push(`/autoparts/${s.id}` as any)}
            >
              <Text style={styles.title}>{s.name}</Text>
              <Text style={styles.meta}>
                {s.city}, {s.country}
                {s.avgRating ? ` · ★ ${Number(s.avgRating).toFixed(1)}` : ""}
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  btn: {
    marginTop: 12,
    alignSelf: "center",
    backgroundColor: T.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C", marginTop: 16 },
});
