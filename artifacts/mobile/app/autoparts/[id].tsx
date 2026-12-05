import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsListings, fetchAutopartsStore, formatAutopartsMoney, type AutopartsListing, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsStoreDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [store, setStore] = useState<AutopartsStore | null>(null);
  const [listings, setListings] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      fetchAutopartsStore(id, { token }),
      fetchAutopartsListings({ storeId: Number(id), limit: 40 }, { token }).catch(() => []),
    ])
      .then(([s, items]) => { setStore(s); setListings(items); setError(null); })
      .catch((e) => { setError(e?.message || "Error"); setStore(null); })
      .finally(() => setLoading(false));
  }, [id, token]);

  return (
    <AutopartsShell title={store?.name || t("autoparts_storeDetail") || "Boutique"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error || !store ? (
        <Text style={styles.err}>{error || t("autoparts_storeNotFound") || "Not found"}</Text>
      ) : (
        <View>
          <Text style={styles.meta}>{[store.city, store.country].filter(Boolean).join(", ")}</Text>
          {(store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0 ? (
            <Text style={styles.meta}>★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})</Text>
          ) : null}
          <Text style={[styles.section, { marginTop: 16 }]}>{t("autoparts_storeProducts") || "Produits"}</Text>
          {listings.length === 0 ? (
            <Text style={styles.empty}>{t("autoparts_emptyProductsBody") || "Aucun produit."}</Text>
          ) : listings.map((item) => (
            <Pressable testID="auto-id-e325422d" key={item.id} style={styles.row} onPress={() => router.push(`/autoparts/product/${item.id}` as any)}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  section: { fontSize: 15, fontWeight: "800", color: T.ink, marginBottom: 8 },
  meta: { fontSize: 12, color: T.muted, marginTop: 2 },
  row: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { color: T.muted, fontSize: 13 },
  err: { color: "#B91C1C", fontSize: 13 },
});
