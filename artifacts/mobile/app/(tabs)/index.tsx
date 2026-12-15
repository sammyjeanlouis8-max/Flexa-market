/**
 * Native Home — green chrome via AppHeader/drawer, boosted hero,
 * compact classic Shop by Category, Today's Picks 2-col grid, FAB CalcAI.
 * No secondary product strip / quick-entry row (Orders & Favorites live in Account).
 */
import { Feather } from "@expo/vector-icons";
import { ResizeMode, Video } from "expo-av";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { HomeProductCard } from "@/components/HomeProductCard";
import { SearchBar } from "@/components/SearchBar";
import { SkeletonCard } from "@/components/SkeletonCard";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchCategories,
  fetchHomeStats,
  fetchListings,
  fetchPersonalizedFeed,
  postRecommendationFeedback,
  recordBoostAnalyticsEvent,
  recordHomeSearch,
  recordListingBoostImpression,
  type Listing,
} from "@/lib/api";
import { FEED_TABS, WHY_REASON_LABELS, type FeedMode } from "@/lib/feedModes";
import { getOrCreateBoostGuestId } from "@/lib/boostGuestId";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";
import { getGridMetrics } from "@/lib/getGridMetrics";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { planBoosts } from "@/lib/planBoosts";
import {
  fetchVideosFeed,
  resolvePromoVideoPoster,
  trackBuyClick,
  trackVideoImpression,
  type PromoVideo,
} from "@/lib/videosApi";

type Category = {
  id: number | string;
  name: string;
  slug: string;
  icon?: string;
};

const FOREST = "#146C43";
const MINT = "#ECFDF5";
const FEED_ACCENT = "#00583B";

/** Homepage promo cell: fire impression only after ≥50% visible for ≥1s. */
function HomePromoVideoCell({
  video,
  badgeLabel, selected, loop, onSelect, onNext, onProduct, playbackFailed, onPlaybackError,
  alreadyImpressed,
  impressionsEnabled = true,
  visibleMsRef,
  onImpressed,
  onOpen,
}: {
  video: PromoVideo;
  badgeLabel: string;
  selected: boolean;
  playbackFailed: boolean;
  onPlaybackError: () => void;
  loop: boolean;
  onSelect: () => void;
  onNext: () => void;
  onProduct: () => void;
  alreadyImpressed: boolean;
  impressionsEnabled?: boolean;
  visibleMsRef: React.MutableRefObject<Map<number, number>>;
  onImpressed: (videoId: number) => void;
  onOpen: () => void;
}) {
  const cellRef = useRef<View>(null);
  const firedRef = useRef(alreadyImpressed);
  const videoRef = useRef<Video>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const posterUri = resolvePromoVideoPoster(video);
  // Always keep the Video Promo tile — still poster when present, else first frame.
  const { t, lang } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const failed = !video.videoUrl || playbackFailed;
  const [duration, setDuration] = useState(0);
  const active = selected && visible && !failed && impressionsEnabled;
  const useVideoFrame = !failed && (active || !posterUri || posterFailed);
  const product = video.isVideoOnly === false && Number.isFinite(Number(video.price)) && Number(video.price) > 0;
  const labels = ({
    ht: ["Jwe", "Poz", "Mete son", "Koupe son"],
    fr: ["Lire", "Pause", "Activer le son", "Couper le son"],
    es: ["Reproducir", "Pausa", "Activar sonido", "Silenciar"],
  } as Record<string, string[]>)[lang] ?? ["Play", "Pause", "Unmute", "Mute"];

  useEffect(() => {
    if (!active) {
      setMuted(true);
      setPaused(false);
    }
  }, [active]);

  useEffect(() => {
    if (!impressionsEnabled || (!selected && firedRef.current)) {
      setVisible(false);
      return;
    }
    let live = true;
    const times = visibleMsRef.current;
    function measure() {
      cellRef.current?.measureInWindow((_x, y, width, height) => {
        if (!live) return;
        const bottom = Dimensions.get("window").height;
        const shown = Math.max(0, Math.min(bottom, y + height) - Math.max(0, y));
        const ratio = width > 0 && height > 0 && Number.isFinite(y) ? shown / height : 0;
        setVisible(ratio >= 0.6);
        if (firedRef.current) return;
        if (ratio < 0.5 || AppState.currentState !== "active") {
          times.delete(video.id);
          return;
        }
        const now = Date.now();
        const since = times.get(video.id) ?? now;
        times.set(video.id, since);
        if (now - since >= 1000) {
          firedRef.current = true;
          times.delete(video.id);
          onImpressed(video.id);
          if (!selected) clearInterval(interval);
        }
      });
    }
    const interval = setInterval(measure, 250);
    measure();
    return () => {
      live = false;
      clearInterval(interval);
      times.delete(video.id);
      setVisible(false);
    };
  }, [video.id, selected, onImpressed, visibleMsRef, impressionsEnabled]);

  return (
    <View style={promoStyles.cell}>
      <View ref={cellRef} collapsable={false}>
        <Pressable accessibilityRole="button" accessibilityLabel={video.title || badgeLabel}
          onPress={onOpen} testID={`home-promo-video-${video.id}`}>
          {useVideoFrame && video.videoUrl ? (
            <Video ref={videoRef} source={{ uri: video.videoUrl }} style={promoStyles.poster}
              resizeMode={ResizeMode.COVER} shouldPlay={active && !paused}
              isMuted={!active || muted} isLooping={active && loop} useNativeControls={false}
              pointerEvents="none"
              onLoad={(status) => {
                if (status.isLoaded) setDuration(Math.ceil((status.durationMillis || 0) / 1000));
                if (!active) void videoRef.current?.setPositionAsync(0).catch(() => {});
              }}
              onPlaybackStatusUpdate={(status) => {
                if (active && !loop && status.isLoaded && status.didJustFinish) {
                  setMuted(true);
                  void videoRef.current?.setPositionAsync(0).catch(() => {});
                  onNext();
                }
              }}
              onError={onPlaybackError}
            />
          ) : posterUri && !posterFailed ? (
            <Image source={{ uri: posterUri }} style={promoStyles.poster} contentFit="cover"
              cachePolicy="memory-disk" onError={() => setPosterFailed(true)} />
          ) : <View style={promoStyles.poster} />}
          <Text style={promoStyles.badge}>{t("sponsored") || badgeLabel}</Text>
          <View style={promoStyles.seller}>
            {!!video.sellerAvatar && <Image source={{ uri: video.sellerAvatar }} style={promoStyles.avatar} />}
            <Text numberOfLines={1} style={promoStyles.name}>{video.sellerName || video.title}</Text>
          </View>
        </Pressable>
        <View pointerEvents="box-none" style={promoStyles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel={labels[active && !paused ? 1 : 0]}
            style={promoStyles.control} onPress={() => {
              if (failed || (selected && !visible)) return onOpen();
              if (!selected) onSelect();
              else setPaused(value => !value);
            }}>
            <Feather name={active && !paused ? "pause" : "play"} size={15} color="white" />
            {duration > 0 && <Text style={promoStyles.name}>{Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}</Text>}
          </Pressable>
          {active && <Pressable accessibilityRole="button" accessibilityLabel={labels[muted ? 2 : 3]}
            style={promoStyles.control} onPress={() => setMuted(value => !value)}>
            <Feather name={muted ? "volume-x" : "volume-2"} size={16} color="white" />
          </Pressable>}
        </View>
      </View>
      {product ? (
        <Pressable accessibilityRole="button" onPress={onProduct} style={promoStyles.product}>
          <Text numberOfLines={1} style={{ fontSize: 12 }}>{video.title}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: FOREST, fontWeight: "800" }}>
            {formatPrice(video)}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 11, color: FOREST }}>{t("pvViewProduct")} ›</Text>
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" onPress={onOpen} style={promoStyles.product}>
          <Text numberOfLines={2} style={{ fontSize: 12 }}>{video.title || badgeLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

function formatPrice(listing: { price?: number | string | null; currency?: string | null }) {
  const n = Number(listing.price || 0);
  const currency = listing.currency?.toUpperCase() || "USD";
  const cur = currency === "HTG" ? "G" : currency === "DOP" ? "RD$" : currency === "USD" ? "$" : currency + " ";
  return `${cur}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export default function HomeTab() {
  const router = useRouter();
  const { token, user } = useAuth();
  const { t, lang } = useLanguage();
  const { country, isAllCountries, isReady } = useMarketplace();
  const { width: windowWidth } = useWindowDimensions();
  const gridMetrics = useMemo(() => getGridMetrics(windowWidth), [windowWidth]);

  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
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
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const loadingMoreRef = useRef(false);

  const [feedMode, setFeedMode] = useState<FeedMode>("for_you");
  const [feedProducts, setFeedProducts] = useState<Listing[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreFeed, setHasMoreFeed] = useState(true);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const feedRequestVersion = useRef(0);
  const feedActiveRequest = useRef<AbortController | null>(null);
  const feedSessionId = useRef(`s-${user?.id ?? "anon"}-${Date.now()}`);

  const [slide, setSlide] = useState(0);
  const [foreground, setForeground] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [failedPreviews, setFailedPreviews] = useState<Set<string>>(() => new Set());
  useFocusEffect(useCallback(() => {
    setForeground(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => {
      subscription.remove();
      setForeground(false);
    };
  }, []));
  const [homePromoVideos, setHomePromoVideos] = useState<PromoVideo[]>([]);
  const impressedBoostIds = useRef<Set<number>>(new Set());
  const requestId = useRef(0);
  useEffect(() => {
    requestId.current++;
    setHomePromoVideos([]);
    setFailedPreviews(new Set());
    setPreviewIndex(0);
  }, [country, isAllCountries, token]);
  const impressedPromoIds = useRef<Set<number>>(new Set());
  const promoVisibleMs = useRef<Map<number, number>>(new Map());

  const filtered = Boolean(submittedQuery.trim() || activeCategory);
  const usePersonalizedFeed = Boolean(
    token && user && isReady && !filtered && !isAllCountries,
  );

  const baseRows = useMemo(() => {
    // Prefer continuous personalized pages; fall back to discovery listings only
    // when personalization failed with an empty page (never flash a truncated .slice).
    const source = usePersonalizedFeed
      ? feedProducts.length > 0 || !feedError
        ? feedProducts
        : listings
      : listings;
    const seen = new Set<number>();
    return source.filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }, [usePersonalizedFeed, feedProducts, feedError, listings]);

  const buildListingParams = useCallback(
    (pageNumber: number) => ({
      country: isAllCountries ? undefined : country,
      allCountries: isAllCountries,
      q: submittedQuery.trim() || undefined,
      category: activeCategory || undefined,
      page: pageNumber,
      limit: 20,
    }),
    [country, isAllCountries, submittedQuery, activeCategory],
  );

  const resetFeedSession = useCallback(() => {
    feedSessionId.current = `s-${user?.id ?? "anon"}-${Date.now()}`;
    setFeedProducts([]);
    setNextCursor(null);
    setHasMoreFeed(true);
    setFeedError(null);
  }, [user?.id]);

  const loadPersonalizedPage = useCallback(
    async (cursor: string | null = null) => {
      if (!token || !usePersonalizedFeed) return;
      if (cursor && feedActiveRequest.current) return;

      feedActiveRequest.current?.abort();
      const controller = new AbortController();
      feedActiveRequest.current = controller;
      const version = ++feedRequestVersion.current;
      const append = cursor !== null;

      if (append) setLoadingMore(true);
      else setFeedLoading(true);
      setFeedError(null);
      setPaginationError(null);

      try {
        const result = await fetchPersonalizedFeed(
          {
            cursor: cursor ?? undefined,
            limit: 20,
            mode: feedMode,
            sessionId: feedSessionId.current,
          },
          token,
          controller.signal,
        );

        if (controller.signal.aborted || version !== feedRequestVersion.current) return;

        if (result.degraded && result.listings.length === 0) {
          throw new Error("PERSONALIZATION_DEGRADED");
        }

        const scoped = isAllCountries
          ? result.listings
          : result.listings.filter((row) => !row.country || row.country === country);

        setFeedProducts((previous) => {
          const combined = append ? [...previous, ...scoped] : scoped;
          return Array.from(new Map(combined.map((product) => [product.id, product])).values());
        });

        const next = result.pagination.nextCursor ?? null;
        setNextCursor(next);
        setHasMoreFeed(
          result.pagination.hasMore
            && Boolean(next)
            && next !== cursor
            && scoped.length > 0,
        );
      } catch (err) {
        if (!controller.signal.aborted && version === feedRequestVersion.current) {
          setFeedError("Impossible de charger les recommandations.");
          if (!append) {
            // Fall back to the ordinary discovery listings already loaded.
            setFeedProducts([]);
            setHasMoreFeed(false);
            setNextCursor(null);
          }
        }
      } finally {
        if (version === feedRequestVersion.current) {
          feedActiveRequest.current = null;
          setFeedLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [token, usePersonalizedFeed, feedMode, country, isAllCountries],
  );

  useEffect(() => {
    if (!usePersonalizedFeed) {
      feedActiveRequest.current?.abort();
      setFeedProducts([]);
      setNextCursor(null);
      setHasMoreFeed(false);
      setFeedError(null);
      return;
    }
    feedSessionId.current = `s-${user?.id ?? "anon"}-${Date.now()}`;
    setFeedProducts([]);
    setNextCursor(null);
    setHasMoreFeed(true);
    setFeedError(null);
    void loadPersonalizedPage(null);
    return () => {
      feedActiveRequest.current?.abort();
    };
    // Reload when account, marketplace country, or feed mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadPersonalizedPage closes over feedMode/token
  }, [usePersonalizedFeed, feedMode, country, user?.id]);

  const { slides, rows } = useMemo(
    () =>
      planBoosts(
        filtered ? [] : featured,
        baseRows,
        isAllCountries ? null : country,
        (p) => Boolean(resolveMediaUrl(p.images?.[0])),
      ),
    [filtered, featured, baseRows, country, isAllCountries],
  );

  const homeRows = filtered ? baseRows : rows;

  const explainWhy = useCallback(
    (item: Listing) => {
      const codes = item.recommendationReasons ?? [];
      const locale = (lang === "fr" || lang === "es" || lang === "ht" ? lang : "en") as
        | "fr"
        | "en"
        | "es"
        | "ht";
      const lines = codes
        .map((code) => WHY_REASON_LABELS[code]?.[locale])
        .filter(Boolean) as string[];
      Alert.alert(
        t("market_whyThisProduct"),
        lines.length
          ? lines.join("\n")
          : locale === "fr"
            ? "Recommandation basée sur les produits disponibles dans votre marché."
            : "Recommendation based on eligible products in your market.",
      );
    },
    [lang, t],
  );

  const openProductMenu = useCallback(
    (item: Listing) => {
      if (!token) {
        router.push("/auth/login");
        return;
      }
      Alert.alert(item.title, undefined, [
        {
          text: t("market_addToFavorites"),
          onPress: () =>
            router.push({ pathname: "/listing/[id]", params: { id: String(item.id) } }),
        },
        {
          text: t("market_shareProduct"),
          onPress: () => {
            void Share.share({
              message: `${item.title} — https://flexamarket.com/listing/${item.id}`,
            }).catch(() => {});
          },
        },
        {
          text: t("market_notInterested"),
          onPress: () => {
            setFeedProducts((prev) => prev.filter((row) => row.id !== item.id));
            setListings((prev) => prev.filter((row) => row.id !== item.id));
            void postRecommendationFeedback(token, {
              listingId: item.id,
              action: "not_interested",
            }).catch(() => {});
          },
        },
        {
          text: t("market_hideSeller"),
          style: "destructive",
          onPress: () => {
            const sellerId = item.sellerId;
            setFeedProducts((prev) =>
              prev.filter((row) => (sellerId ? row.sellerId !== sellerId : row.id !== item.id)),
            );
            setListings((prev) =>
              prev.filter((row) => (sellerId ? row.sellerId !== sellerId : row.id !== item.id)),
            );
            void postRecommendationFeedback(token, {
              listingId: item.id,
              action: "hide_seller",
            }).catch(() => {});
          },
        },
        {
          text: t("market_reportProduct"),
          onPress: () =>
            router.push({ pathname: "/listing/[id]", params: { id: String(item.id) } }),
        },
        {
          text: t("market_whyThisProduct"),
          onPress: () => explainWhy(item),
        },
        { text: t("cancel") || "Cancel", style: "cancel" },
      ]);
    },
    [token, t, router, explainWhy],
  );

  const loadHomePromos = useCallback(
    async (signal?: AbortSignal) => {
      if (!isReady) return;
      const request = ++requestId.current;
      // Keep prior Video Promo tiles while reloading — clearing first fills the
      // strip with product fillers and looks like the video disappeared.
      impressedPromoIds.current.clear();
      try {
        const viewerKey = token ? undefined : await getOrCreateBoostGuestId();
        const response = await fetchVideosFeed(
          {
            page: 1,
            limit: 3,
            sort: "all",
            placement: "home",
            country: isAllCountries ? undefined : country || undefined,
            viewerKey,
          },
          { token, signal },
        );
        if (signal?.aborted || request !== requestId.current) return;
        const seen = new Set<number>();
        setHomePromoVideos(
          response.videos
            .filter((video) => {
              if (!video.videoUrl) return false;
              if (seen.has(video.id)) return false;
              seen.add(video.id);
              return true;
            })
            .slice(0, 3),
        );
      } catch {
        // Keep last successful videos on transient feed errors.
      }
    },
    [country, token, isReady, isAllCountries],
  );

  // Reload when Home is shown again so a campaign renewed from My Videos
  // replaces the product fillers that were showing while it was expired.
  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      void loadHomePromos(controller.signal);
      return () => {
        controller.abort();
        promoVisibleMs.current.clear();
      };
    }, [loadHomePromos]),
  );

  const recordHomePromoImpression = useCallback(
    (videoId: number) => {
      if (impressedPromoIds.current.has(videoId)) return;
      impressedPromoIds.current.add(videoId);
      void (async () => {
        const viewerKey = token ? undefined : await getOrCreateBoostGuestId();
        await trackVideoImpression(videoId, {
          token,
          source: "homepage",
          viewerKey,
          country: isAllCountries ? undefined : country || undefined,
        });
      })();
    },
    [token, country, isAllCountries],
  );

  // Fill only empty promo slots with products. Do NOT exclude products whose
  // numeric id collides with a video id — they are separate entity spaces.
  const homePromoFillers = useMemo(() => {
    const remainingSlots = Math.max(0, 3 - homePromoVideos.length);
    if (remainingSlots === 0) return [];
    const seen = new Set<number>();
    return homeRows
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .slice(0, remainingSlots);
  }, [homePromoVideos.length, homeRows]);

  const homePromoFillerIds = useMemo(
    () => new Set(homePromoFillers.map((item) => item.id)),
    [homePromoFillers],
  );

  const count = filtered ? 0 : slides.length;

  const hero = count ? slides[slide % count] : undefined;

  const loadHome = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!isReady) return;
      const version = ++requestVersion.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(null);
      setPaginationError(null);
      try {
        const hasActiveFilters = Boolean(submittedQuery.trim() || activeCategory);
        const [stats, page1, cats] = await Promise.all([
          fetchHomeStats(isAllCountries ? null : country, {
            token,
            allCountries: isAllCountries,
          }),
          fetchListings(buildListingParams(1), { token }),
          fetchCategories({ token }).catch(() => []),
        ]);
        if (version !== requestVersion.current) return;
        setFeatured(stats.featuredListings ?? []);
        const pageListings = page1.listings ?? [];
        const rows =
          pageListings.length > 0
            ? pageListings
            : hasActiveFilters
              ? []
              : (stats.recentListings ?? []);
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
        if (version !== requestVersion.current) return;
        setError(e instanceof Error ? e.message : "Could not load marketplace");
      } finally {
        if (version === requestVersion.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeCategory, buildListingParams, country, isAllCountries, isReady, submittedQuery, token],
  );

  useEffect(() => {
    void loadHome("initial");
  }, [loadHome]);

  const runSearch = useCallback(async () => {
    const nextQuery = query.trim();
    setSubmittedQuery(nextQuery);
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    setPaginationError(null);
    try {
      const page1 = await fetchListings(
        {
          country: isAllCountries ? undefined : country,
          allCountries: isAllCountries,
          q: nextQuery || undefined,
          page: 1,
          limit: 20,
          category: activeCategory || undefined,
        },
        { token },
      );
      if (version !== requestVersion.current) return;
      if (token && nextQuery.length >= 2) {
        void recordHomeSearch(token, nextQuery, activeCategory).catch(() => {});
      }
      setListings(page1.listings ?? []);
      setPage(page1.page ?? 1);
      setTotalPages(page1.totalPages ?? 1);
    } catch (e) {
      if (version !== requestVersion.current) return;
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [activeCategory, country, isAllCountries, query, token]);

  const loadMore = useCallback(async () => {
    if (usePersonalizedFeed) {
      if (
        !hasMoreFeed
        || !nextCursor
        || feedLoading
        || loadingMore
        || feedError
      ) {
        return;
      }
      void loadPersonalizedPage(nextCursor);
      return;
    }

    if (
      loading
      || loadingMore
      || loadingMoreRef.current
      || page >= totalPages
    ) {
      return;
    }
    const version = requestVersion.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setPaginationError(null);
    try {
      const next = page + 1;
      const data = await fetchListings(buildListingParams(next), { token });
      if (version !== requestVersion.current) return;
      setListings((previous) => {
        const combined = [...previous, ...(data.listings ?? [])];
        return Array.from(new Map(combined.map((item) => [item.id, item])).values());
      });
      setPage(data.page ?? next);
      setTotalPages(data.totalPages ?? totalPages);
    } catch {
      if (version === requestVersion.current) {
        setPaginationError("Impossible de charger les autres produits.");
      }
    } finally {
      loadingMoreRef.current = false;
      if (version === requestVersion.current) setLoadingMore(false);
    }
  }, [
    usePersonalizedFeed,
    hasMoreFeed,
    nextCursor,
    feedLoading,
    loadingMore,
    feedError,
    loadPersonalizedPage,
    loading,
    page,
    totalPages,
    token,
    buildListingParams,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (count < 2) return;

      const timer = setInterval(() => {
        if (AppState.currentState === "active") {
          setSlide((i) => (i + 1) % count);
        }
      }, 7000);

      return () => clearInterval(timer);
    }, [count, country]),
  );

  useEffect(() => {
    setSlide(0);
    impressedBoostIds.current.clear();
  }, [country, isAllCountries, filtered]);

  useEffect(() => {
    if (!hero || hero.isBoosted !== true) return;
    if (impressedBoostIds.current.has(hero.id)) return;
    impressedBoostIds.current.add(hero.id);
    void recordListingBoostImpression(hero.id, { token });
    void recordBoostAnalyticsEvent(hero.id, "impression", {
      token,
      source: "home_hero",
      country: isAllCountries ? null : country,
    });
  }, [hero, token, country, isAllCountries]);

  const openHero = useCallback(() => {
    if (!hero) return;
    if (hero.isBoosted === true) {
      void recordBoostAnalyticsEvent(hero.id, "click", {
        token,
        source: "home_hero",
        country: isAllCountries ? null : country,
      });
    }
    router.push({
      pathname: "/listing/[id]",
      params: { id: String(hero.id) },
    });
  }, [hero, token, country, isAllCountries, router]);

  const listPadBottom = useTabContentPaddingBottom(88);

  // Essential top sections MUST stay above the product feed (website parity).
  // CORE-003: compact country chip → Settings country sheet (preserve filtering rules).
  // Admin View lives in the drawer / Account admin menu (RBAC unchanged).
  // Promo and catalog requests finish independently. Preserve three equal
  // cells even with a slow catalog, sparse results or a failed request.
  const preparingHome = loading && !filtered && categories.length === 0 && !hero;
  // Keep failed cards available for navigation without stalling the other previews.
  const playable = homePromoVideos.filter(item => item.videoUrl && !failedPreviews.has(item.videoUrl));
  const currentPreview = playable.length ? playable[previewIndex % playable.length] : undefined;
  const promoCount = homePromoVideos.length + homePromoFillers.length;
  const header = (
    <View style={styles.homeBody}>
      <View style={styles.toolbarRow}>
        <Pressable
          style={styles.countryChip}
          onPress={() => router.push("/settings")}
          accessibilityRole="button"
          accessibilityLabel={`Change country, currently ${isAllCountries ? "All Countries" : country}`}
          testID="home-country-chip"
        >
          <Text style={styles.countryChipFlag}>
            {isAllCountries ? "🌍" : (COUNTRY_FLAGS[country] ?? "🌍")}
          </Text>
          <Text style={styles.countryChipTitle} numberOfLines={1}>
            {isAllCountries ? "All Countries" : country}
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

      {preparingHome ? (
        <View style={[styles.hero, promoStyles.placeholder]} />
      ) : hero ? (
        <Pressable
          accessibilityRole="button"
          testID="home-promo-banner"
          onPress={openHero}
        >
          <LinearGradient
            colors={["#075C39", "#146C43", "#D1FAE5"]}
            locations={[0, 0.54, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.heroCopy}>
              <View style={styles.boostBadge}>
                <Text style={styles.boostBadgeText}>
                  ⚡ {t("sponsored")}
                </Text>
              </View>

              <Text style={styles.heroTitle} numberOfLines={2}>
                {hero.title}
              </Text>

              <Text style={styles.heroPrice}>{formatPrice(hero)}</Text>

              <View style={styles.shopNow}>
                <Text style={styles.shopNowText}>{t("shopNow")}</Text>
                <Feather name="chevron-right" size={14} color="#FFFFFF" />
              </View>
            </View>

            {resolveMediaUrl(hero.images?.[0]) ? (
              <Image
                source={{
                  uri: resolveMediaUrl(hero.images?.[0]),
                }}
                style={styles.heroImage}
                contentFit="contain"
                transition={250}
                recyclingKey={String(hero.id)}
              />
            ) : (
              <View style={[styles.heroImage, { backgroundColor: "rgba(255,255,255,0.12)" }]} />
            )}
          </LinearGradient>

          {count > 1 ? (
            <View style={styles.heroDots}>
              {slides.map((product, index) => (
                <View
                  key={product.id}
                  style={[
                    styles.heroDot,
                    {
                      backgroundColor:
                        index === slide % count ? "#146C43" : "#D1D5DB",
                    },
                  ]}
                />
              ))}
            </View>
          ) : null}
        </Pressable>
      ) : null}

      {preparingHome ? (
        <View style={styles.section}>
          <View style={[promoStyles.placeholder, { width: "46%", height: 18 }]} />
          <View style={styles.catGrid}>
            {Array.from({ length: 8 }, (_, i) => (
              <View key={i} style={styles.catTile}>
                <View style={[styles.catTileIconWrap, promoStyles.placeholder]} />
                <View style={[promoStyles.placeholder, { width: "70%", height: 11 }]} />
              </View>
            ))}
          </View>
        </View>
      ) : categories.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t("market_shopByCategory")}</Text>
            <Pressable testID="auto-index-1eeb6e8c" onPress={() => router.push("/search")} style={styles.seeAll}>
              <Text style={styles.seeAllText}>See all</Text>
              <Feather name="chevron-right" size={14} color={colors.flexaGreen} />
            </Pressable>
          </View>
          <View style={styles.catGrid} testID="home-category-grid">
            {categories.slice(0, 8).map((cat) => (
              <Pressable
                testID={`home-cat-${cat.slug}`}
                key={String(cat.id)}
                style={styles.catTile}
                onPress={() => {
                  router.push({ pathname: "/search", params: { category: cat.slug } } as any);
                }}
              >
                <View style={styles.catTileIconWrap}>
                  <Text style={styles.catTileIcon}>{cat.icon || "📦"}</Text>
                </View>
                <Text style={styles.catTileName} numberOfLines={2}>
                  {cat.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {preparingHome || promoCount > 0 ? (
        <View style={promoStyles.row} testID="home-promo-videos">
          {!preparingHome && homePromoVideos.map((video) => (
            <HomePromoVideoCell
              key={`promo-${video.id}-${video.videoUrl}`}
              video={video}
              loop={playable.length === 1}
              playbackFailed={!!video.videoUrl && failedPreviews.has(video.videoUrl)}
              onPlaybackError={() => {
                const url = video.videoUrl;
                if (url) setFailedPreviews(previous => new Set(previous).add(url));
              }}
              selected={video === currentPreview}
              onSelect={() => setPreviewIndex(playable.indexOf(video))}
              onNext={() => setPreviewIndex(value => value + 1)}
              onProduct={() => {
                const id = video.listingId || video.id;
                void trackBuyClick(id, { token });
                router.push({ pathname: "/listing/[id]", params: { id: String(id) } });
              }}
              badgeLabel={t("videoPromo") || "Video Promo"}
              alreadyImpressed={impressedPromoIds.current.has(video.id)}
              impressionsEnabled={foreground && isReady && (!!token || !!country || isAllCountries)}
              visibleMsRef={promoVisibleMs}
              onImpressed={recordHomePromoImpression}
              onOpen={() =>
                router.push({
                  pathname: "/videos",
                  params: { selected: String(video.id) },
                })
              }
            />
          ))}
          {!preparingHome && homePromoFillers.map((item) => (
            <View key={`promo-fill-${item.id}`} style={promoStyles.cell}>
              <HomeProductCard
                imageUrl={resolveMediaUrl(item.images?.[0]) || ""}
                formattedPrice={formatPrice(item)}
                title={item.title}
                imageOnly={false}
                sponsored={item.isBoosted === true}
                onOpen={() =>
                  router.push({
                    pathname: "/listing/[id]",
                    params: { id: String(item.id) },
                  })
                }
                testID={`promo-fill-${item.id}`}
              />
            </View>
          ))}
          {Array.from({ length: preparingHome ? 3 : Math.max(0, 3 - promoCount) }, (_, i) => (
            <View key={`promo-space-${i}`} style={promoStyles.cell} pointerEvents="none">
              {preparingHome ? <View style={[promoStyles.poster, promoStyles.placeholder]} /> : null}
            </View>
          ))}
        </View>
      ) : null}

      {!filtered ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.feedTabs}
          testID="home-feed-tabs"
        >
          {FEED_TABS.map((tab) => {
            const selected = feedMode === tab.key;
            const disabled = !token && tab.key !== "for_you";
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  if (!token) {
                    router.push("/auth/login");
                    return;
                  }
                  if (disabled) return;
                  setFeedMode(tab.key);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={styles.feedTab}
                testID={`home-feed-tab-${tab.key}`}
              >
                <Text
                  style={[
                    styles.feedTabText,
                    selected && styles.feedTabTextActive,
                  ]}
                >
                  {t(tab.labelKey)}
                </Text>
                {selected ? <View style={styles.feedUnderline} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t("market_todaysPicks")}</Text>
        </View>
      )}

      {feedError && usePersonalizedFeed ? (
        <View style={{ gap: 8, paddingBottom: 4 }}>
          <Text style={styles.error}>{feedError}</Text>
          <Pressable
            onPress={() => {
              resetFeedSession();
              void loadPersonalizedPage(null);
            }}
            style={styles.emptyCta}
            testID="home-feed-retry"
          >
            <Text style={styles.emptyCtaText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={styles.homeChrome} testID="home-sticky-chrome">
        <AppHeader />
        <View style={styles.stickySearch} testID="home-sticky-search">
          <SearchBar
            value={query}
            onChangeText={setQuery}
            onSubmit={runSearch}
            placeholder="Search products..."
          />
        </View>
      </View>
      {(loading || (feedLoading && usePersonalizedFeed && feedProducts.length === 0))
        && homeRows.length === 0 ? (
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
          style={{ flex: 1, minHeight: 0 }}
          data={homeRows.filter((item) => !homePromoFillerIds.has(item.id))}
          keyExtractor={(item) => String(item.id)}
          numColumns={gridMetrics.columns}
          key={`home-grid-${gridMetrics.columns}`}
          columnWrapperStyle={[
            styles.gridRow,
            {
              paddingHorizontal: gridMetrics.padding,
              gap: gridMetrics.gap,
              marginBottom: gridMetrics.gap,
              backgroundColor: "#EEEEEE",
            },
          ]}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: listPadBottom, backgroundColor: "#EEEEEE" },
          ]}
          ListHeaderComponent={header}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          renderItem={({ item }) => (
            <HomeProductCard
              imageUrl={resolveMediaUrl(item.images?.[0]) || ""}
              formattedPrice={formatPrice(item)}
              title={item.title}
              width={gridMetrics.cardWidth}
              sponsored={item.isBoosted === true}
              onMenuPress={
                token
                  ? () => openProductMenu(item)
                  : undefined
              }
              onOpen={() => {
                const id = String(item.id);
                if (!id || id === "undefined" || id === "null") return;
                router.push({ pathname: "/listing/[id]", params: { id } });
              }}
              testID={`listing-card-${item.id}`}
            />
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadHome("refresh");
                void loadHomePromos();
                if (usePersonalizedFeed) {
                  resetFeedSession();
                  void loadPersonalizedPage(null);
                }
              }}
              tintColor={colors.flexaGreen}
            />
          }
          onEndReached={() => {
            if (
              usePersonalizedFeed
              && hasMoreFeed
              && nextCursor
              && !feedLoading
              && !loadingMore
              && !feedError
            ) {
              void loadPersonalizedPage(nextCursor);
              return;
            }
            if (!usePersonalizedFeed) void loadMore();
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            loadingMore || (feedLoading && feedProducts.length > 0) ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={colors.flexaGreen} />
            ) : paginationError ? (
              <View style={{ paddingVertical: 16, alignItems: "center", gap: 8 }}>
                <Text style={styles.error}>{paginationError}</Text>
                <Pressable
                  onPress={() => void loadMore()}
                  style={styles.emptyCta}
                  testID="home-pagination-retry"
                >
                  <Text style={styles.emptyCtaText}>Réessayer</Text>
                </Pressable>
              </View>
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
                  No products for {isAllCountries ? "All Countries" : country}. Try another country or browse all categories.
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
  homeChrome: {
    flexShrink: 0,
    backgroundColor: "#FFFFFF",
    zIndex: 20,
  },
  stickySearch: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
    backgroundColor: "#FFFFFF",
    zIndex: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  homeBody: { paddingHorizontal: 12, paddingTop: 6, gap: 8 },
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
    minHeight: 132,
    borderRadius: 16,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "stretch",
  },
  heroCopy: {
    flex: 1,
    padding: 12,
    justifyContent: "center",
    gap: 5,
  },
  boostBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#F97316",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  boostBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
    lineHeight: 21,
    letterSpacing: -0.3,
  },
  heroPrice: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "900",
  },
  shopNow: {
    alignSelf: "flex-start",
    backgroundColor: "#F97316",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  shopNowText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  heroImage: {
    width: "41%",
    alignSelf: "stretch",
  },
  heroDots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 5,
    gap: 5,
  },
  heroDot: {
    height: 7,
    width: 7,
    borderRadius: 4,
  },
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
  feedTabs: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 2,
    gap: 22,
    backgroundColor: "#FFFFFF",
    paddingBottom: 2,
  },
  feedTab: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  feedTabText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#667085",
  },
  feedTabTextActive: {
    color: FEED_ACCENT,
    fontWeight: "800",
  },
  feedUnderline: {
    position: "absolute",
    bottom: 0,
    height: 3,
    width: "100%",
    borderRadius: 3,
    backgroundColor: FEED_ACCENT,
  },
  // Classic compact 4-col: small icon chip + label (no bulky mint tiles).
  catGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
    columnGap: 0,
  },
  catTile: {
    width: "24%",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  catTileIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  catTileIcon: { fontSize: 18 },
  catTileName: {
    fontSize: 9,
    fontWeight: "600",
    textAlign: "center",
    color: "#334155",
    lineHeight: 11,
  },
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
  gridRow: { flexDirection: "row" },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 10,
    gap: 6,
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

const promoStyles = StyleSheet.create({
  placeholder: { backgroundColor: "#E8EEF4", borderRadius: 10 },
  row: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "stretch",
    gap: 3,
    width: "100%",
  },
  cell: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    position: "relative",
  },
  poster: {
    width: "100%",
    aspectRatio: 3 / 4,
    backgroundColor: "#111111",
  },
  posterFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  controls: { position: "absolute", top: 25, left: 3, right: 3, flexDirection: "row", justifyContent: "space-between" },
  control: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, minWidth: 32, height: 32, paddingHorizontal: 5, borderRadius: 16, backgroundColor: "#0009" },
  seller: { position: "absolute", bottom: 0, left: 0, right: 0, flexDirection: "row", padding: 5, alignItems: "center", gap: 4, backgroundColor: "#0008" },
  avatar: { width: 18, height: 18, borderRadius: 9 },
  name: { flexShrink: 1, fontSize: 10, color: "white", fontWeight: "600" },
  product: { padding: 6, gap: 2, backgroundColor: "white" },
  badge: {
    position: "absolute",
    top: 5,
    left: 5,
    color: "#FFFFFF",
    backgroundColor: "#087A50",
    fontSize: 9,
    fontWeight: "700",
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 3,
    overflow: "hidden",
  },
});
