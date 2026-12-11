import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchAutopartsCategories,
  fetchAutopartsSearch,
  formatAutopartsMoney,
  type AutopartsCategory,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_CATEGORY_VISUALS,
  labelForAutopartsCategory,
  photoForAutopartsCategory,
} from "@/lib/autopartsCategoriesCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

function localizedName(cat: AutopartsCategory | undefined, slug: string, lang: string): string {
  if (lang === "en" || !lang) return labelForAutopartsCategory(slug);
  if (lang === "fr" && cat?.nameFr) return cat.nameFr;
  if (lang === "ht" && cat?.nameHt) return cat.nameHt;
  if (lang === "es" && cat?.nameEs) return cat.nameEs;
  return cat?.nameEn || labelForAutopartsCategory(slug);
}

export default function AutopartsCategoriesScreen() {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browseCountry = String(user?.country || marketCountry || "").trim();
  const router = useRouter();
  const params = useLocalSearchParams<{
    q?: string;
    c?: string;
    all?: string;
    vehicleMake?: string;
    vehicleModel?: string;
    vehicleYear?: string;
  }>();

  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [rows, setRows] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hasQuery = Boolean(
    params.q ||
      params.c ||
      params.vehicleMake ||
      params.vehicleModel ||
      params.vehicleYear,
  );
  const showAllGrid = params.all === "1" || !hasQuery;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const tasks: Promise<unknown>[] = [
      fetchAutopartsCategories({ token }).catch(() => [] as AutopartsCategory[]),
    ];
    if (hasQuery) {
      tasks.push(
        fetchAutopartsSearch(
          {
            q: params.q,
            category: params.c,
            vehicleMake: params.vehicleMake,
            vehicleModel: params.vehicleModel,
            vehicleYear: params.vehicleYear,
            country: browseCountry || undefined,
            limit: 40,
          },
          { token },
        ),
      );
    }
    Promise.all(tasks)
      .then((results) => {
        if (cancelled) return;
        setCategories(results[0] as AutopartsCategory[]);
        if (hasQuery) {
          const search = results[1] as { listings: AutopartsListing[] };
          setRows(search.listings || []);
        } else {
          setRows([]);
        }
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setError(e.message || "Error");
          setRows([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    params.q,
    params.c,
    params.vehicleMake,
    params.vehicleModel,
    params.vehicleYear,
    hasQuery,
    token,
    browseCountry,
  ]);

  const tiles = useMemo(() => {
    const bySlug = new Map(categories.map((c) => [c.slug, c]));
    const order = AUTOPARTS_CATEGORY_VISUALS.map((v) => v.slug);
    const slugs =
      categories.length > 0
        ? [...categories]
            .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.id - b.id)
            .map((c) => c.slug)
        : order;
    // ensure 20 visuals covered
    const seen = new Set(slugs);
    for (const s of order) if (!seen.has(s)) slugs.push(s);
    return slugs.map((slug) => {
      const cat = bySlug.get(slug);
      return {
        slug,
        label: localizedName(cat, slug, lang),
        photo: photoForAutopartsCategory(slug),
      };
    });
  }, [categories, lang]);

  const title = hasQuery
    ? t("autoparts_tabProducts") || "Products"
    : t("autoparts_allCategories") || "All Categories";

  const subtitle = [
    params.q ? `"${params.q}"` : null,
    params.c ? localizedName(categories.find((c) => c.slug === params.c), params.c, lang) : null,
    params.vehicleMake
      ? [params.vehicleYear, params.vehicleMake, params.vehicleModel].filter(Boolean).join(" ")
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <AutopartsShell title={title} subtitle={subtitle || undefined}>
      {showAllGrid ? (
        <View style={styles.grid}>
          {tiles.map((tile) => (
            <Pressable testID="auto-categories-be001855"
              key={tile.slug}
              style={styles.tile}
              onPress={() =>
                router.push(`/autoparts/categories?c=${encodeURIComponent(tile.slug)}` as any)
              }
            >
              <Image source={{ uri: tile.photo }} style={styles.tileImg} contentFit="cover" />
              <Text style={styles.tileLabel} numberOfLines={2}>
                {tile.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {hasQuery ? (
        <View style={{ marginTop: showAllGrid ? 16 : 0 }}>
          {loading ? (
            <ActivityIndicator color={T.accent} />
          ) : error ? (
            <View style={styles.empty}>
              <Text style={styles.err}>{error}</Text>
              <Pressable testID="auto-categories-ce3b21dd"
                style={styles.retry}
                onPress={() => {
                  setLoading(true);
                  fetchAutopartsSearch(
                    {
                      q: params.q,
                      category: params.c,
                      vehicleMake: params.vehicleMake,
                      vehicleModel: params.vehicleModel,
                      vehicleYear: params.vehicleYear,
                      country: browseCountry || undefined,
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
                }}
              >
                <Text style={styles.retryText}>{t("autoparts_retry") || "Retry"}</Text>
              </Pressable>
            </View>
          ) : rows.length === 0 ? (
            <Text style={styles.emptyText}>
              {t("autoparts_emptyProductsBody") || "Parts published by stores will appear here."}
            </Text>
          ) : (
            rows.map((item) => (
              <Pressable testID="auto-categories-70d26886"
                key={item.id}
                style={styles.row}
                onPress={() => router.push(`/autoparts/product/${item.id}` as any)}
              >
                {item.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]} />
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title}
                  </Text>
                  {item.brand || item.oemNumber ? (
                    <Text style={styles.meta} numberOfLines={1}>
                      {[item.brand, item.oemNumber].filter(Boolean).join(" · ")}
                    </Text>
                  ) : null}
                  <Text style={styles.price}>
                    {formatAutopartsMoney(item.price, item.currency)}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </View>
      ) : loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 12 }} />
      ) : null}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  tile: {
    width: "18.5%",
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
    paddingBottom: 6,
  },
  tileImg: { width: "100%", aspectRatio: 1, backgroundColor: T.blushSoft },
  tileLabel: {
    fontSize: 9,
    fontWeight: "700",
    color: T.ink,
    textAlign: "center",
    marginTop: 4,
    paddingHorizontal: 2,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 10,
    marginBottom: 8,
    alignItems: "center",
  },
  thumb: { width: 64, height: 64, borderRadius: 10, overflow: "hidden" },
  thumbEmpty: { backgroundColor: T.blushSoft },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { marginTop: 2, fontSize: 11, color: T.muted },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { alignItems: "center", padding: 16 },
  emptyText: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", fontSize: 13, textAlign: "center" },
  retry: {
    marginTop: 10,
    backgroundColor: T.green,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: { color: T.white, fontWeight: "800", fontSize: 12 },
});
