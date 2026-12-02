import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsListing, formatAutopartsMoney, type AutopartsListing } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [item, setItem] = useState<AutopartsListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchAutopartsListing(id, { token })
      .then((r) => { setItem(r); setError(null); })
      .catch((e) => { setItem(null); setError(e?.message || "Error"); })
      .finally(() => setLoading(false));
  }, [id, token]);

  const image = item?.imageUrl || item?.imageUrls?.[0];

  return (
    <AutopartsShell title={item?.title || t("autoparts_productDetail") || "Produit"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error || !item ? (
        <Text style={styles.err}>{error || "Not found"}</Text>
      ) : (
        <View>
          {image ? <Image source={{ uri: image }} style={styles.image} contentFit="cover" /> : null}
          <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
          {item.brand ? <Text style={styles.meta}>{item.brand}</Text> : null}
          {item.oemNumber ? <Text style={styles.meta}>OEM {item.oemNumber}</Text> : null}
          {item.description ? <Text style={styles.body}>{item.description}</Text> : null}
          {item.storeId ? (
            <Pressable onPress={() => router.push(`/autoparts/${item.storeId}` as any)}>
              <Text style={styles.link}>{t("autoparts_viewStore") || "Voir la boutique"} →</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  image: { width: "100%", height: 200, borderRadius: 16, backgroundColor: T.blushSoft, marginBottom: 12 },
  price: { fontSize: 20, fontWeight: "900", color: T.greenSoft },
  meta: { marginTop: 6, color: T.muted, fontSize: 13 },
  body: { marginTop: 12, color: T.ink, fontSize: 14, lineHeight: 20 },
  link: { marginTop: 14, color: T.greenSoft, fontWeight: "800" },
  err: { color: "#B91C1C" },
});
