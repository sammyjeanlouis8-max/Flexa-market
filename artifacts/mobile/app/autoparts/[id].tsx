import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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

  const gallery = store?.photos?.filter(Boolean) || [];

  return (
    <AutopartsShell title={store?.name || t("autoparts_storeDetail") || "Boutique"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error || !store ? (
        <Text style={styles.err}>{error || t("autoparts_storeNotFound") || "Not found"}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={styles.cover} testID="autoparts-store-cover">
            {store.coverUrl ? (
              <Image source={{ uri: store.coverUrl }} style={styles.coverImg} resizeMode="cover" />
            ) : (
              <View style={styles.coverPlaceholder}>
                <Text style={styles.coverPlaceholderText}>{t("autoparts_noCover") || "No cover"}</Text>
              </View>
            )}
            <View style={styles.logoWrap} testID="autoparts-store-logo">
              {store.logoUrl ? (
                <Image source={{ uri: store.logoUrl }} style={styles.logo} resizeMode="cover" />
              ) : (
                <Text style={styles.logoFallback}>{store.name.slice(0, 1).toUpperCase()}</Text>
              )}
            </View>
          </View>
          <Text style={styles.name}>{store.name}{store.identityVerifiedBadge ? " ✓" : ""}</Text>
          <Text style={styles.meta}>
            {[store.streetAddress, store.city, store.country].filter(Boolean).join(", ")}
          </Text>
          {(store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0 ? (
            <Text style={styles.meta}>★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})</Text>
          ) : null}
          {store.description ? <Text style={styles.desc}>{store.description}</Text> : null}

          {gallery.length > 0 ? (
            <View testID="autoparts-store-gallery">
              <Text style={[styles.section, { marginTop: 16 }]}>{t("autoparts_storeGallery") || "Gallery"}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {gallery.map((url) => (
                  <Image key={url} source={{ uri: url }} style={styles.galleryThumb} resizeMode="cover" />
                ))}
              </ScrollView>
            </View>
          ) : null}

          <Text style={[styles.section, { marginTop: 16 }]}>{t("autoparts_storeProducts") || "Produits"}</Text>
          {listings.length === 0 ? (
            <Text style={styles.empty}>{t("autoparts_emptyProductsBody") || "Aucun produit."}</Text>
          ) : listings.map((item) => (
            <Pressable key={item.id} style={styles.row} onPress={() => router.push(`/autoparts/product/${item.id}` as any)}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  cover: { marginBottom: 28, borderRadius: 16, overflow: "visible" },
  coverImg: { width: "100%", aspectRatio: 16 / 9, borderRadius: 16, backgroundColor: "#1f2d28" },
  coverPlaceholder: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 16,
    backgroundColor: "#1f2d28",
    alignItems: "center",
    justifyContent: "center",
  },
  coverPlaceholderText: { color: "rgba(255,255,255,0.55)", fontSize: 12 },
  logoWrap: {
    position: "absolute",
    left: 12,
    bottom: -24,
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: "hidden",
    borderWidth: 3,
    borderColor: "#fff",
    backgroundColor: "hsl(152,30%,94%)",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { width: "100%", height: "100%" },
  logoFallback: { fontSize: 22, fontWeight: "900", color: T.greenSoft },
  name: { fontSize: 18, fontWeight: "900", color: T.ink, marginTop: 4 },
  section: { fontSize: 15, fontWeight: "800", color: T.ink, marginBottom: 8 },
  meta: { fontSize: 12, color: T.muted, marginTop: 2 },
  desc: { marginTop: 8, fontSize: 13, color: T.ink, lineHeight: 18 },
  galleryThumb: { width: 112, height: 112, borderRadius: 12, backgroundColor: T.border },
  row: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { color: T.muted, fontSize: 13 },
  err: { color: "#B91C1C", fontSize: 13 },
});
