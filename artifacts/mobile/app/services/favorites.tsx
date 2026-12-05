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
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchServicesFavorites, type ServicesBusiness } from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesFavoritesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await fetchServicesFavorites({ token }));
    } catch {
      setRows([]);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <ServicesShell title={t("services_tabFavorites") || "Favorites"} scroll={false}>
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
            <Text style={styles.emptyTitle}>{t("services_emptyFavoritesTitle") || "No favorites yet"}</Text>
            <Text style={styles.emptyBody}>
              {t("services_emptyFavoritesBody") || "Save pros you love to find them quickly."}
            </Text>
            <Pressable testID="auto-favorites-f4aab6f3" style={styles.cta} onPress={() => router.push("/services/discover" as any)}>
              <Text style={styles.ctaText}>{t("services_tabDiscover") || "Discover"}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-favorites-2247058b"
              key={r.id}
              style={styles.card}
              onPress={() => router.push(`/services/${r.id}` as any)}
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
    </ServicesShell>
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
    marginTop: 12,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  meta: { color: T.muted, fontSize: 12, marginTop: 3 },
});
