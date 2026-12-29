/**
 * Native Home — green chrome via AppHeader/drawer, boosted hero,
 * compact classic Shop by Category, Today's Picks 2-col grid, FAB CalcAI.
 * No secondary product strip / quick-entry row (Orders & Favorites live in Account).
 */
import { Feather } from "@expo/vector-icons";
import { Audio, ResizeMode, Video } from "expo-av";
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
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { addFavorite } from "@/lib/favoritesApi";
import { blockUser } from "@/lib/engagementApi";
import { reportListing } from "@/lib/videosApi";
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
import { hasMinRole } from "@/lib/adminAccess";
import { FEED_TABS, WHY_REASON_LABELS, type FeedMode } from "@/lib/feedModes";
import { getOrCreateBoostGuestId } from "@/lib/boostGuestId";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";
import { getGridMetrics } from "@/lib/getGridMetrics";
import { resolveMediaUrl, toPlayableVideoUrl } from "@/lib/mediaUrl";
import { planBoosts } from "@/lib/planBoosts";
import {
  fetchVideosFeed,
  resolvePromoVideoPoster,
  trackVideoImpression,
  type PromoVideo,
} from "@/lib/videosApi";
import { useScreenText } from "@/hooks/useScreenText";

/** Approx. scroll Y past which the 3-up promo strip leaves the viewport. */
const PROMO_STRIP_SCROLL_AWAY_Y = 240;
type Category = {
  id: number | string;
  name: string;
  slug: string;
  icon?: string;
};

const FOREST = "#146C43";
const MINT = "#ECFDF5";
const FEED_ACCENT = "#00583B";

/** Homepage promo cell: fire impression after ≥50% visible ≥1s; muted loop while in view. */
function HomePromoVideoCell({
  video,
  badgeLabel,
  alreadyImpressed,
  impressionsEnabled = true,
  visibleMsRef,
  onImpressed,
  onOpen,
}: {
  video: PromoVideo;
  badgeLabel: string;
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
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [inView, setInView] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const posterUri = resolvePromoVideoPoster(video);
  const playableUrl = toPlayableVideoUrl(video.videoUrl) || video.videoUrl?.trim() || "";
  // Always keep the Video Promo tile — muted loop when URL exists; poster otherwise.
  const canPlay = Boolean(playableUrl) && failedUrl !== playableUrl;
  const shouldPlay = canPlay && inView && appActive && impressionsEnabled;
  useEffect(() => { setPosterFailed(false); }, [posterUri]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
    });
    return () => sub.remove();
  }, []);

  // iOS silent switch must not block muted in-tile product/promo loops.
  useEffect(() => {
    if (!shouldPlay) return;
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {});
  }, [shouldPlay]);
  useEffect(() => {
    const tickMs = 250;
    const interval = setInterval(() => {
      cellRef.current?.measureInWindow((_x, y, width, height) => {
        if (!width || !height) return;
        const screenH = Dimensions.get("window").height;
        const visible = Math.max(0, Math.min(y + height, screenH) - Math.max(y, 0));
        const ratio = visible / height;
        const nowInView = ratio >= 0.5;
        setInView(nowInView);

        if (!impressionsEnabled || firedRef.current) return;
        if (nowInView) {
          const next = (visibleMsRef.current.get(video.id) || 0) + tickMs;
          visibleMsRef.current.set(video.id, next);
          if (next >= 1000) {
            firedRef.current = true;
            visibleMsRef.current.delete(video.id);
            onImpressed(video.id);
          }
        } else {
          visibleMsRef.current.set(video.id, 0);
        }
      });
    }, tickMs);
    return () => clearInterval(interval);
  }, [video.id, onImpressed, visibleMsRef, impressionsEnabled]);

  useEffect(() => {
    return () => {
      void videoRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  return (
    <View ref={cellRef} style={promoStyles.cell} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={video.title || badgeLabel}
        onPress={onOpen}
        testID={`home-promo-video-${video.id}`}
      >
        {canPlay ? (
          <Video
            ref={videoRef}
            source={{ uri: playableUrl }}
            style={promoStyles.poster}
            resizeMode={ResizeMode.COVER}
            shouldPlay={shouldPlay}
            isMuted
            isLooping
            useNativeControls={false}
            usePoster={Boolean(posterUri) && !posterFailed}
            posterSource={posterUri && !posterFailed ? { uri: posterUri } : undefined}
            posterStyle={promoStyles.poster}
            pointerEvents="none"
            onError={() => setFailedUrl(playableUrl)}
            testID={`home-promo-video-${video.id}-player`}
          />
        ) : posterUri && !posterFailed ? (
          <Image
            source={{ uri: posterUri }}
            style={promoStyles.poster}
            contentFit="cover"
            cachePolicy="memory-disk"
            onError={() => setPosterFailed(true)}
          />
        ) : (
          <View style={[promoStyles.poster, { backgroundColor: "#1A1A1A" }]} />
        )}
        {!shouldPlay ? (
          <View style={promoStyles.play} pointerEvents="none">
            <Feather name="play" size={22} color="#FFFFFF" />
          </View>
        ) : null}
        <Text style={promoStyles.badge} pointerEvents="none">
          {badgeLabel}
        </Text>
      </Pressable>
    </View>
  );
}

function formatPrice(listing: Listing) {
  const n = Number(listing.price || 0);
  const currency = listing.currency?.toUpperCase() || "USD";
  return `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
}

const categoryLabels: Record<string, string[]> = {
  "Appliances": ["Électroménager", "Aparèy kay", "Electrodomésticos"],
  "Art & Collectibles": ["Art et collections", "Atizay ak koleksyon", "Arte y colecciones"],
  "Baby & Kids": ["Bébé et enfants", "Tibebe ak timoun", "Bebés y niños"],
  "Beauty & Health": ["Beauté et santé", "Bote ak sante", "Belleza y salud"],
  "Books & Education": ["Livres et éducation", "Liv ak edikasyon", "Libros y educación"],
  "Electronics": ["Électronique", "Elektwonik", "Electrónica"],
  "Fashion": ["Mode", "Mòd", "Moda"],
  "Food & Agriculture": ["Alimentation et agriculture", "Manje ak agrikilti", "Alimentos y agricultura"],
};

export default function HomeTab() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, user } = useAuth();
  const { t, lang } = useLanguage();
  const { country, isAllCountries, isReady } = useMarketplace();
  const { width: windowWidth, fontScale } = useWindowDimensions();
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
  /**
   * Single listing id eligible for muted in-grid product video.
   * Covers promo-strip fillers (web Today's Picks) + FlatList tiles.
   * Sticky: keep the current id while it stays viewable (reduces flicker).
   */
  const [activeProductVideoId, setActiveProductVideoId] = useState<number | null>(null);
  const homeScrollYRef = useRef(0);
  const homePromoFillersRef = useRef<Listing[]>([]);
  const pickFirstListingVideoId = useCallback((rows: Listing[]) => {
    for (const row of rows) {
      if (row?.id != null && toPlayableVideoUrl(row.listingVideoUrl)) {
        return Number(row.id);
      }
    }
    return null;
  }, []);
  const onViewableProductsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item?: Listing; isViewable?: boolean }> }) => {
      const videoRows = viewableItems.filter(
        (row) =>
          row?.isViewable &&
          row.item?.id != null &&
          !!toPlayableVideoUrl(row.item.listingVideoUrl),
      );
      setActiveProductVideoId((prev) => {
        if (prev != null && videoRows.some((row) => Number(row.item!.id) === prev)) {
          return prev;
        }
        if (videoRows.length) {
          const next = Number(videoRows[0]!.item!.id);
          return prev === next ? prev : next;
        }
        // FlatList viewability ignores ListHeaderComponent — restore promo-strip
        // product video while the strip is still on screen (web Today's Picks).
        if (homeScrollYRef.current < PROMO_STRIP_SCROLL_AWAY_Y) {
          const fillerId = (() => {
            for (const row of homePromoFillersRef.current) {
              if (row?.id != null && toPlayableVideoUrl(row.listingVideoUrl)) {
                return Number(row.id);
              }
            }
            return null;
          })();
          return prev === fillerId ? prev : fillerId;
        }
        return prev === null ? prev : null;
      });
    },
  ).current;
  const productViewabilityConfig = useRef({
    itemVisiblePercentThreshold: 60,
    minimumViewTime: 120,
    waitForInteraction: false,
  }).current;

  // Leaving Accueil must stop in-grid autoplay (tab bar keeps the screen mounted).
  useFocusEffect(
    useCallback(() => {
      void Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {});
      return () => setActiveProductVideoId(null);
    }, []),
  );

  // Staff / All Countries use discovery — start on Nouveautés so new same-country
  // posts are not buried under a misleading "Pour toi" tab label.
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
  const [homePromoVideos, setHomePromoVideos] = useState<PromoVideo[]>([]);
  useEffect(() => {
    const ends = homePromoVideos.map(video => Date.parse(video.boostEndAt ?? "")).filter(Number.isFinite);
    if (!ends.length) return;
    const timer = setTimeout(() => {
      setHomePromoVideos(rows => rows.filter(video => !video.boostEndAt || Date.parse(video.boostEndAt) > Date.now()));
    }, Math.max(0, Math.min(2147483647, Math.min(...ends) - Date.now() + 1)));
    return () => clearTimeout(timer);
  }, [homePromoVideos]);
  const impressedBoostIds = useRef<Set<number>>(new Set());
  const impressedPromoIds = useRef<Set<number>>(new Set());
  const promoVisibleMs = useRef<Map<number, number>>(new Map());

  const filtered = Boolean(submittedQuery.trim() || activeCategory);
  // Match web Home: staff/admins use discovery (Featured / PROMAX), not Pour toi.
  // Otherwise Super Admin sees a personalized mix that hides newly published products
  // that already appear on flexamarket.com Featured Products.
  const isStaffHome = hasMinRole(user, "admin");
  const usePersonalizedFeed = Boolean(
    token && user && isReady && !filtered && !isAllCountries && !isStaffHome,
  );

  useEffect(() => {
    if (!(isStaffHome || isAllCountries)) return;
    setFeedMode((current) => (current === "for_you" ? "newest" : current));
  }, [isStaffHome, isAllCountries]);

  const baseRows = useMemo(() => {
    // Prefer personalized pages, but never strand the home grid on an empty
    // "Pour toi" response — fall back to discovery listings immediately.
    const source =
      usePersonalizedFeed && feedProducts.length > 0
        ? feedProducts
        : usePersonalizedFeed && feedLoading
          ? feedProducts
          : listings;
    const seen = new Set<number>();
    return source.filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }, [usePersonalizedFeed, feedProducts, feedLoading, listings]);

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
            country: isAllCountries ? undefined : country,
          },
          token,
          controller.signal,
        );

        if (controller.signal.aborted || version !== feedRequestVersion.current) return;

        // Soft fail-open: empty/degraded personalized page uses discovery listings
        // below — never surface a hard error when the home grid can still fill.
        if (result.degraded && result.listings.length === 0) {
          if (!append) {
            setFeedProducts([]);
            setHasMoreFeed(false);
            setNextCursor(null);
            setFeedError(null);
          }
          return;
        }

        // API already scopes by marketplace country — do not re-filter with a
        // raw client country string (HT vs Haiti was wiping the whole page).
        const scoped = result.listings;

        setFeedProducts((previous) => {
          const combined = append ? [...previous, ...scoped] : scoped;
          return Array.from(new Map(combined.map((product) => [product.id, product])).values());
        });
        setFeedError(null);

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
          if (!append) {
            // Clear personalized rows so homeRows falls back to discovery.
            // Banner only renders when that grid is empty too (see JSX).
            setFeedProducts([]);
            setHasMoreFeed(false);
            setNextCursor(null);
          }
          setFeedError(tr("Impossible de charger les recommandations."));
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

  const [menu, setMenu] = useState<{ title: string; actions: {
    text: string; style?: string; onPress?: () => void;
  }[] } | null>(null);
  const openProductMenu = useCallback(
    (item: Listing) => {
      if (!token) {
        router.push("/auth/login");
        return;
      }
      const fail = () => Alert.alert(t("services_genericError"));
      const report = (reason: string) => {
        void reportListing(item.id, reason, { token })
          .then(() => Alert.alert(t("product_reported"))).catch(fail);
      };
      setMenu({ title: item.title, actions: [
        {
          text: t("market_addToFavorites"),
          onPress: () => void addFavorite(item.id, { token })
            .then(() => Alert.alert(t("product_saved"))).catch(fail),
        },
        {
          text: t("market_shareProduct"),
          onPress: () => {
            void Share.share({
              message: `${item.title} — https://flexamarket.com/api/og/${item.id}`,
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
          onPress: () => Alert.alert(t("market_reportProduct"), item.title, [
            { text: t("product_fraud"), onPress: () => report("Suspected scam or fraud") },
            { text: t("product_abuse"), onPress: () => report("Inappropriate or abusive content") },
            { text: t("cancel"), style: "cancel" },
          ]),
        },
        {
          text: t("market_whyThisProduct"),
          onPress: () => explainWhy(item),
        },
        ...(item.sellerId && item.sellerId !== user?.id ? [{
          text: t("product_blockSeller"), style: "destructive",
          onPress: () => Alert.alert(t("product_blockSeller"), item.sellerName ?? "", [
            { text: t("cancel"), style: "cancel" },
            { text: t("product_blockSeller"), style: "destructive", onPress: () => {
              void blockUser(item.sellerId!, token).then(() => {
                setListings(prev => prev.filter(row => row.sellerId !== item.sellerId));
                setFeedProducts(prev => prev.filter(row => row.sellerId !== item.sellerId));
              }).catch(fail);
            } },
          ]),
        }] : []),
        { text: t("cancel") || "Cancel", style: "cancel" },
      ] });
    },
    [token, t, router, explainWhy, user?.id],
  );

  const loadHomePromos = useCallback(
    async (signal?: AbortSignal) => {
      if (!isReady) return;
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
            allCountries: isAllCountries,
            country: isAllCountries ? undefined : country || undefined,
            viewerKey,
          },
          { token, signal },
        );
        if (signal?.aborted) return;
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
  // Prefer listings that already have a product video so the strip matches web
  // Today's Picks muted autoplay (TikTok Shop).
  const homePromoFillers = useMemo(() => {
    const remainingSlots = Math.max(0, 3 - homePromoVideos.length);
    if (remainingSlots === 0) return [];
    const seen = new Set<number>();
    const unique = homeRows.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    const withVideo: Listing[] = [];
    const withoutVideo: Listing[] = [];
    for (const item of unique) {
      if (toPlayableVideoUrl(item.listingVideoUrl)) withVideo.push(item);
      else withoutVideo.push(item);
    }
    return [...withVideo, ...withoutVideo].slice(0, remainingSlots);
  }, [homePromoVideos.length, homeRows]);

  const homePromoFillerIds = useMemo(
    () => new Set(homePromoFillers.map((item) => item.id)),
    [homePromoFillers],
  );

  homePromoFillersRef.current = homePromoFillers;

  // Seed autoplay without waiting for a FlatList scroll — promo fillers live in
  // ListHeaderComponent and never appear in onViewableItemsChanged.
  useEffect(() => {
    const fillerVideoId = pickFirstListingVideoId(homePromoFillers);
    if (fillerVideoId != null && homeScrollYRef.current < PROMO_STRIP_SCROLL_AWAY_Y) {
      setActiveProductVideoId((prev) => prev ?? fillerVideoId);
      return;
    }
    const feedRows = homeRows.filter((item) => !homePromoFillerIds.has(item.id));
    const feedVideoId = pickFirstListingVideoId(feedRows);
    if (feedVideoId != null) {
      setActiveProductVideoId((prev) => prev ?? feedVideoId);
    }
  }, [homePromoFillers, homeRows, homePromoFillerIds, pickFirstListingVideoId]);

  const onHomeScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      homeScrollYRef.current = y;
      if (y < PROMO_STRIP_SCROLL_AWAY_Y) {
        const fillerVideoId = pickFirstListingVideoId(homePromoFillersRef.current);
        // Prefer strip product video while the strip is on screen (web Today's Picks).
        if (fillerVideoId != null) {
          setActiveProductVideoId((prev) =>
            prev === fillerVideoId ? prev : fillerVideoId,
          );
        }
        return;
      }
      setActiveProductVideoId((prev) => {
        if (prev == null) return prev;
        if (homePromoFillerIds.has(prev)) return null;
        return prev;
      });
    },
    [homePromoFillerIds, pickFirstListingVideoId],
  );
  const count = filtered ? 0 : slides.length;

  const hero = count ? slides[slide % count] : undefined;

  const homeActiveRequest = useRef<AbortController | null>(null);

  const loadHome = useCallback(
    async (mode: "initial" | "refresh" = "initial", externalSignal?: AbortSignal) => {
      if (!isReady) return;
      homeActiveRequest.current?.abort();
      const controller = new AbortController();
      homeActiveRequest.current = controller;
      if (externalSignal) {
        if (externalSignal.aborted) {
          controller.abort();
          return;
        }
        externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
      }
      const signal = controller.signal;
      const version = ++requestVersion.current;
      if (mode === "refresh") setRefreshing(true);
      else {
        setLoading(true);
        // Clear previous country items immediately on switch so stale products never flash.
        setListings([]);
        setFeatured([]);
        setPage(1);
        setTotalPages(1);
      }
      setError(null);
      setPaginationError(null);
      try {
        const hasActiveFilters = Boolean(submittedQuery.trim() || activeCategory);
        const [stats, page1, cats] = await Promise.all([
          fetchHomeStats(isAllCountries ? null : country, {
            token,
            allCountries: isAllCountries,
            signal,
          }),
          fetchListings(buildListingParams(1), { token, signal }),
          fetchCategories({ token, signal }).catch(() => []),
        ]);
        if (signal.aborted || version !== requestVersion.current) return;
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
        if (signal.aborted || (e as any)?.name === "AbortError" || version !== requestVersion.current) return;
        setError(e instanceof Error ? e.message : tr("Could not load marketplace"));
      } finally {
        if (homeActiveRequest.current === controller) {
          homeActiveRequest.current = null;
        }
        if (!signal.aborted && version === requestVersion.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeCategory, buildListingParams, country, isAllCountries, isReady, submittedQuery, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadHome("initial", controller.signal);
    return () => {
      controller.abort();
    };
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
      setError(e instanceof Error ? e.message : tr("Search failed"));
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
        setPaginationError(tr("Impossible de charger les autres produits."));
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
  const promoCount = homePromoVideos.length + homePromoFillers.length;
  const header = (
    <View style={styles.homeBody}>
      <View style={styles.toolbarRow}>
        <Pressable
          style={styles.countryChip}
          onPress={() => router.push("/settings")}
          accessibilityRole="button"
          accessibilityLabel={`Change country, currently ${isAllCountries ? tr("All Countries") : country}`}
          testID="home-country-chip"
        >
          <Text style={styles.countryChipFlag}>
            {isAllCountries ? "🌍" : (COUNTRY_FLAGS[country] ?? "🌍")}
          </Text>
          <Text style={styles.countryChipTitle} numberOfLines={1}>
            {isAllCountries ? (t("market_allCountries") || "All Countries") : country}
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
            {t("market_signInFeed") || "Sign in for a personalized feed in your country"}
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
              <View key={i} style={[styles.catTile, (windowWidth < 360 || fontScale > 1.15) && { width: "32%" }]}>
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
            <Pressable testID="auto-index-1eeb6e8c" onPress={() => router.navigate({ pathname: "/search", params: { category: "all", browseIntent: String(Date.now()) } } as any)} style={styles.seeAll}>
              <Text style={styles.seeAllText}>{t("seeAll")}</Text>
              <Feather name="chevron-right" size={14} color={colors.flexaGreen} />
            </Pressable>
          </View>
          <View style={styles.catGrid} testID="home-category-grid">
            {categories.slice(0, 8).map((cat) => (
              <Pressable
                testID={`home-cat-${cat.slug}`}
                key={String(cat.id)}
                style={[styles.catTile, (windowWidth < 360 || fontScale > 1.15) && { width: "32%" }]}
                onPress={() => {
                  router.navigate({ pathname: "/search", params: { category: cat.slug, browseIntent: String(Date.now()) } } as any);
                }}
              >
                <View style={styles.catTileIconWrap}>
                  <Text style={styles.catTileIcon}>{cat.icon || "📦"}</Text>
                </View>
                <Text style={styles.catTileName} numberOfLines={2}>
                  {cat.slug === "real-estate" ? t("market.real-estate") : categoryLabels[cat.name]?.[["fr", "ht", "es"].indexOf(lang)] ?? cat.name}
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
              key={`promo-${video.id}`}
              video={video}
              badgeLabel={t("videoPromo") || "Video Promo"}
              alreadyImpressed={impressedPromoIds.current.has(video.id)}
              impressionsEnabled={isReady && (!!token || !!country || isAllCountries)}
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
                moreImages={item.images?.slice(1).map(url => resolveMediaUrl(url) || "")}
                city={item.city}
                formattedPrice={formatPrice(item)}
                title={item.title}
                videoUrl={toPlayableVideoUrl(item.listingVideoUrl) || null}
                videoActive={activeProductVideoId === item.id}
                imageOnly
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

      {feedError && usePersonalizedFeed && homeRows.length === 0 ? (
        <View style={{ gap: 8, paddingBottom: 4 }}>
          <Text style={styles.error}>{t("market_feedUnavailable")}</Text>
          <Pressable
            onPress={() => {
              resetFeedSession();
              void loadPersonalizedPage(null);
            }}
            style={styles.emptyCta}
            testID="home-feed-retry"
          >
            <Text style={styles.emptyCtaText}>{t("common_retry") || "Réessayer"}</Text>
          </Pressable>
        </View>
      ) : null}

      {error && homeRows.some(item => !homePromoFillerIds.has(item.id)) ? (
        <Text style={styles.error}>{t("market_loadRetryHint")}</Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <Modal transparent visible={!!menu} animationType="none" onRequestClose={() => setMenu(null)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#0006" }}>
          <Pressable style={{ flex: 1 }} accessibilityLabel={t("cancel")} onPress={() => setMenu(null)} />
          <ScrollView style={{ maxHeight: "85%", backgroundColor: "white", borderRadius: 18 }}
            contentContainerStyle={{ padding: 20, paddingBottom: 44 }}>
            <Text style={styles.sectionTitle} numberOfLines={2}>{menu?.title}</Text>
            {menu?.actions.map(action => (
              <Pressable key={action.text} accessibilityRole="button"
                style={{ minHeight: 48, justifyContent: "center" }}
                onPress={() => { setMenu(null); action.onPress?.(); }}>
                <Text style={{ fontSize: 17, color: action.style === "destructive" ? "#b91c1c" : FOREST }}>{action.text}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
      <View style={styles.homeChrome} testID="home-sticky-chrome">
        <AppHeader />
        <View style={styles.stickySearch} testID="home-sticky-search">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ flex: 1 }}>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            onSubmit={runSearch}
            placeholder={t("market_searchPlaceholder") || "Search products..."}
          />
          </View>
      <Pressable
        style={styles.fab}
        onPress={() => router.push("/calculator")}
        accessibilityLabel="CalcAI"
        testID="fab-calcai"
      >
        <Feather name="cpu" size={22} color="#FFFFFF" />
      </Pressable>
          </View>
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
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          viewabilityConfig={productViewabilityConfig}
          onViewableItemsChanged={onViewableProductsChanged}
          onScroll={onHomeScroll}
          scrollEventThrottle={16}
          renderItem={({ item }) => (
            <HomeProductCard
              imageUrl={resolveMediaUrl(item.images?.[0]) || ""}
                moreImages={item.images?.slice(1).map(url => resolveMediaUrl(url) || "")}
                city={item.city}
              formattedPrice={formatPrice(item)}
              title={item.title}
              videoUrl={toPlayableVideoUrl(item.listingVideoUrl) || null}
              videoActive={activeProductVideoId === item.id}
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
              && feedProducts.length > 0
              && hasMoreFeed
              && nextCursor
              && !feedLoading
              && !loadingMore
              && !feedError
            ) {
              void loadPersonalizedPage(nextCursor);
              return;
            }
            // Discovery pagination when Pour toi is empty/errored (fail-open).
            if (!usePersonalizedFeed || feedProducts.length === 0) void loadMore();
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            loadingMore || (feedLoading && feedProducts.length > 0) ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={colors.flexaGreen} />
            ) : paginationError ? (
              <View style={{ paddingVertical: 16, alignItems: "center", gap: 8 }}>
                <Text style={styles.error}>{t("market_moreUnavailable")}</Text>
                <Pressable
                  onPress={() => void loadMore()}
                  style={styles.emptyCta}
                  testID="home-pagination-retry"
                >
                  <Text style={styles.emptyCtaText}>{tr("Réessayer")}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          ListEmptyComponent={
            !loading && !(usePersonalizedFeed && feedLoading) ? (
              <View style={styles.emptyWrap}>
                <View style={styles.emptyIcon}>
                  <Feather name={error ? "wifi-off" : "shopping-bag"} size={28} color={FOREST} />
                </View>
                <Text style={styles.emptyTitle}>
                  {error ? t("errorTitle") : (t("market_noListingsTitle") || "No listings here yet")}
                </Text>
                <Text style={styles.empty}>
                  {error
                    ? t("market_loadRetryHint")
                    : (t("market_noListingsCountry") || "No products for {country}.").replace(
                        "{country}",
                        isAllCountries ? (t("market_allCountries") || "All Countries") : country,
                      )}
                </Text>
                <Pressable
                  style={styles.emptyCta}
                  onPress={() => {
                    if (error) {
                      void loadHome("refresh");
                      void loadHomePromos();
                    } else {
                      router.push("/search");
                    }
                  }}
                  testID={error ? "home-empty-retry" : "home-empty-browse"}
                >
                  <Text style={styles.emptyCtaText}>
                    {error ? t("retry") : t("seeAll")}
                  </Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      )}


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
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    color: "#334155",
    lineHeight: 16,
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
    height: 48,
    width: 48,
    borderRadius: 24,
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
  play: {
    position: "absolute",
    top: "40%",
    alignSelf: "center",
    left: "50%",
    marginLeft: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
  },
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
