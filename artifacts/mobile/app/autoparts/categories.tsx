import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsSearch, formatAutopartsMoney, type AutopartsListing } from "@/lib/autopartsApi";
import { AUTOPARTS_PRIMARY_CATEGORIES } from "@/lib/autopartsCategoriesCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsCategoriesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    q?: string;
    c?: string;
    make?: string;
    model?: string;
    year?: string;
    engine?: string;
    trim?: string;
    find?: string;
  }>();
  const [rows, setRows] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchAutopartsSearch(
      {
        q: params.q,
        category: params.c,
        make: params.make,
        model: params.model,
        year: params.year,
        limit: 40,
      },
      { token },
    )
      .then((r) => {
        setRows(r.listings);
        setError(null);
      })
      .catch((e) => {
        setRows([]);
        setError(e?.message || "Error");
      })
      .finally(() => setLoading(false));
  }, [params.q, params.c, params.make, params.model, params.year, token]);

  return (
    <AutopartsShell
      title={t("autoparts_tabProducts") || "Products"}
      subtitle={
        params.q || params.c || params.make || params.model || params.year
          ? [
              t("autoparts_productsFiltered") || "Search results",
              [params.make, params.model, params.year].filter(Boolean).join(" "),
            ]
              .filter(Boolean)
              .join(" · ")
          : t("autoparts_productsSubtitle") || "Browse categories and parts."
      }
    >
      <View style={styles.grid} testID="autoparts-all-categories">
        {AUTOPARTS_PRIMARY_CATEGORIES.map((tile) => {
          const active = params.c === tile.slug;
          return (
            <Pressable
              key={tile.slug}
              style={[styles.tile, active && styles.tileActive]}
              onPress={() => router.setParams({ c: tile.slug })}
              testID={`autoparts-all-cat-${tile.slug}`}
            >
              <Image source={tile.photo} style={styles.photo} contentFit="cover" />
              <Text style={styles.label} numberOfLines={2}>
                {t(tile.labelKey) || tile.fallback}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
      ) : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 && (params.q || params.c || params.make || params.model || params.year) ? (
        <Text style={styles.empty}>
          {t("autoparts_emptyProductsBody") || "Parts published by stores will appear here."}
        </Text>
      ) : (
        rows.map((item) => (
          <Pressable
            key={item.id}
            style={styles.row}
            onPress={() => router.push(`/autoparts/product/${item.id}` as any)}
          >
            {item.imageUrl || item.imageUrls?.[0] ? (
              <Image source={{ uri: (item.imageUrl || item.imageUrls?.[0])! }} style={styles.productPhoto} contentFit="cover" />
            ) : (
              <View style={styles.productPhoto} />
            )}
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
          </Pressable>
        ))
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  tile: {
    width: "23%",
    flexGrow: 1,
    maxWidth: "24%",
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  tileActive: { borderColor: T.greenSoft, borderWidth: 2 },
  photo: { width: "100%", aspectRatio: 1, backgroundColor: T.blushSoft },
  label: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    fontSize: 10,
    fontWeight: "800",
    color: T.green,
    textAlign: "center",
  },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  productPhoto: { width: "100%", aspectRatio: 1.5, borderRadius: 8, backgroundColor: T.blushSoft, marginBottom: 8 },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", fontSize: 13 },
});
