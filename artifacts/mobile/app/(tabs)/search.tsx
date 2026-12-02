/**
 * Categories / Search tab — web "Categories" bottom nav equivalent.
 * Visual search (camera/gallery) + cross-module global search sections.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ListingCard } from "@/components/ListingCard";
import { SearchBar } from "@/components/SearchBar";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";
import { tr } from "@/i18n/nativeScreens";
import { fetchCategories, fetchListings, type Listing } from "@/lib/api";
import {
  fetchGlobalSearch,
  mapGlobalSearchHrefToRoute,
  type GlobalSearchSection,
} from "@/lib/globalSearchApi";
import {
  captureFromCamera,
  pickFromGallery,
  type NativePickedPhoto,
} from "@/lib/nativePhotoPicker";
import { postVisualSearch } from "@/lib/visualSearchApi";

type Category = { id: number | string; name: string; slug: string; icon?: string };

type VsState =
  | { status: "idle" }
  | { status: "analyzing"; previewUri?: string }
  | {
      status: "done";
      previewUri?: string;
      keywords: string;
      description: string;
      confidence: string;
    }
  | { status: "error"; message: string; previewUri?: string };

export default function CategoriesTab() {
  const params = useLocalSearchParams<{ category?: string; q?: string; boosted?: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const { lang, t } = useLanguage();
  const { country } = useMarketplace();
  const listPadBottom = useTabContentPaddingBottom();

  const [query, setQuery] = useState(params.q ? String(params.q) : "");
  const [category, setCategory] = useState<string | null>(
    params.category ? String(params.category) : null,
  );
  const [boostedOnly, setBoostedOnly] = useState(params.boosted === "true");
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [globalSections, setGlobalSections] = useState<GlobalSearchSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vs, setVs] = useState<VsState>({ status: "idle" });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qTrim = query.trim();
      const [cats, page1, global] = await Promise.all([
        fetchCategories({ token }).catch(() => []),
        fetchListings(
          {
            country,
            q: qTrim || undefined,
            category: category || undefined,
            page: 1,
            limit: 40,
          },
          { token },
        ),
        qTrim.length >= 2
          ? fetchGlobalSearch(
              { q: qTrim, country, limit: 6 },
              { token },
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      const catList = Array.isArray(cats)
        ? cats
        : Array.isArray((cats as { categories?: Category[] })?.categories)
          ? (cats as { categories: Category[] }).categories
          : [];
      setCategories(catList as Category[]);
      let rows = page1.listings ?? [];
      if (boostedOnly) rows = rows.filter((l) => l.isBoosted);
      setListings(rows);
      setGlobalSections(
        (global?.sections ?? []).filter((s) => (s.results?.length ?? 0) > 0),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common_loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [boostedOnly, category, country, query, t, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (params.category) setCategory(String(params.category));
    if (params.q) setQuery(String(params.q));
    if (params.boosted === "true") setBoostedOnly(true);
  }, [params.boosted, params.category, params.q]);

  const requireAuthForScan = useCallback(() => {
    if (token) return true;
    router.push("/auth/login");
    return false;
  }, [router, token]);

  const runVisualOnPhoto = useCallback(
    async (photo: NativePickedPhoto) => {
      if (!token) return;
      setVs({ status: "analyzing", previewUri: photo.localUri });
      try {
        const data = await postVisualSearch(
          { photo, language: lang, mode: "search" },
          { token },
        );
        setVs({
          status: "done",
          previewUri: photo.localUri,
          keywords: data.keywords || "",
          description: data.description || "",
          confidence: String(data.confidence || "low"),
        });
      } catch (e) {
        setVs({
          status: "error",
          previewUri: photo.localUri,
          message: e instanceof Error ? e.message : t("visualSearch_error"),
        });
      }
    },
    [lang, t, token],
  );

  const openCamera = useCallback(async () => {
    if (!requireAuthForScan()) return;
    const photos = await captureFromCamera({
      copy: {
        title: t("visualSearch_title"),
        gallery: t("nativePhoto_gallery"),
        camera: t("nativePhoto_camera"),
        cancel: t("nativePhoto_cancel"),
        permPhotos: t("nativePhoto_permPhotos"),
        permCamera: t("nativePhoto_permCamera"),
      },
    });
    if (photos[0]) void runVisualOnPhoto(photos[0]);
  }, [requireAuthForScan, runVisualOnPhoto, t]);

  const openGallery = useCallback(async () => {
    if (!requireAuthForScan()) return;
    const photos = await pickFromGallery({
      copy: {
        title: t("visualSearch_title"),
        gallery: t("nativePhoto_gallery"),
        camera: t("nativePhoto_camera"),
        cancel: t("nativePhoto_cancel"),
        permPhotos: t("nativePhoto_permPhotos"),
        permCamera: t("nativePhoto_permCamera"),
      },
    });
    if (photos[0]) void runVisualOnPhoto(photos[0]);
  }, [requireAuthForScan, runVisualOnPhoto, t]);

  const applyVisualKeywords = useCallback(() => {
    if (vs.status === "done" && vs.keywords) {
      setQuery(vs.keywords);
    }
    setVs({ status: "idle" });
  }, [vs]);

  const skipVisual = useCallback(() => {
    setVs({ status: "idle" });
  }, []);

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.scanRow}>
        <Pressable
          style={styles.scanBtn}
          onPress={() => void openCamera()}
          accessibilityLabel={t("visualSearch_camera")}
          testID="btn-visual-search-camera"
        >
          <Feather name="camera" size={16} color={colors.flexaGreen} />
          <Text style={styles.scanBtnText}>{t("visualSearch_camera")}</Text>
        </Pressable>
        <Pressable
          style={styles.scanBtn}
          onPress={() => void openGallery()}
          accessibilityLabel={t("visualSearch_gallery")}
          testID="btn-visual-search-gallery"
        >
          <Feather name="image" size={16} color={colors.flexaGreen} />
          <Text style={styles.scanBtnText}>{t("visualSearch_gallery")}</Text>
        </Pressable>
      </View>

      {vs.status !== "idle" ? (
        <View style={styles.vsCard} testID="visual-search-panel">
          {vs.previewUri ? (
            <Image source={{ uri: vs.previewUri }} style={styles.vsPreview} contentFit="cover" />
          ) : null}
          {vs.status === "analyzing" ? (
            <View style={styles.vsBody}>
              <ActivityIndicator color={colors.flexaGreen} />
              <Text style={styles.vsMuted}>{t("visualSearch_analyzing")}</Text>
            </View>
          ) : null}
          {vs.status === "error" ? (
            <View style={styles.vsBody}>
              <Text style={styles.vsError}>{vs.message}</Text>
              <Pressable style={styles.vsSecondary} onPress={skipVisual}>
                <Text style={styles.vsSecondaryText}>{t("visualSearch_skip")}</Text>
              </Pressable>
            </View>
          ) : null}
          {vs.status === "done" ? (
            <View style={styles.vsBody}>
              {vs.confidence === "low" || !vs.keywords ? (
                <Text style={styles.vsWarn}>{t("visualSearch_lowConfidence")}</Text>
              ) : (
                <Text style={styles.vsFound}>
                  {tr(t, "visualSearch_found", { keywords: vs.keywords })}
                </Text>
              )}
              {vs.description ? <Text style={styles.vsMuted}>{vs.description}</Text> : null}
              <View style={styles.vsActions}>
                {vs.keywords ? (
                  <Pressable style={styles.vsPrimary} onPress={applyVisualKeywords}>
                    <Text style={styles.vsPrimaryText}>{t("visualSearch_apply")}</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.vsSecondary} onPress={skipVisual}>
                  <Text style={styles.vsSecondaryText}>{t("visualSearch_skip")}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {[{ id: "all", name: "All", slug: "", icon: "" }, ...categories].map((item) => {
          const selected =
            (item.slug || null) === category || (!item.slug && !category);
          return (
            <Pressable
              key={String(item.id)}
              onPress={() => setCategory(item.slug || null)}
              style={[styles.chip, selected && styles.chipActive]}
            >
              {item.icon ? <Text>{item.icon} </Text> : null}
              <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                {item.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        style={[styles.boostFilter, boostedOnly && styles.boostFilterOn]}
        onPress={() => setBoostedOnly((v) => !v)}
      >
        <Feather
          name="zap"
          size={14}
          color={boostedOnly ? "#FFFFFF" : colors.flexaOrange}
        />
        <Text style={[styles.boostText, boostedOnly && { color: "#FFFFFF" }]}>
          Flexa Picks / Boosted
        </Text>
      </Pressable>

      {globalSections.length > 0 ? (
        <View style={styles.globalWrap}>
          <Text style={styles.globalTitle}>{t("globalSearch_title")}</Text>
          {globalSections.map((section) => (
            <View key={section.module} style={styles.globalSection}>
              <Text style={styles.globalSectionLabel}>{section.label}</Text>
              {section.results.map((row) => (
                <Pressable
                  key={row.id}
                  style={styles.globalRow}
                  onPress={() =>
                    router.push(mapGlobalSearchHrefToRoute(row.href, row.module) as never)
                  }
                >
                  {row.imageUrl ? (
                    <Image
                      source={{ uri: row.imageUrl }}
                      style={styles.globalThumb}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.globalThumb, styles.globalThumbEmpty]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.globalRowTitle} numberOfLines={1}>
                      {row.title}
                    </Text>
                    <Text style={styles.globalRowMeta} numberOfLines={1}>
                      {[row.seller, row.country].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={16} color="#94A3B8" />
                </Pressable>
              ))}
            </View>
          ))}
          <Text style={styles.marketSectionTitle}>{t("globalSearch_marketResults")}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title="Categories" showBrand={false} />
      <View style={styles.body}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onSubmit={() => void load()}
          placeholder={t("visualSearch_placeholder") || "Search products, brands…"}
        />

        {loading && listings.length === 0 ? (
          <ActivityIndicator color={colors.flexaGreen} style={{ marginTop: 40 }} />
        ) : error ? (
          <Text style={styles.message}>{error}</Text>
        ) : (
          <FlatList
            data={listings}
            keyExtractor={(item) => String(item.id)}
            numColumns={2}
            columnWrapperStyle={styles.row}
            ListHeaderComponent={listHeader}
            contentContainerStyle={[styles.list, { paddingBottom: listPadBottom }]}
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={load}
                tintColor={colors.flexaGreen}
              />
            }
            ListEmptyComponent={
              <Text style={styles.message}>
                {query.trim()
                  ? t("globalSearch_empty")
                  : `No products in ${country}.`}
              </Text>
            }
            renderItem={({ item }) => <ListingCard item={item} />}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  body: { flex: 1, paddingHorizontal: 12, paddingTop: 10, gap: 10 },
  headerBlock: { gap: 10, marginBottom: 8 },
  scanRow: { flexDirection: "row", gap: 8 },
  scanBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    backgroundColor: "#ECFDF5",
    borderRadius: 12,
    paddingVertical: 10,
  },
  scanBtnText: { fontSize: 12, fontWeight: "700", color: colors.flexaGreen },
  vsCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    overflow: "hidden",
  },
  vsPreview: { width: "100%", height: 120 },
  vsBody: { padding: 12, gap: 8 },
  vsMuted: { fontSize: 12, color: "#64748B", lineHeight: 17 },
  vsFound: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  vsWarn: { fontSize: 13, fontWeight: "600", color: "#B45309" },
  vsError: { fontSize: 13, color: "#B91C1C", fontWeight: "600" },
  vsActions: { flexDirection: "row", gap: 8, marginTop: 4 },
  vsPrimary: {
    flex: 1,
    backgroundColor: colors.flexaGreen,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  vsPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  vsSecondary: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    paddingVertical: 10,
    alignItems: "center",
  },
  vsSecondaryText: { color: "#475569", fontWeight: "700", fontSize: 13 },
  chips: { gap: 8, paddingVertical: 4 },
  chip: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
  },
  chipActive: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  chipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  chipTextActive: { color: "#FFFFFF" },
  boostFilter: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.flexaOrange,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  boostFilterOn: { backgroundColor: colors.flexaOrange, borderColor: colors.flexaOrange },
  boostText: { color: colors.flexaOrange, fontWeight: "700", fontSize: 12 },
  globalWrap: { gap: 10, marginTop: 4 },
  globalTitle: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  globalSection: { gap: 6 },
  globalSectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  globalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  globalThumb: { width: 44, height: 44, borderRadius: 8 },
  globalThumbEmpty: { backgroundColor: "#E2E8F0" },
  globalRowTitle: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  globalRowMeta: { fontSize: 11, color: "#64748B", marginTop: 2 },
  marketSectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0F172A",
    marginTop: 4,
  },
  row: { gap: 8, marginBottom: 8 },
  list: { paddingBottom: 40, paddingTop: 4 },
  message: { textAlign: "center", color: "#64748B", marginTop: 32 },
});
