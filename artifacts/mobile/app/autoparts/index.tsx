import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchAutopartsCategories,
  fetchAutopartsStores,
  type AutopartsCategory,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import { autopartsCategoryImageSource } from "@/lib/autopartsCategoryImages";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

/** Canonical home slugs matching api-server autopartsCategoriesCatalog — fallback only. */
const HOME_CATALOG_FALLBACK: Array<Pick<AutopartsCategory, "slug" | "nameEn" | "nameFr" | "nameHt" | "nameEs">> = [
  { slug: "braking", nameEn: "Braking", nameFr: "Freinage", nameHt: "Frenaj", nameEs: "Frenos" },
  { slug: "filters", nameEn: "Filters", nameFr: "Filtres", nameHt: "Filtè", nameEs: "Filtros" },
  { slug: "lubricants", nameEn: "Lubricants", nameFr: "Lubrifiants", nameHt: "Lubrifyan", nameEs: "Lubricantes" },
  { slug: "suspension", nameEn: "Suspension", nameFr: "Suspension", nameHt: "Sispansyon", nameEs: "Suspensión" },
  { slug: "batteries", nameEn: "Batteries", nameFr: "Batteries", nameHt: "Batri", nameEs: "Baterías" },
  { slug: "lighting", nameEn: "Lighting", nameFr: "Éclairage", nameHt: "Limyè", nameEs: "Iluminación" },
  { slug: "tires", nameEn: "Tires", nameFr: "Pneus", nameHt: "Kawotchou", nameEs: "Llantas" },
  { slug: "accessories", nameEn: "Accessories", nameFr: "Accessoires", nameHt: "Akseswa", nameEs: "Accesorios" },
];

function categoryLabel(
  cat: Pick<AutopartsCategory, "nameEn" | "nameFr" | "nameHt" | "nameEs"> & { slug: string },
  lang: string,
): string {
  if (lang === "fr") return cat.nameFr || cat.nameEn || cat.slug;
  if (lang === "ht") return cat.nameHt || cat.nameFr || cat.nameEn || cat.slug;
  if (lang === "es") return cat.nameEs || cat.nameEn || cat.slug;
  return cat.nameEn || cat.slug;
}

export default function AutopartsHubScreen() {
  const { t, lang } = useLanguage();
  const { token } = useAuth();
  const { country, isReady } = useMarketplace();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const countryTrimmed = (country || "").trim();
  const countryMissing = isReady && !countryTrimmed;

  const load = useCallback(async () => {
    if (!countryTrimmed) {
      setRows([]);
      setError(null);
      return;
    }
    setError(null);
    try {
      const [stores, cats] = await Promise.all([
        fetchAutopartsStores({ country: countryTrimmed, limit: 12 }, { token }),
        fetchAutopartsCategories({ token }).catch(() => [] as AutopartsCategory[]),
      ]);
      setRows(stores);
      setCategories(cats);
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Could not load stores");
      setRows([]);
    }
  }, [token, countryTrimmed, t]);

  useEffect(() => {
    if (!isReady) return;
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load, isReady]);

  const homeCategories = useMemo(() => {
    if (categories.length > 0) {
      return categories.slice(0, 8).map((c) => ({
        slug: c.slug,
        label: categoryLabel(c, lang),
        imageUrl: c.imageUrl ?? null,
      }));
    }
    return HOME_CATALOG_FALLBACK.map((c) => ({
      slug: c.slug,
      label: categoryLabel(c, lang),
      imageUrl: null as string | null,
    }));
  }, [categories, lang]);

  const actions = [
    {
      key: "smart-scan",
      label: t("autoparts_smartScan") || "Smart Scan",
      sub: t("autoparts_smartScanSub") || "Photo, barcode, QR",
      icon: "camera" as const,
      href: "/smart-scan",
    },
    {
      key: "shop-vehicle",
      label: t("autoparts_shopByVehicle") || "Shop by Vehicle",
      sub: t("autoparts_shopByVehicleSub") || "Use your garage",
      icon: "truck" as const,
      href: "/autoparts/garage",
    },
    {
      key: "nearby",
      label: t("autoparts_nearbyStores") || "Nearby Stores",
      sub: t("autoparts_nearbyStoresSub") || "Browse directory",
      icon: "map-pin" as const,
      href: "/autoparts/stores",
    },
    {
      key: "promo",
      label: t("autoparts_promoActions") || "Requests & offers",
      sub: t("autoparts_promoActionsSub") || "Track part requests",
      icon: "tag" as const,
      href: "/autoparts/offers",
    },
  ];

  if (countryMissing) {
    return (
      <AutopartsShell compactHeader scroll={false}>
        <View style={styles.countryEmpty} testID="autoparts-country-required">
          <Feather name="globe" size={28} color={T.green} />
          <Text style={styles.emptyTitle}>
            {t("autoparts_countryRequiredTitle") || "Select a country"}
          </Text>
          <Text style={styles.emptyBody}>
            {t("autoparts_countryRequiredBody") ||
              "Choose your marketplace country to browse nearby Autoparts stores."}
          </Text>
          <Pressable style={styles.countryBtn} onPress={() => router.push("/settings" as any)}>
            <Text style={styles.countryBtnText}>
              {t("autoparts_selectCountry") || "Select country"}
            </Text>
          </Pressable>
        </View>
      </AutopartsShell>
    );
  }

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
          <Text style={styles.heroTitle}>{t("autoparts_heroTitle") || "Auto parts near you"}</Text>
          <Text style={styles.heroBody}>
            {t("autoparts_heroSubtitle") || "Verified stores, Smart Scan, and part requests."}
          </Text>
        </View>

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("autoparts_searchPlaceholder") || "Search a part…"}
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

        <View style={styles.actionsGrid} testID="autoparts-home-actions">
          {actions.map((action) => (
            <Pressable
              key={action.key}
              style={styles.actionTile}
              onPress={() => router.push(action.href as any)}
              testID={`autoparts-action-${action.key}`}
            >
              <View style={styles.actionIcon}>
                <Feather name={action.icon} size={16} color={T.green} />
              </View>
              <Text style={styles.actionLabel} numberOfLines={1}>{action.label}</Text>
              <Text style={styles.actionSub} numberOfLines={2}>{action.sub}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable style={styles.registerCta} onPress={() => router.push("/autoparts/register" as any)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.registerTitle}>{t("autoparts_registerCta") || "Register your Autoparts store"}</Text>
            <Text style={styles.registerBody}>{t("autoparts_registerHint") || "Sell parts and accessories."}</Text>
          </View>
          <View style={styles.registerPill}>
            <Text style={styles.registerPillText}>{t("autoparts_register") || "Register"}</Text>
          </View>
        </Pressable>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t("autoparts_categoriesTitle") || "Categories"}</Text>
          <Pressable onPress={() => router.push("/autoparts/categories" as any)}>
            <Text style={styles.seeAll}>{t("autoparts_seeAll") || "See all"}</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 8 }}>
          {homeCategories.map((c) => {
            const img = autopartsCategoryImageSource(c.slug, c.imageUrl);
            return (
              <Pressable
                key={c.slug}
                style={styles.catTile}
                onPress={() => router.push(`/autoparts/categories?c=${encodeURIComponent(c.slug)}` as any)}
                testID={`autoparts-cat-${c.slug}`}
              >
                <View style={styles.catCircle}>
                  {img ? (
                    <Image source={img} style={styles.catImg} contentFit="cover" />
                  ) : (
                    <Feather name="tool" size={16} color={T.green} />
                  )}
                </View>
                <Text style={styles.catLabel} numberOfLines={1}>{c.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t("autoparts_storesDirectory") || "Autoparts stores"}</Text>
          <Pressable onPress={() => router.push("/autoparts/stores" as any)}>
            <Text style={styles.seeAll}>{t("autoparts_seeAll") || "See all"}</Text>
          </Pressable>
        </View>

        {loading || !isReady ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("autoparts_emptyStoresTitle") || "No stores yet"}</Text>
            <Text style={styles.emptyBody}>{t("autoparts_emptyStoresBody") || "Approved Autoparts stores will appear here."}</Text>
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
                <Text style={styles.viewStore}>{t("autoparts_viewStore") || "View store"} →</Text>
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
  actionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  actionTile: {
    width: "47%",
    flexGrow: 1,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
  },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  actionLabel: { fontSize: 13, fontWeight: "800", color: T.ink },
  actionSub: { fontSize: 11, color: T.muted, marginTop: 2, lineHeight: 14 },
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
    overflow: "hidden",
  },
  catImg: { width: 56, height: 56 },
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
  countryEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 8,
  },
  countryBtn: {
    marginTop: 12,
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  countryBtnText: { color: T.white, fontWeight: "800", fontSize: 14 },
});
