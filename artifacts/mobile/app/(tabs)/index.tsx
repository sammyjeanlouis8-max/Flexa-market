/**
 * Native Home — matches mobile web layout (green chrome via AppHeader/drawer,
 * category strip, boosted hero, Shop by Category, Today's Picks 2-col grid, FAB CalcAI).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { SkeletonCard } from "@/components/SkeletonCard";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchCategories,
  fetchHomePicks,
  fetchHomeStats,
  fetchListings,
  recordHomeSearch,
  type Listing,
} from "@/lib/api";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";
import { resolveMediaUrl } from "@/lib/mediaUrl";

type Category = {
  id: number | string;
  name: string;
  slug: string;
  icon?: string;
};

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

function formatPrice(listing: Listing) {
  const n = Number(listing.price || 0);
  const cur = listing.currency === "HTG" ? "G" : listing.currency === "DOP" ? "RD$" : "$";
  return `${cur}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export default function HomeTab() {
  const router = useRouter();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const { country, isReady } = useMarketplace();

  const [query, setQuery] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [featured, setFeatured] = useState<Listing[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [picks, setPicks] = useState<{ key: string; rows: Listing[] } | null>(null);
  const feedKey =
    token && user && isReady && !query.trim() && !activeCategory
      ? JSON.stringify([user.id, country])
      : "";
  useFocusEffect(
    useCallback(() => {
      if (!feedKey || !token || refreshing) {
        setPicks(null);
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let live = true;
      void fetchHomePicks(token, controller.signal)
        .then((rows) => {
          if (live) {
            setPicks({
              key: feedKey,
              rows: rows.filter((r) => r.country === country).slice(0, 10),
            });
          }
        })
        .catch(() => {
          if (live) setPicks(null);
        })
        .finally(() => clearTimeout(timer));
      return () => {
        live = false;
        clearTimeout(timer);
        controller.abort();
      };
    }, [feedKey, token, refreshing, country]),
  );
  const visiblePicks = picks?.key === feedKey ? picks.rows : [];
  const homeRows = useMemo(() => {
    const seen = new Set<number>();
    return [...visiblePicks, ...listings].filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }, [visiblePicks, listings]);

  const loadHome = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!isReady) return;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [stats, page1, cats] = await Promise.all([
          fetchHomeStats(country, { token }),
          fetchListings(
            {
              country,
              page: 1,
              limit: 20,
              category: activeCategory || undefined,
            },
            { token },
          ),
          fetchCategories({ token }).catch(() => []),
        ]);
        setFeatured(stats.featuredListings ?? []);
        const rows =
          (page1.listings && page1.listings.length > 0
            ? page1.listings
            : stats.recentListings) ?? [];
        setListings(rows);
        setPage(page1.page ?? 1);
        setTotalPages(page1.totalPages ?? 1);
        const catList = Array.isArray(cats)
          ? cats
          : Array.isArray((cats as any)?.categories)
            ? (cats as any).categories
            : [];
        setCategories(catList as Category[]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load marketplace");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeCategory, country, isReady, token],
  );

  useEffect(() => {
    void loadHome("initial");
  }, [loadHome]);

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page1 = await fetchListings(
        {
          country,
          q: query.trim() || undefined,
          page: 1,
          limit: 20,
          category: activeCategory || undefined,
        },
        { token },
      );
      if (token && query.trim().length >= 2) {
        void recordHomeSearch(token, query, activeCategory).catch(() => {});
      }
      setListings(page1.listings ?? []);
      setPage(page1.page ?? 1);
      setTotalPages(page1.totalPages ?? 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }, [activeCategory, country, query, token]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const data = await fetchListings(
        {
          country,
          q: query.trim() || undefined,
          page: next,
          limit: 20,
          category: activeCategory || undefined,
        },
        { token },
      );
      setListings((prev) => [...prev, ...(data.listings ?? [])]);
      setPage(data.page ?? next);
      setTotalPages(data.totalPages ?? totalPages);
    } catch {
      /* ignore */
    } finally {
      setLoadingMore(false);
    }
  }, [activeCategory, country, loading, loadingMore, page, query, token, totalPages]);

  const hero = useMemo(() => {
    return (
      featured.find((l) => l.isBoosted) ||
      featured[0] ||
      listings.find((l) => l.isBoosted) ||
      listings[0] ||
      null
    );
  }, [featured, listings]);

  const heroStrip = useMemo(() => {
    const pool = [...featured, ...listings].filter(
      (l, i, arr) => arr.findIndex((x) => x.id === l.id) === i,
    );
    const boosted = pool.filter((l) => l.isBoosted);
    return (boosted.length ? boosted : pool).slice(0, 8);
  }, [featured, listings]);

  const listPadBottom = useTabContentPaddingBottom(88);

  // Essential top sections MUST stay above the product feed (website parity).
  // CORE-003: compact country chip → Settings country sheet (preserve filtering rules).
  // Admin View lives in the drawer / Account admin menu (RBAC unchanged).
  const header = (
    <View style={styles.homeBody}>
      <View style={styles.searchWrap}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onSubmit={runSearch}
          placeholder="Search products..."
        />
      </View>

      <View style={styles.toolbarRow}>
        <Pressable
          style={styles.countryChip}
          onPress={() => router.push("/settings")}
          accessibilityRole="button"
          accessibilityLabel={`Change country, currently ${country}`}
          testID="home-country-chip"
        >
          <Text style={styles.countryChipFlag}>{COUNTRY_FLAGS[country] ?? "🌍"}</Text>
          <Text style={styles.countryChipTitle} numberOfLines={1}>
            {country}
          </Text>
          <Feather name="chevron-down" size={14} color={colors.flexaEmerald} />
        </Pressable>

        <Pressable
          style={styles.sellChip}
          onPress={() => router.push(token ? "/sell" : "/auth/login")}
          accessibilityRole="button"
          accessibilityLabel={t("tabSell")}
          testID="home-sell-chip"
        >
          <Feather name="plus" size={14} color="#FFFFFF" />
          <Text style={styles.sellChipText} numberOfLines={1}>
            {t("tabSell")}
          </Text>
        </Pressable>
      </View>

      {!user ? (
        <Pressable testID="auto-index-9ebe98ab"
          style={styles.signInBanner}
          onPress={() => router.push("/auth/login")}
        >
          <Text style={styles.signInText}>
            Sign in for a personalized feed in your country
          </Text>
          <Feather name="chevron-right" size={16} color={colors.flexaOrange} />
        </Pressable>
      ) : null}

      {hero ? (
        <Pressable
          onPress={() =>
            router.push({ pathname: "/listing/[id]", params: { id: String(hero.id) } })
          }
          testID="home-promo-banner"
        >
          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.heroCopy}>
              {hero.isBoosted ? (
                <View style={styles.boostBadge}>
                  <Text style={styles.boostBadgeText}>BOOSTED</Text>
                </View>
              ) : null}
              <Text style={styles.heroEyebrow}>{country} · {t("sponsored")}</Text>
              <Text style={styles.heroTitle} numberOfLines={2}>
                {hero.title}
              </Text>
              <Text style={styles.heroPrice}>{formatPrice(hero)}</Text>
              <View style={styles.shopNow}>
                <Text style={styles.shopNowText}>Shop Now</Text>
                <Feather name="chevron-right" size={14} color="#FFFFFF" />
              </View>
            </View>
            {resolveMediaUrl(hero.images?.[0]) ? (
              <Image
                source={{ uri: resolveMediaUrl(hero.images?.[0]) }}
                style={styles.heroImage}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.heroImage, { backgroundColor: "rgba(255,255,255,0.12)" }]} />
            )}
          </LinearGradient>
        </Pressable>
      ) : null}

      {heroStrip.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.heroStripContent}
          style={styles.heroStrip}
        >
          {heroStrip.map((item) => {
            const img = resolveMediaUrl(item.images?.[0]);
            return (
              <Pressable
                key={item.id}
                style={styles.stripCard}
                onPress={() =>
                  router.push({ pathname: "/listing/[id]", params: { id: String(item.id) } })
                }
              >
                {img ? (
                  <Image source={{ uri: img }} style={styles.stripThumb} contentFit="cover" />
                ) : (
                  <View style={[styles.stripThumb, styles.stripThumbPh]} />
                )}
                <View style={styles.stripMeta}>
                  <Text style={styles.stripTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.stripPrice}>{formatPrice(item)}</Text>
                </View>
                {item.isBoosted ? (
                  <View style={styles.stripBoost}>
                    <Text style={styles.stripBoostText}>↑</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {categories.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t("market_shopByCategory")}</Text>
            <Pressable testID="auto-index-1eeb6e8c" onPress={() => router.push("/search")} style={styles.seeAll}>
              <Text style={styles.seeAllText}>See all</Text>
              <Feather name="chevron-right" size={14} color={colors.flexaGreen} />
            </Pressable>
          </View>
          <View style={styles.catGrid}>
            {categories.slice(0, 8).map((cat) => (
              <Pressable testID="auto-index-362451a9"
                key={String(cat.id)}
                style={styles.catTile}
                onPress={() => {
                  setActiveCategory(cat.slug);
                  router.push({ pathname: "/search", params: { category: cat.slug } } as any);
                }}
              >
                <Text style={styles.catTileIcon}>{cat.icon || "📦"}</Text>
                <Text style={styles.catTileName} numberOfLines={2}>
                  {cat.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Pressable
        style={styles.videosCard}
        onPress={() => router.push("/videos")}
        testID="home-promo-videos"
      >
        <Feather name="film" size={18} color={colors.flexaGreen} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.videosTitle}>Promotional Videos</Text>
          <Text style={styles.videosSub}>Watch boosted seller clips</Text>
        </View>
        <Feather name="chevron-right" size={16} color={colors.flexaGreen} />
      </Pressable>

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>
          {visiblePicks.length ? t("market_forYou") : t("market_todaysPicks")}
        </Text>
        <Pressable testID="auto-index-77a068ac"
          onPress={() =>
            router.push({ pathname: "/search", params: { boosted: "true" } } as any)
          }
          style={styles.seeAll}
        >
          <Text style={styles.seeAllText}>Boosted</Text>
          <Feather name="chevron-right" size={14} color={colors.flexaGreen} />
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader />
      {loading && listings.length === 0 ? (
        <View style={styles.skeletons}>
          {header}
          <View style={styles.grid}>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </View>
        </View>
      ) : (
        <FlatList
          data={homeRows}
          keyExtractor={(item) => String(item.id)}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[styles.listContent, { paddingBottom: listPadBottom }]}
          ListHeaderComponent={header}
          renderItem={({ item }) => <ListingCard item={item} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadHome("refresh")}
              tintColor={colors.flexaGreen}
            />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={colors.flexaGreen} />
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyWrap}>
                <View style={styles.emptyIcon}>
                  <Feather name="shopping-bag" size={28} color={FOREST} />
                </View>
                <Text style={styles.emptyTitle}>No listings here yet</Text>
                <Text style={styles.empty}>
                  No products for {country}. Try another country or browse all categories.
                </Text>
                <Pressable
                  style={styles.emptyCta}
                  onPress={() => router.push("/search")}
                  testID="home-empty-browse"
                >
                  <Text style={styles.emptyCtaText}>{t("seeAll")}</Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      )}

      <Pressable
        style={styles.fab}
        onPress={() => router.push("/calculator")}
        accessibilityLabel="CalcAI"
        testID="fab-calcai"
      >
        <Feather name="cpu" size={22} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  homeBody: { paddingHorizontal: 12, paddingTop: 6, gap: 8 },
  searchWrap: { width: "100%" },
  toolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  countryChip: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 40,
  },
  countryChipFlag: { fontSize: 16 },
  countryChipTitle: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: "800", color: "#064E3B" },
  sellChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: FOREST,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
  },
  sellChipText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  videosCard: {
    marginTop: 2,
    marginBottom: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  videosTitle: { fontSize: 14, fontWeight: "800", color: "#064E3B" },
  videosSub: { fontSize: 11, color: "#047857", marginTop: 1 },
  catTabs: { gap: 2, paddingVertical: 0 },
  catTab: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  catTabActive: { borderBottomColor: colors.flexaOrange },
  catTabText: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  catTabTextActive: { color: colors.flexaGreen, fontWeight: "800" },
  catEmoji: { fontSize: 13 },
  hero: {
    borderRadius: 14,
    overflow: "hidden",
    minHeight: 92,
    maxHeight: 104,
    flexDirection: "row",
  },
  heroCopy: { flex: 1, padding: 10, justifyContent: "center", gap: 2 },
  heroEyebrow: {
    fontSize: 9,
    fontWeight: "800",
    color: "rgba(255,255,255,0.7)",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  heroStrip: { marginTop: 0, marginHorizontal: -12 },
  heroStripContent: { paddingHorizontal: 12, gap: 8 },
  stripCard: {
    width: 124,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: MINT,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 7,
  },
  stripThumb: { width: 40, height: 40, borderRadius: 10, backgroundColor: "#D1FAE5" },
  stripThumbPh: { backgroundColor: "#D1FAE5" },
  stripMeta: { flex: 1, minWidth: 0 },
  stripTitle: { fontSize: 10, fontWeight: "800", color: "#0F172A" },
  stripPrice: { fontSize: 11, fontWeight: "700", color: FOREST_DARK, marginTop: 2 },
  stripBoost: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  stripBoostText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  boostBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.flexaOrange,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  boostBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  heroTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", lineHeight: 18 },
  heroPrice: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontWeight: "700" },
  shopNow: {
    marginTop: 2,
    alignSelf: "flex-start",
    backgroundColor: colors.flexaOrange,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  shopNowText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12 },
  heroImage: { width: "38%", maxWidth: 140 },
  section: { gap: 10 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 0,
    marginBottom: 0,
  },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  seeAll: { flexDirection: "row", alignItems: "center", gap: 2 },
  seeAllText: { color: colors.flexaGreen, fontSize: 11, fontWeight: "700" },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  catTile: {
    width: "23%",
    flexGrow: 1,
    minWidth: "22%",
    maxWidth: "24%",
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  catTileIcon: { fontSize: 22 },
  catTileName: { fontSize: 10, fontWeight: "800", textAlign: "center", color: FOREST_DARK, lineHeight: 12 },
  signInBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF7ED",
    borderColor: "#FDBA74",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  signInText: { flex: 1, color: "#9A3412", fontSize: 13, fontWeight: "600" },
  error: { color: "#B91C1C", fontSize: 13 },
  emptyWrap: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 8,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  empty: { textAlign: "center", color: "#64748B", lineHeight: 20, fontSize: 14 },
  emptyCta: {
    marginTop: 8,
    backgroundColor: FOREST,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  emptyCtaText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  listContent: { paddingBottom: 8 },
  // Match web home-product-grid: gap 10, inset 12 (remeasured 2026-11-14)
  gridRow: { paddingHorizontal: 12, gap: 10, marginBottom: 10 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 12,
    gap: 10,
  },
  skeletons: { flex: 1 },
  fab: {
    position: "absolute",
    right: 10,
    // Keep FAB clear of the 2×2 product meta on short viewports
    bottom: 88,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
