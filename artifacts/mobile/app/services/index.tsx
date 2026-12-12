import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ServicesFeedCard } from "@/components/services/ServicesFeedCard";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_LOCAL_CATEGORIES,
} from "@/lib/servicesCategoriesCatalog";
import {
  fetchDigitalListingsPage,
  formatDigitalStartingPrice,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import {
  fetchServicesBusinesses,
  fetchServicesLaunch,
  type ServicesBusiness,
} from "@/lib/servicesApi";
import { getGridMetrics } from "@/lib/getGridMetrics";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { servicesTheme as T } from "@/lib/servicesTheme";

const PAGE_SIZE = 20;

type Mode = "local" | "digital";

type FeedItem =
  | { kind: "digital"; data: DigitalListing }
  | { kind: "local"; data: ServicesBusiness };

export default function ServicesHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: shoppingCountry } = useMarketplace();
  const router = useRouter();
  const { width: winW } = useWindowDimensions();
  const grid = useMemo(() => getGridMetrics(winW), [winW]);

  const [mode, setMode] = useState<Mode>("digital");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<FeedItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const browse = resolveStaffBrowseCountry({ user, marketCountry: shoppingCountry });
  const country = browse.country;

  const categories = mode === "digital" ? SERVICES_DIGITAL_CATEGORIES : SERVICES_LOCAL_CATEGORIES;

  // Debounce search
  useEffect(() => {
    const id = setTimeout(() => setSearchQuery(searchInput.trim()), 350);
    return () => clearTimeout(id);
  }, [searchInput]);

  const loadPage = useCallback(
    async (opts: { reset: boolean; nextOffset?: number }) => {
      const seq = ++requestSeq.current;
      const pageOffset = opts.reset ? 0 : Math.max(0, opts.nextOffset ?? 0);
      if (mode === "local" && !country && !browse.allCountries) {
        if (seq !== requestSeq.current) return;
        setItems([]);
        setHasMore(false);
        setOffset(0);
        setError(null);
        return;
      }
      try {
        await fetchServicesLaunch({ token }).catch(() => null);
        if (mode === "digital") {
          const page = await fetchDigitalListingsPage(
            {
              q: searchQuery || undefined,
              category: selectedCategory || undefined,
              limit: PAGE_SIZE,
              offset: pageOffset,
            },
            { token },
          );
          if (seq !== requestSeq.current) return;
          const mapped: FeedItem[] = page.listings.map((data) => ({ kind: "digital" as const, data }));
          setItems((prev) => {
            if (opts.reset) return mapped;
            const seen = new Set(prev.map((p) => `d-${p.data.id}`));
            return [...prev, ...mapped.filter((m) => !seen.has(`d-${m.data.id}`))];
          });
          setHasMore(page.hasMore);
          setOffset(pageOffset + page.listings.length);
          setError(null);
        } else {
          const local = await fetchServicesBusinesses(
            {
              country,
              allCountries: browse.allCountries,
              domain: "local",
              sortBy: "newest",
              limit: PAGE_SIZE,
              offset: pageOffset,
              ...(searchQuery ? { q: searchQuery } : {}),
              ...(selectedCategory ? { categorySlug: selectedCategory } : {}),
            },
            { token },
          );
          if (seq !== requestSeq.current) return;
          const mapped: FeedItem[] = local.map((data) => ({ kind: "local" as const, data }));
          setItems((prev) => {
            if (opts.reset) return mapped;
            const seen = new Set(prev.map((p) => `l-${p.data.id}`));
            return [...prev, ...mapped.filter((m) => !seen.has(`l-${m.data.id}`))];
          });
          setHasMore(local.length >= PAGE_SIZE);
          setOffset(pageOffset + local.length);
          setError(null);
        }
      } catch (e: any) {
        if (seq !== requestSeq.current) return;
        setError(e?.message || t("services_loadError") || "Could not load services");
        if (opts.reset) setItems([]);
        setHasMore(false);
      }
    },
    [mode, country, browse.allCountries, token, searchQuery, selectedCategory, t],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    setOffset(0);
    await loadPage({ reset: true, nextOffset: 0 }).finally(() => setLoading(false));
  }, [loadPage]);

  useEffect(() => {
    void reload();
  }, [mode, searchQuery, selectedCategory, country, browse.allCountries]); // eslint-disable-line react-hooks/exhaustive-deps

  const skipFocusRefresh = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (skipFocusRefresh.current) {
        skipFocusRefresh.current = false;
        return;
      }
      // Refresh when returning from publish / detail so new gigs appear.
      void reload();
    }, [reload]),
  );

  function onSelectCategory(slug: string | null) {
    setSelectedCategory(slug);
    setOffset(0);
  }

  async function onEndReached() {
    if (!hasMore || loading || loadingMore || refreshing) return;
    setLoadingMore(true);
    await loadPage({ reset: false, nextOffset: offset }).finally(() => setLoadingMore(false));
  }

  const header = (
    <View style={styles.headerBlock} testID="services-unified-feed">
      <View style={styles.modeRow} testID="services-mode-toggle">
        <Pressable
          style={[styles.modeChip, mode === "local" && styles.modeChipOn]}
          onPress={() => {
            setMode("local");
            setSelectedCategory(null);
            setOffset(0);
          }}
          testID="services-mode-local"
        >
          <Text style={[styles.modeTitle, mode === "local" && styles.modeTitleOn]}>
            {t("services_localServices") || "Local"}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.modeChip, mode === "digital" && styles.modeChipOn]}
          onPress={() => {
            setMode("digital");
            setSelectedCategory(null);
            setOffset(0);
          }}
          testID="services-mode-digital"
        >
          <Text style={[styles.modeTitle, mode === "digital" && styles.modeTitleOn]}>
            {t("services_digitalServices") || "Digital"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.searchRow}>
        <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
        <TextInput
          style={styles.searchInput}
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={
            mode === "digital"
              ? t("services_searchDigital") || "Search logo, video, writing…"
              : t("services_searchPlaceholder") || "Search plumbing, electrical…"
          }
          placeholderTextColor={T.muted}
          returnKeyType="search"
          onSubmitEditing={() => setSearchQuery(searchInput.trim())}
          testID="services-feed-search"
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsPad}
        style={styles.chipsList}
        testID="services-category-chips"
      >
        {[{ slug: null as string | null, label: t("services_gigFilterAll") || "Tous" }, ...categories.map((c) => ({ slug: c.slug as string | null, label: t(c.labelKey) || c.slug }))].map((item) => {
          const on = (item.slug == null && selectedCategory == null) || item.slug === selectedCategory;
          return (
            <Pressable
              key={item.slug || "all"}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => onSelectCategory(item.slug)}
              testID={item.slug ? `services-chip-${item.slug}` : "services-chip-all"}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        style={styles.sellCta}
        onPress={() => {
          if (!token) {
            router.push("/auth/login" as any);
            return;
          }
          router.push((mode === "digital" ? "/services/digital/sell" : "/services/center") as any);
        }}
        testID="services-sell-service"
      >
        <Feather name="plus" size={16} color={T.white} />
        <Text style={styles.sellText}>
          {mode === "digital"
            ? t("services_createGig") || "Create gig"
            : t("services_addService") || "Add service"}
        </Text>
      </Pressable>

      {mode === "digital" && token ? (
        <Pressable
          style={styles.myGigsLink}
          onPress={() => router.push("/services/digital/my-gigs" as any)}
          testID="services-open-my-gigs"
        >
          <Text style={styles.myGigsText}>{t("services_myDigitalGigs") || "My gigs"} →</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <ServicesShell compactHeader scroll={false}>
      <FlatList
        key={`services-feed-${mode}-${grid.columns}`}
        data={items}
        keyExtractor={(item) => `${item.kind}-${item.data.id}`}
        numColumns={grid.columns}
        style={styles.feed}
        contentContainerStyle={{
          paddingHorizontal: grid.padding,
          paddingBottom: 36,
          backgroundColor: "#EEEEEE",
          flexGrow: 1,
        }}
        columnWrapperStyle={
          grid.columns > 1
            ? { gap: grid.gap, paddingHorizontal: 0, marginBottom: grid.gap }
            : undefined
        }
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => void onEndReached()}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={T.accent} style={{ marginTop: 40 }} />
          ) : error ? (
            <View style={styles.empty}>
              <Text style={styles.err}>{error}</Text>
              <Pressable style={styles.retry} onPress={() => void reload()} testID="services-feed-retry">
                <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty} testID="services-feed-empty">
              <Feather name="briefcase" size={28} color={T.muted} />
              <Text style={styles.emptyTitle}>
                {t("services_noDigitalListings") || "No services published yet."}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={T.accent} style={{ marginVertical: 16 }} /> : null
        }
        renderItem={({ item }) => {
          if (item.kind === "digital") {
            const g = item.data;
            const from = formatDigitalStartingPrice(g);
            return (
              <ServicesFeedCard
                id={g.id}
                title={g.title}
                imageUrl={g.coverImage}
                formattedPrice={from ? `${t("services_fromPrice") || "From"} ${from}` : null}
                providerName={g.sellerName}
                location={null}
                rating={g.avgRating}
                reviewCount={g.reviewCount}
                width={grid.cardWidth}
                digitalFavoriteId={g.id}
                onOpen={() => router.push(`/services/digital/${g.id}` as any)}
                onProviderPress={() => {
                  const sid = Number(g.sellerId);
                  if (Number.isFinite(sid) && sid > 0) {
                    router.push(`/services/provider/${sid}` as any);
                  }
                }}
                testID={`services-feed-digital-${g.id}`}
              />
            );
          }
          const b = item.data;
          const loc = [b.city, b.country].filter(Boolean).join(", ");
          return (
            <ServicesFeedCard
              id={b.id}
              title={b.name}
              imageUrl={b.coverUrl || b.logoUrl}
              formattedPrice={null}
              providerName={b.name}
              location={loc || null}
              rating={b.avgRating}
              reviewCount={b.ratingCount}
              verified={!!b.identityVerifiedBadge}
              width={grid.cardWidth}
              onOpen={() => router.push(`/services/${b.id}` as any)}
              testID={`services-feed-local-${b.id}`}
            />
          );
        }}
      />
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  feed: { flex: 1, backgroundColor: "#EEEEEE" },
  headerBlock: {
    backgroundColor: T.blushSoft,
    paddingBottom: 10,
    marginHorizontal: -3,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  modeRow: { flexDirection: "row", gap: 8, marginBottom: 10, marginTop: 4 },
  modeChip: {
    flex: 1,
    alignItems: "center",
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingVertical: 10,
  },
  modeChipOn: { backgroundColor: T.green, borderColor: T.green },
  modeTitle: { fontSize: 13, fontWeight: "800", color: T.ink },
  modeTitleOn: { color: T.white },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    fontSize: 13,
    color: T.ink,
  },
  chipsList: { marginBottom: 10, maxHeight: 44 },
  chipsPad: { gap: 8, paddingRight: 8 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipOn: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 12, fontWeight: "700", color: T.muted },
  chipTextOn: { color: T.white },
  sellCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 12,
    marginBottom: 6,
  },
  sellText: { color: T.white, fontWeight: "900", fontSize: 14 },
  myGigsLink: { alignItems: "center", paddingVertical: 6 },
  myGigsText: { color: T.green, fontWeight: "800", fontSize: 13 },
  empty: { alignItems: "center", padding: 36, gap: 10 },
  emptyTitle: { color: T.muted, textAlign: "center", fontSize: 14 },
  err: { color: "#b91c1c", textAlign: "center", fontSize: 13 },
  retry: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: T.white, fontWeight: "800" },
});
