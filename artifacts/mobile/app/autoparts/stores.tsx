import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsStoresScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAutopartsStores({ country: user?.country || undefined, limit: 40 }, { token })
      .then((r) => { setRows(r); setError(null); })
      .catch((e) => { setRows([]); setError(e?.message || "Error"); })
      .finally(() => setLoading(false));
  }, [token, user?.country]);

  return (
    <AutopartsShell title={t("autoparts_storesDirectory") || "Boutiques"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyStoresBody") || "Aucune boutique."}</Text>
      ) : rows.map((s) => (
        <Pressable key={s.id} style={styles.row} onPress={() => router.push(`/autoparts/${s.id}` as any)}>
          <View style={styles.logoWrap}>
            {s.logoUrl ? (
              <Image source={{ uri: s.logoUrl }} style={styles.logo} resizeMode="cover" />
            ) : (
              <Text style={styles.logoFallback}>{s.name.slice(0, 1).toUpperCase()}</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{s.name}{s.identityVerifiedBadge ? " ✓" : ""}</Text>
            <Text style={styles.meta}>{[s.city, s.country].filter(Boolean).join(", ")}</Text>
            {(s.ratingCount || 0) > 0 && (s.avgRating || 0) > 0 ? (
              <Text style={styles.meta}>★ {(s.avgRating || 0).toFixed(1)} ({s.ratingCount})</Text>
            ) : null}
          </View>
        </Pressable>
      ))}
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
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: "hidden",
    backgroundColor: "hsl(152,30%,94%)",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { width: "100%", height: "100%" },
  logoFallback: { fontWeight: "900", color: T.greenSoft, fontSize: 18 },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, fontSize: 12, color: T.muted },
  empty: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", fontSize: 13 },
});
