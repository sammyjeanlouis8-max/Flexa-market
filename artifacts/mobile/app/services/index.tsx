import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,Alert,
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
import { DigitalServicesHomeContent } from "@/components/services/DigitalServicesHomeContent";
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
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import {
  fetchServicesBusinesses,fetchServicesFavorites,addServicesFavorite,removeServicesFavorite,
  fetchServicesLaunch,
  type ServicesBusiness,
} from "@/lib/servicesApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";

const PAGE_SIZE = 20;

const C = {
  green: "#00583B",
  ink: "#101020",
  muted: "#626877",
  border: "#DFE4E8",
  white: "#FFFFFF",
  soft: "#F3F5F6",
};

type Mode = "local" | "digital";

type FeedItem =
  | { kind: "digital"; data: DigitalListing }
  | { kind: "local"; data: ServicesBusiness };

export default function ServicesHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const [favorites,setFavorites]=useState<number[]>([]);
  useFocusEffect(useCallback(()=>{
    let mounted=true;
    setFavorites([]);
    if(token)void fetchServicesFavorites({token}).then(rows=>{if(mounted)setFavorites(rows.map(row=>row.id))}).catch(()=>{});
    return ()=>{mounted=false};
  },[token]));
  async function toggleLocal(id:number){
    const saved=favorites.includes(id);
    try{
      await (saved?removeServicesFavorite:addServicesFavorite)(id,{token});
      setFavorites(prev=>[...prev.filter(v=>v!==id),...saved?[]:[id]]);
    }catch(e){Alert.alert(t("common_error"),String(e))}
  }
  const { country: shoppingCountry } = useMarketplace();
  const router = useRouter();
  const { width: winW } = useWindowDimensions();
  const columns = winW >= 900 ? 3 : winW >= 640 ? 2 : 1;
  const pad = 16;
  const gap = 12;
  const cardWidth =
    columns === 1 ? winW - pad * 2 : Math.floor((winW - pad * 2 - gap * (columns - 1)) / columns);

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

  const sectionTitle = useMemo(
    () =>
      mode === "digital"
        ? t("services_digitalFeedTitle") || "Services numériques"
        : t("services_localFeedTitle") || "Services locaux",
    [mode, t],
  );

  const digitalBrowseHome = mode === "digital" && !selectedCategory && !searchQuery;
  const digitalListings = useMemo(
    () => items.filter((i): i is { kind: "digital"; data: DigitalListing } => i.kind === "digital").map((i) => i.data),
    [items],
  );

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
            {t("services_digitalServices") || "Numérique"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.ctaRow} testID="services-home-ctas">
        <Pressable
          style={styles.ctaPrimary}
          onPress={() =>
            router.push(
              (mode === "digital" ? "/services/digital/sell" : "/services/onboarding") as any,
            )
          }
          testID="services-home-create"
        >
          <Feather name="plus" size={15} color="#fff" />
          <Text style={styles.ctaPrimaryText}>
            {mode === "digital"
              ? t("services_createGig") || "Create gig"
              : t("services_registerBusiness") || "Register as a pro"}
          </Text>
        </Pressable>
        <Pressable
          style={styles.ctaSecondary}
          onPress={() => router.push("/services/discover" as any)}
          testID="services-home-discover"
        >
          <Text style={styles.ctaSecondaryText}>{t("services_discover") || "Explore"}</Text>
        </Pressable>
        {mode === "digital" ? (
          <Pressable
            style={styles.ctaSecondary}
            onPress={() => router.push("/services/digital/orders" as any)}
            testID="services-home-orders"
          >
            <Feather name="file-text" size={14} color={C.ink} />
            <Text style={styles.ctaSecondaryText}>
              {t("services_myDigitalOrders") || "Orders"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={styles.ctaSecondary}
            onPress={() => router.push("/services/center" as any)}
            testID="services-home-center"
          >
            <Text style={styles.ctaSecondaryText}>{t("services_tabCenter") || "Center"}</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.searchRow}>
        <Feather name="search" size={18} color={C.muted} style={{ marginLeft: 12 }} />
        <TextInput
          style={styles.searchInput}
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={
            mode === "digital"
              ? t("services_searchDigitalService") || "Rechercher un service numérique..."
              : t("services_searchService") || "Rechercher un service"
          }
          placeholderTextColor={C.muted}
          returnKeyType="search"
          onSubmitEditing={() => setSearchQuery(searchInput.trim())}
          testID="services-feed-search"
        />
        <Pressable
          style={styles.filterBtn}
          onPress={() => {
            setSearchInput("");
            setSearchQuery("");
            setSelectedCategory(null);
          }}
          hitSlop={8}
          accessibilityLabel={t("services_clearFilters") || "Clear filters"}
          testID="services-feed-filter"
        >
          <Feather name="x-circle" size={18} color={C.ink} />
        </Pressable>
      </View>

      {mode === "digital" ? (
        <DigitalServicesHomeContent
          listings={digitalListings}
          loading={loading}
          error={error}
          selectedCategory={selectedCategory}
          onSelectCategory={onSelectCategory}
          onRetry={() => void reload()}
          filteredMode={!digitalBrowseHome}
        />
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsPad}
            style={styles.chipsList}
            testID="services-category-chips"
          >
            {[
              { slug: null as string | null, label: t("services_gigFilterAll") || "Tous" },
              ...categories.map((c) => ({
                slug: c.slug as string | null,
                label: t(c.labelKey) || c.slug,
              })),
            ].map((item) => {
              const on =
                (item.slug == null && selectedCategory == null) || item.slug === selectedCategory;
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
          <Text style={styles.sectionTitle}>{sectionTitle}</Text>
        </>
      )}
    </View>
  );

  return (
    <ServicesShell compactHeader scroll={false} hideTabs showBottomNav bottomNavActive="home">
      <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
        key={`services-feed-${mode}-${columns}`}
        data={mode === "digital" ? [] : items}
        keyExtractor={(item) => `${item.kind}-${item.data.id}`}
        numColumns={mode === "digital" ? 1 : columns}
        style={styles.feed}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: 24,
          backgroundColor: C.white,
          flexGrow: 1,
        }}
        columnWrapperStyle={
          mode !== "digital" && columns > 1 ? { gap, marginBottom: 0 } : undefined
        }
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
            tintColor={C.green}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (mode === "digital" && digitalBrowseHome) return;
          void onEndReached();
        }}
        ListEmptyComponent={
          mode === "digital" ? null : loading ? (
            <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />
          ) : error ? (
            <View style={styles.empty}>
              <Text style={styles.err}>{error}</Text>
              <Pressable style={styles.retry} onPress={() => void reload()} testID="services-feed-retry">
                <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty} testID="services-feed-empty">
              <Feather name="briefcase" size={28} color={C.muted} />
              <Text style={styles.emptyTitle}>
                {t("services_noLocalBusinesses") || "No local pros near you yet."}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          mode === "digital"
            ? null
            : loadingMore
              ? <ActivityIndicator color={C.green} style={{ marginVertical: 16 }} />
              : null
        }
        renderItem={({ item }) => {
          if (item.kind === "digital") return null;
          const b = item.data;
          const loc = [b.city, b.country].filter(Boolean).join(", ");
          return (
            <ServicesFeedCard
              id={b.id}
              title={b.services?.[0]?.name || b.name}
              imageUrl={b.services?.[0]?.imageUrl || b.coverUrl || b.logoUrl}
              formattedPrice={b.services?.[0]?.priceLabel || null}
              localFavorite={favorites.includes(b.id)}
              onFavorite={token&&user?.id!==b.ownerId?()=>void toggleLocal(b.id):undefined}
              providerName={b.name}
              providerAvatarUrl={b.logoUrl}
              location={loc || null}
              rating={b.avgRating}
              reviewCount={b.ratingCount}
              verified={!!b.identityVerifiedBadge}
              width={columns > 1 ? cardWidth : undefined}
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
  feed: { flex: 1, backgroundColor: C.white },
  headerBlock: {
    backgroundColor: C.white,
    paddingBottom: 8,
    paddingTop: 12,
  },
  modeRow: {
    flexDirection: "row",
    backgroundColor: C.soft,
    borderRadius: 999,
    padding: 4,
    marginBottom: 12,
  },
  modeChip: {
    flex: 1,
    alignItems: "center",
    borderRadius: 999,
    paddingVertical: 12,
  },
  modeChipOn: { backgroundColor: C.green },
  modeTitle: { fontSize: 14, fontWeight: "800", color: C.ink },
  modeTitleOn: { color: C.white },
  ctaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  ctaPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.green,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ctaPrimaryText: { color: C.white, fontWeight: "800", fontSize: 12 },
  ctaSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ctaSecondaryText: { color: C.ink, fontWeight: "800", fontSize: 12 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 12,
    minHeight: 48,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    fontSize: 15,
    color: C.ink,
  },
  filterBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  chipsList: { marginBottom: 14, maxHeight: 44 },
  chipsPad: { gap: 8, paddingRight: 8 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipOn: { backgroundColor: C.green, borderColor: C.green },
  chipText: { fontSize: 13, fontWeight: "700", color: C.ink },
  chipTextOn: { color: C.white },
  sectionTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: C.ink,
    marginBottom: 12,
    marginTop: 4,
  },
  empty: { alignItems: "center", padding: 36, gap: 10 },
  emptyTitle: { color: C.muted, textAlign: "center", fontSize: 14 },
  err: { color: "#b91c1c", textAlign: "center", fontSize: 13 },
  retry: {
    backgroundColor: C.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: C.white, fontWeight: "800" },
});
