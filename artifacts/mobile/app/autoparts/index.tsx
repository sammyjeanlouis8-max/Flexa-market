import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

const HOME_CATS = [
  { slug: "brakes", label: "Freins" },
  { slug: "filters", label: "Filtres" },
  { slug: "oils-fluids", label: "Huiles" },
  { slug: "ignition", label: "Allumage" },
  { slug: "suspension", label: "Suspension" },
  { slug: "accessories", label: "Accessoires" },
];

export default function AutopartsHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await fetchAutopartsStores({ country: user?.country || "Haiti", limit: 12 }, { token }));
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Could not load stores");
      setRows([]);
    }
  }, [token, user?.country, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <AutopartsShell compactHeader scroll={false}>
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
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>{t("autoparts_hubTitle") || "Autoparts"}</Text>
          <Text style={styles.heroTitle}>{t("autoparts_heroTitle") || "Pièces auto près de chez vous"}</Text>
          <Text style={styles.heroBody}>
            {t("autoparts_heroSubtitle") || "Boutiques vérifiées, Smart Scan, et demandes de pièces."}
          </Text>
        </View>

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("autoparts_searchPlaceholder") || "Rechercher une pièce…"}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={() =>
              router.push(`/autoparts/categories${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}` as any)
            }
          />
          <Pressable style={styles.camBtn} onPress={() => router.push("/smart-scan" as any)} testID="autoparts-search-camera">
            <Feather name="camera" size={16} color={T.green} />
          </Pressable>
        </View>

        <Pressable style={styles.registerCta} onPress={() => router.push("/autoparts/register" as any)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.registerTitle}>{t("autoparts_registerCta") || "Register your Autoparts store"}</Text>
            <Text style={styles.registerBody}>{t("autoparts_registerHint") || "Vendez pièces et accessoires."}</Text>
          </View>
          <View style={styles.registerPill}>
            <Text style={styles.registerPillText}>{t("autoparts_register") || "S'inscrire"}</Text>
          </View>
        </Pressable>

        <Text style={styles.sectionTitle}>{t("autoparts_categoriesTitle") || "Catégories"}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 8 }}>
          {HOME_CATS.map((c) => (
            <Pressable
              key={c.slug}
              style={styles.catTile}
              onPress={() => router.push(`/autoparts/categories?c=${c.slug}` as any)}
            >
              <View style={styles.catCircle}>
                <Feather name="tool" size={16} color={T.green} />
              </View>
              <Text style={styles.catLabel} numberOfLines={1}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t("autoparts_storesDirectory") || "Boutiques Autoparts"}</Text>
          <Pressable onPress={() => router.push("/autoparts/stores" as any)}>
            <Text style={styles.seeAll}>{t("autoparts_seeAll") || "Voir tout"}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("autoparts_emptyStoresTitle") || "Aucune boutique pour le moment"}</Text>
            <Text style={styles.emptyBody}>{t("autoparts_emptyStoresBody") || "Les boutiques approuvées apparaîtront ici."}</Text>
          </View>
        ) : (
          rows.map((store) => {
            const hasRating = (store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0;
            return (
              <Pressable
                key={store.id}
                style={styles.card}
                onPress={() => router.push(`/autoparts/${store.id}` as any)}
              >
                <View style={styles.cardRow}>
                  <View style={styles.thumb}>
                    {store.logoUrl ? (
                      <Image source={{ uri: store.logoUrl }} style={styles.thumbImg} contentFit="cover" />
                    ) : (
                      <Text style={styles.thumbLetter}>{store.name.slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {store.name}{store.identityVerifiedBadge ? " ✓" : ""}
                    </Text>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {[store.city, store.country].filter(Boolean).join(", ")}
                    </Text>
                    {hasRating ? (
                      <Text style={styles.rating}>★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})</Text>
                    ) : null}
                  </View>
                </View>
                <Text style={styles.viewStore}>{t("autoparts_viewStore") || "Voir la boutique"} →</Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: T.green,
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    overflow: "hidden",
  },
  heroEyebrow: { color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  heroTitle: { color: T.white, fontSize: 24, fontWeight: "900", marginTop: 4 },
  heroBody: { color: "rgba(255,255,255,0.85)", fontSize: 13, marginTop: 8, lineHeight: 18 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    marginBottom: 12,
  },
  searchInput: { flex: 1, paddingVertical: 12, paddingHorizontal: 8, fontSize: 14, color: T.ink },
  camBtn: {
    width: 40,
    height: 40,
    marginRight: 6,
    borderRadius: 10,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  registerCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 14,
    marginBottom: 16,
  },
  registerTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  registerBody: { fontSize: 12, color: T.muted, marginTop: 2 },
  registerPill: { backgroundColor: T.orange, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  registerPillText: { color: T.white, fontSize: 11, fontWeight: "800" },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: T.ink },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.orange },
  catTile: { width: 72, alignItems: "center" },
  catCircle: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  catLabel: { marginTop: 6, fontSize: 11, fontWeight: "700", color: T.ink },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginTop: 10,
  },
  cardRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  thumbImg: { width: "100%", height: "100%" },
  thumbLetter: { fontSize: 18, fontWeight: "900", color: T.green },
  cardTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  cardMeta: { fontSize: 11, color: T.muted, marginTop: 2 },
  rating: { fontSize: 12, fontWeight: "700", color: T.ink, marginTop: 4 },
  viewStore: { marginTop: 10, fontSize: 12, fontWeight: "800", color: T.greenSoft },
  empty: { padding: 20, alignItems: "center" },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", marginTop: 6 },
  err: { color: "#B91C1C", fontSize: 13, marginTop: 12 },
});
