import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsSearch, formatAutopartsMoney, type AutopartsListing } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsCategoriesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; c?: string }>();
  const [rows, setRows] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchAutopartsSearch({ q: params.q, category: params.c, limit: 40 }, { token })
      .then((r) => { setRows(r.listings); setError(null); })
      .catch((e) => { setRows([]); setError(e?.message || "Error"); })
      .finally(() => setLoading(false));
  }, [params.q, params.c, token]);

  return (
    <AutopartsShell title={t("autoparts_tabProducts") || "Produits"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyProductsBody") || "Aucun produit pour le moment."}</Text>
      ) : rows.map((item) => (
        <Pressable key={item.id} style={styles.row} onPress={() => router.push(`/autoparts/product/${item.id}` as any)}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
        </Pressable>
      ))}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  row: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", fontSize: 13 },
});
