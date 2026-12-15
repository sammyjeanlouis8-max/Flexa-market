import { useEffect, useRef, useState, useMemo, useCallback, useContext } from "react";
import { DeliveryMenuCountryContext } from "@/contexts/delivery-navigation";
import { useSEO } from "@/hooks/useSEO";
import { Link, useLocation } from "wouter";

import { Search, ChevronRight, Package, MapPin, Navigation, ShieldCheck, X, RefreshCw, ChevronDown, Pencil, CheckCircle2, Loader2, Play, Pause, Volume2, VolumeX, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGetCategories, type Category } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { HomeProductCard } from "@/components/HomeProductCard";
import PromoVideoPoster from "@/components/PromoVideoPoster";
import MarketHeroCarousel, { type MarketBanner } from "@/components/home/MarketHeroCarousel";
import { getOfficialFallbackBanners, repairHeroImageUrl } from "@/lib/marketHeroBanners";
import {
  HOME_PROMO_VIDEO_CARD_LIMIT,
  HOME_PROMO_VIDEO_DESKTOP_LIMIT,
  HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT,
  homePromoCardLimit,
  selectHomePromoFillers,
  selectHomePromoVideos,
} from "@/lib/boostAdControls";
import { getOrCreateBoostGuestId } from "@/lib/boostAdRotation";
import { getTodaysDealSlotCount, selectTodaysDealSlots } from "@/lib/todaysDeals";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import { MobileSelect } from "@/components/ui/mobile-select";
import { buildWebsiteJsonLd, SEO_BRAND_NAME } from "@/lib/seoBrand";
import { useQuery, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import {
  getPromaxNextPageParam,
  getRenderablePromaxGroup,
  isPromaxSnapshotExpiredError,
  serializePromaxPageParam,
  type PromaxFeedPage,
  type PromaxPageParam,
} from "@/lib/promaxPagination";
import {
  haversineKm,
  reverseGeocode,
  matchCityToKnownList,
  loadCachedPosition,
  saveCachedPosition,
  loadLocationMode,
  saveLocationMode,
  type LocationMode,
} from "@/lib/geocoding";

type Scope = "nearby" | "city" | "country";

import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES, citiesFor } from "@/lib/countries";
import { parseAdminScopeCountriesList } from "@/lib/adminCountryAccess";
import { useAdminCountry } from "@/contexts/admin-country";
import { formatPrice } from "@/lib/currency";

function formatPriceHome(listing: { price: number; country?: string | null; currency?: string | null }) {
  return formatPrice(listing.price, listing.country, listing.currency);
}

function HomeHeroCarousel({
  country,
  onNavigate,
}: {
  country: string;
  onNavigate: (url: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "en").slice(0, 2);

  const { data } = useQuery({
    queryKey: ["home-banners", country, lang],
    queryFn: async () =>
      apiFetch<{ banners?: MarketBanner[] }>(
        `/api/home/banners?country=${encodeURIComponent(country)}&lang=${encodeURIComponent(lang)}`,
      ),
    staleTime: 60_000,
  });

  const banners = useMemo(() => {
    const fromApi = Array.isArray(data?.banners) ? data!.banners! : [];
    if (fromApi.length > 0) {
      return fromApi.slice(0, 10).map((banner) => ({ ...banner, imageUrl: repairHeroImageUrl(banner.imageUrl) }));
    }
    // Client-side official fallbacks if API unavailable — never invent seller products
    return getOfficialFallbackBanners(country, t).map((b) => ({
      id: b.id,
      source: b.source,
      imageUrl: b.imageUrl,
      title: b.title,
      subtitle: b.subtitle,
      description: b.description,
      buttonLabel: b.buttonLabel,
      targetUrl: b.targetUrl,
      priceLabel: b.priceLabel,
    })) as MarketBanner[];
  }, [data, country, t]);

  if (!banners.length) return null;

  return <MarketHeroCarousel banners={banners} onNavigate={onNavigate} t={t} />;
}

// ─── Types ────────────────────────────────────────────────────────────────────

type NormalListing = {
  id: number;
  title: string;
  description?: string | null;
  price: number;
  currency?: string | null;
  images: string[];
  location: string;
  city?: string | null;
  country?: string | null;
  condition: string;
  isBoosted: boolean;
  boostExpiresAt?: string | null;
  isFeatured?: boolean;
  boostVideoUrl?: string | null;
  listingVideoUrl?: string | null;
  moderationStatus?: string | null;
  lifecycleStatus?: string | null;
  promaxGroup?: "booster_vip" | "booster_ordinary" | "vip" | "ordinary" | null;
  promaxPosition?: number | null;
  status: string;
  sellerName: string;
  sellerRating: number;
  sellerIsVerified: boolean;
  favoriteCount: number;
  viewCount?: number;
  sharesCount?: number;
  isFavorited?: boolean;
  createdAt: string;
  category?: string | null;
  categoryIcon?: string | null;
  subcategory?: string | null;
  categorySlug?: string | null;
  sellerId?: number;
  distanceKm?: number | null;
  proximityLevel?: string | null;
  nearYou?: boolean;
};

// ─── Video promo grid items ───────────────────────────────────────────────────
// Active boosted videos participate in the same continuous grid as products so
// they never reserve a separate row or leave product-sized holes beside them.

interface PromoVideoItem {
  price?: number | string | null;
  currency?: string | null;
  country?: string | null;
  isVideoOnly?: boolean;
  sellerAvatar?: string | null;
  id: number;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  title: string;
  sellerName: string;
  boostEndAt: string | null;
  createdAt?: string | null;
  boostStartAt?: string | null;
}

type PromoFillProduct = {
  id: number;
  title: string;
  imageUrl: string;
  formattedPrice: string;
  sponsored?: boolean;
  onOpen: () => void;
};

type VideoPromoSectionProps = {
  countryFilter: string | null;
  products: PromoFillProduct[];
  onFillersChange?: (ids: number[]) => void;
  /** False while country picker / blocking overlay covers the strip. */
  impressionsEnabled?: boolean;
};

function ShopPreview({ v, loop, selected, select, next, playbackFailed, onPlaybackError }: {
  v: PromoVideoItem;
  loop: boolean;
  selected: boolean;
  playbackFailed: boolean;
  onPlaybackError: () => void;
  select: () => void;
  next: () => void;
}) {
  const { i18n } = useTranslation();
  const { token } = useAuth();
  const labels = ({
    ht: ["Patwone", "Jwe", "Poz", "Mete son", "Koupe son", "Wè pwodwi"],
    es: ["Patrocinado", "Reproducir", "Pausa", "Activar sonido", "Silenciar", "Ver producto"],
    fr: ["Sponsorisé", "Lire", "Pause", "Activer le son", "Couper le son", "Voir le produit"],
  } as Record<string, string[]>)[i18n.language?.split("-")[0]] ??
    ["Sponsored", "Play", "Pause", "Unmute", "Mute", "View product"];
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const failed = !v.videoUrl || playbackFailed;
  const [seconds, setSeconds] = useState(0);
  const active = selected && visible && !!v.videoUrl && !failed;
  const price = Number(v.price);
  const product = v.isVideoOnly === false && Number.isFinite(price) && price > 0;

  useEffect(() => {
    if (!selected || !box.current) return;
    if (typeof IntersectionObserver === "undefined") return;
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.6;
      update();
    }, { threshold: [0.6] });
    observer.observe(box.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      setVisible(false);
    };
  }, [selected]);

  useEffect(() => {
    const el = player.current;
    if (!active || !el) {
      setMuted(true);
      setPaused(false);
      return;
    }
    let live = true;
    if (paused) el.pause();
    else void el.play().catch(() => { if (live) setPaused(true); });
    return () => {
      live = false;
      el.pause();
    };
  }, [active, paused, v.videoUrl]);

  const trackClick = () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    void fetch(`/api/videos/${v.id}/buy-click`, {
      method: "POST", headers, body: "{}", keepalive: true,
    }).catch(() => {});
  };

  return (
    <div className="min-w-0 overflow-hidden">
      <div ref={box} className="relative">
        <Link href={`/videos?video=${v.id}`}
          className="fm-desktop-uniform-media group relative block aspect-[3/4] md:aspect-square w-full overflow-hidden bg-black"
          aria-label={v.title || v.sellerName}
          data-testid={`button-promo-video-${v.id}`}
          data-home-promo-video-card="true"
          data-promo-video-id={v.id}
          data-home-promo-video-compact="true"
          data-promax-group="video_promo">
          {active ? (
            <video ref={player} src={v.videoUrl || undefined} poster={v.thumbnailUrl || undefined}
              className="absolute inset-0 h-full w-full object-cover" playsInline muted={muted}
              onLoadedMetadata={({ currentTarget }) => {
                if (Number.isFinite(currentTarget.duration)) setSeconds(Math.ceil(currentTarget.duration));
              }}
              onError={onPlaybackError}
              loop={loop} onEnded={next} />
          ) : <PromoVideoPoster videoUrl={v.videoUrl} thumbnailUrl={v.thumbnailUrl} title={v.title} />}
          <span className="absolute top-1 left-1 rounded bg-primary px-1 text-[10px] font-bold text-white">{labels[0]}</span>
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/60 p-1 text-[10px] text-white">
            {v.sellerAvatar && <img className="h-5 w-5 rounded-full object-cover" src={v.sellerAvatar} alt="" />}
            <span className="truncate">{v.sellerName || v.title}</span>
          </div>
        </Link>
        {!failed && <div className="pointer-events-none absolute inset-x-1 top-6 flex justify-between">
          <button type="button" className="pointer-events-auto flex h-8 items-center gap-1 rounded-full bg-black/60 px-2 text-[10px] text-white"
            aria-label={labels[active && !paused ? 2 : 1]}
            onClick={() => {
              if (typeof IntersectionObserver === "undefined" || (selected && !visible)) {
                box.current?.querySelector("a")?.click();
              } else if (selected) setPaused(value => !value);
              else select();
            }}>
            {active && !paused ? <Pause size={15} /> : <Play size={15} />}
            {seconds > 0 && `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
          </button>
          {active && <button type="button" className="pointer-events-auto rounded-full bg-black/60 p-2 text-white"
            aria-label={labels[muted ? 3 : 4]} onClick={() => setMuted(value => !value)}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>}
        </div>}
      </div>
      {product ? <Link href={`/listings/${v.id}`} onClick={trackClick}
        className="block bg-white p-1.5 text-xs text-black">
        <span className="block truncate">{v.title}</span>
        <strong className="block truncate text-primary">{formatPriceHome({ ...v, price })}</strong>
        <span className="block truncate text-[11px] text-primary">{labels[5]} ›</span>
      </Link> : <Link href={`/videos?video=${v.id}`} className="line-clamp-2 p-1.5 text-xs">
        {v.title}
      </Link>}
    </div>
  );
}

function VideoPromoSection({
  countryFilter,
  products,
  onFillersChange,
  impressionsEnabled = true,
}: VideoPromoSectionProps) {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [previewIndex, setPreviewIndex] = useState(0);
  const [failedPreviews, setFailedPreviews] = useState<Set<string>>(() => new Set());
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const [videos, setVideos] = useState<PromoVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cardLimit, setCardLimit] = useState(() => homePromoCardLimit(typeof window === "undefined" ? 0 : window.innerWidth));

  useEffect(() => {
    const updateLimit = () => setCardLimit(homePromoCardLimit(window.innerWidth));
    updateLimit();
    window.addEventListener("resize", updateLimit);
    return () => window.removeEventListener("resize", updateLimit);
  }, []);
  const impressedRef = useRef<Set<number>>(new Set());
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setVideos([]);
    setFailedPreviews(new Set());
    setPreviewIndex(0);
    onFillersChange?.([]);

    async function load() {
      try {
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const params = new URLSearchParams({
          page: "1",
          limit: String(Math.max(HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT, HOME_PROMO_VIDEO_DESKTOP_LIMIT)),
          sort: "all",
          placement: "home",
        });
        if (countryFilter) params.set("country", countryFilter);
        if (!user?.id) {
          params.set("viewerKey", getOrCreateBoostGuestId());
        }
        const res = await fetch(`/api/videos/feed?${params}`, {
          headers,
          signal: controller.signal,
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        setVideos(
          selectHomePromoVideos(
            (data.videos ?? []) as PromoVideoItem[],
            HOME_PROMO_VIDEO_DESKTOP_LIMIT,
          ),
        );
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        // Keep the last successful row on transient polling errors.
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    const poll = setInterval(() => void load(), 2 * 60_000);
    return () => {
      active = false;
      controller.abort();
      clearInterval(poll);
      timersRef.current.forEach((timer) => clearTimeout(timer));
      timersRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fillers notified separately
  }, [token, countryFilter, user?.id]);

  // Videos and products are separate entities — never cross-filter by shared numeric IDs.
  const cards = useMemo(
    () => videos.slice(0, cardLimit),
    [videos, cardLimit],
  );

  const fillers = useMemo(
    () => selectHomePromoFillers(products, cards.length, cardLimit),
    [cards.length, products, cardLimit],
  );

  const fillerIdsKey = fillers.map((f) => f.id).join(",");
  useEffect(() => {
    onFillersChange?.(fillerIdsKey ? fillerIdsKey.split(",").map(Number) : []);
  }, [fillerIdsKey, onFillersChange]);

  const recordHomeImpression = useCallback(
    (videoId: number) => {
      if (impressedRef.current.has(videoId)) return;
      impressedRef.current.add(videoId);
      const body: Record<string, string> = { source: "homepage" };
      if (!user?.id) body.viewerKey = getOrCreateBoostGuestId();
      if (countryFilter) body.country = countryFilter;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      void fetch(`/api/videos/${videoId}/impression`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }).catch(() => {});
    },
    [token, user?.id, countryFilter],
  );

  useEffect(() => {
    if (
      !pageVisible || loading || !impressionsEnabled ||
      typeof IntersectionObserver === "undefined" ||
      cards.length === 0
    ) {
      timersRef.current.forEach((timer) => clearTimeout(timer));
      timersRef.current.clear();
      return;
    }
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>("[data-home-promo-video-card='true']"),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idAttr = entry.target.getAttribute("data-promo-video-id");
          const videoId = idAttr ? Number(idAttr) : 0;
          if (!videoId) continue;
          const existing = timersRef.current.get(videoId);
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            if (existing || impressedRef.current.has(videoId)) continue;
            const timer = setTimeout(() => {
              timersRef.current.delete(videoId);
              if (!document.hidden) recordHomeImpression(videoId);
            }, 1000);
            timersRef.current.set(videoId, timer);
          } else if (existing) {
            clearTimeout(existing);
            timersRef.current.delete(videoId);
          }
        }
      },
      { threshold: [0.5] },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => {
      observer.disconnect();
      timersRef.current.forEach((timer) => clearTimeout(timer));
      timersRef.current.clear();
    };
  }, [cards, recordHomeImpression, impressionsEnabled, pageVisible, loading]);

  // Keep failed cards available for navigation without stalling the other previews.
  const playable = cards.filter(item => item.videoUrl && !failedPreviews.has(item.videoUrl));
  const currentPreview = playable.length ? playable[previewIndex % playable.length] : undefined;
  if (loading) return null;

  if (cards.length + fillers.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="home-promo-video-strip"
      data-promo-card-count={cards.length}
      data-promo-fill-count={fillers.length}
      data-promo-card-limit={cardLimit}
      aria-label={t("home.videoPromo", { defaultValue: "Video Promo" })}
    >
      <div className="fm-promo-single-row fm-home-unified-promo-grid">
        {cards.map((v) => (
          <ShopPreview key={`promo-video-${v.id}-${v.videoUrl}`} v={v}
            loop={playable.length === 1}
            playbackFailed={!!v.videoUrl && failedPreviews.has(v.videoUrl)}
            onPlaybackError={() => {
              const url = v.videoUrl;
              if (url) setFailedPreviews(previous => new Set(previous).add(url));
            }}
            selected={impressionsEnabled && pageVisible && v === currentPreview}
            select={() => setPreviewIndex(playable.indexOf(v))}
            next={() => setPreviewIndex(value => value + 1)}
          />
        ))}
        {fillers.map((product) => (
          <div
            key={`promo-fill-${product.id}`}
            className="min-w-0 overflow-hidden"
          >
            <HomeProductCard
              imageUrl={product.imageUrl}
              formattedPrice={product.formattedPrice}
              title={product.title}
              sponsored={product.sponsored}
              onOpen={product.onOpen}
              testId={`promo-fill-${product.id}`}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function Home() {
  const [, setLocation] = useLocation();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [promoFillerIds, setPromoFillerIds] = useState<number[]>([]);
  const onPromoFillersChange = useCallback((ids: number[]) => {
    setPromoFillerIds((prev) => {
      if (prev.length === ids.length && prev.every((id, i) => id === ids[i])) return prev;
      return ids;
    });
  }, []);
  // Guests without GPS use country-wide discovery; logged-in shoppers keep city-first.
  const [scope, setScope] = useState<Scope>(() => (typeof window !== "undefined" && !localStorage.getItem("flexamarket_token") ? "country" : "city"));
  const { user, refreshUser } = useAuth();
  const {
    country: shoppingCountry,
    city: shoppingCity,
    guestLocation,
    setGuestCountry,
    setGuestCity,
  } = useShoppingLocation();
  const { t, i18n } = useTranslation();
  const homeSeoJsonLd = useMemo(
    () =>
      buildWebsiteJsonLd({
        name: t("seo.homeHeading", { defaultValue: SEO_BRAND_NAME }),
        description: t("seo.homeDescription"),
        inLanguage: [i18n.language?.split("-")[0] || "en", "en", "ht", "fr"],
      }),
    [t, i18n.language],
  );
  useSEO({
    title: t("seo.homeTitle"),
    description: t("seo.homeDescription"),
    path: "/",
    absoluteTitle: true,
    jsonLd: homeSeoJsonLd,
  });
  const queryClient = useQueryClient();
  const {
    selectedCountry: adminCountry,
    setSelectedCountry: setAdminCountry,
    effectiveCountry: effectiveAdminCountry,
    pickerCountries,
    canSelectAll,
    isAdminViewer: isAdmin,
    isSuperAdmin,
    isGlobalAdmin,
    isMultiCountryAdmin,
  } = useAdminCountry();

  // Flexa Fanmi is exclusive to users with an active paid subscription
  const hasActiveSubscription = !!(
    user &&
    ['standard', 'premium', 'vip'].includes(user.subscriptionPlan ?? '') &&
    user.subscriptionExpiresAt &&
    new Date(user.subscriptionExpiresAt) > new Date()
  );
  // Parse multi-country scope list from JWT / user profile
  const adminScopeCountriesList = parseAdminScopeCountriesList(user);
  // scopeLock: only for single-country admin; multi/global/super use a picker
  const scopeLock: string | null = (isSuperAdmin || isGlobalAdmin || isMultiCountryAdmin)
    ? null
    : (adminScopeCountriesList[0] ?? (user as any)?.adminScopeCountry ?? user?.country ?? null);
  const setDeliveryMenuCountry = useContext(DeliveryMenuCountryContext);
  useEffect(() => {
    setDeliveryMenuCountry(isAdmin ? effectiveAdminCountry : undefined);
    return () => setDeliveryMenuCountry(undefined);
  }, [isAdmin, effectiveAdminCountry, setDeliveryMenuCountry]);
  // Logged-in shoppers use profile country; guests use detected/manual shopping destination
  const activeCountry = user?.country ?? shoppingCountry;

  // ── Location detection state ──
  const [locationMode, setLocationModeState] = useState<LocationMode>("auto");
  const [gpsDetecting, setGpsDetecting] = useState(false);
  const [detectedCity, setDetectedCity] = useState<string | null>(null);
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const detectingRef = useRef(false);
  const hasGps = !!(user && (user as any).latitude != null && (user as any).longitude != null);

  const sentinelRef = useRef<HTMLDivElement>(null);
  const feedFilterKey = `${activeCategory ?? "all"}__${isAdmin ? `admin-${effectiveAdminCountry ?? "all"}` : scope}__${activeCountry ?? "none"}`;

  // ── Queries ──
  const { data: categories } = useGetCategories();

  // ── Infinite scroll feed ──
  const {
    data: feedPages,
    isLoading: feedLoading,
    error: feedError,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ["listings-infinite", feedFilterKey],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        page: String(pageParam.page),
        limit: "20",
        ...(activeCategory ? { category: activeCategory } : {}),
        // When a category is selected, skip scope/proximity filtering so we
        // show all country-wide results in that category (not just nearby).
        // Without this, city-scoped queries return 0 if no local results exist.
        ...(isAdmin
          ? effectiveAdminCountry ? { country: effectiveAdminCountry } : {}
          : {
              ...(activeCountry ? { country: activeCountry } : {}),
              ...(!activeCategory && scope !== "country" ? { scope } : {}),
            }),
      });
      const frozenPromaxParams = serializePromaxPageParam(pageParam);
      if (frozenPromaxParams.hourKey) params.set("hourKey", frozenPromaxParams.hourKey);
      if (frozenPromaxParams.demotedIds) {
        params.set("promaxDemotedIds", frozenPromaxParams.demotedIds);
      }
      if (frozenPromaxParams.demotionsPinned) {
        params.set("promaxDemotionsPinned", frozenPromaxParams.demotionsPinned);
      }
      if (frozenPromaxParams.freshIds) {
        params.set("promaxFreshIds", frozenPromaxParams.freshIds);
      }
      if (frozenPromaxParams.freshIdsPinned) {
        params.set("promaxFreshIdsPinned", frozenPromaxParams.freshIdsPinned);
      }
      if (frozenPromaxParams.resolvedScope) {
        params.set("promaxResolvedScope", frozenPromaxParams.resolvedScope);
      }
      if (frozenPromaxParams.promaxDisabled) {
        params.set("promaxDisabled", frozenPromaxParams.promaxDisabled);
      }
      return apiFetch<PromaxFeedPage<NormalListing>>(`/api/listings?${params}`);
    },
    initialPageParam: {
      page: 1,
      hourKey: null,
      demotedIds: [],
      demotionsPinned: false,
      freshIds: [],
      freshIdsPinned: false,
      resolvedScope: null,
      promaxDisabled: false,
    } satisfies PromaxPageParam,
    getNextPageParam: (last, allPages, _lastPageParam, allPageParams) =>
      getPromaxNextPageParam(last, allPages, allPageParams),
    staleTime: 2 * 60 * 1000,
  });

  // A cached infinite query may retain an expired PROMAX hour token. Reset
  // the whole sequence so React Query starts page one without the stale pin;
  // retrying page two with a new current snapshot would otherwise skip rows.
  useEffect(() => {
    if (!isPromaxSnapshotExpiredError(feedError)) return;
    queryClient.resetQueries({ queryKey: ["listings-infinite", feedFilterKey], exact: true });
  }, [feedError, feedFilterKey, queryClient]);

  // Flatten all pages into one list
  const allListings = useMemo(
    () => (feedPages?.pages ?? [])
      .flatMap((page) => Array.isArray(page?.listings) ? page.listings : [])
      .filter((listing): listing is NormalListing => Boolean(listing && Number.isInteger(listing.id))),
    [feedPages?.pages]
  );

  // Personalised feed — interest / popular / recent mix for this market
  const { data: personalizedData } = useQuery({
    queryKey: ["personalized-feed", user?.id, activeCountry],
    queryFn: () =>
      apiFetch<{ listings: NormalListing[]; searches: string[] }>("/api/listings/personalized"),
    enabled: !!user?.id && !!activeCountry && !isAdmin,
    staleTime: 0,
    refetchOnMount: "always",
  });
  // Respect the selected category in the personalised section.
  const personalizedListings = (personalizedData?.listings ?? []).filter(
    l => l.country === activeCountry && (!activeCategory || l.categorySlug === activeCategory)
  );
  const personalizedSearches = personalizedData?.searches ?? [];
  const personalizedIds = useMemo(
    () => new Set(personalizedListings.slice(0, 10).map((l) => l.id)),
    [personalizedListings],
  );
  const promaxGroups = useMemo(() => {
    const groupKeys = ["booster_vip", "booster_ordinary", "vip", "ordinary"] as const;
    const seen = new Set<number>();
    return groupKeys.map((key) => ({
      key,
      listings: allListings
        .filter((listing) => {
          if (seen.has(listing.id) || getRenderablePromaxGroup(listing) !== key) return false;
          if (activeCategory && listing.categorySlug !== activeCategory) return false;
          seen.add(listing.id);
          return true;
        }),
    }));
  }, [allListings, activeCategory]);

  // Stable product pool for empty promo slots (same-country listings from PROMAX).
  const promoFillProducts = useMemo<PromoFillProduct[]>(
    () =>
      promaxGroups
        .flatMap((group) => group.listings)
        .filter((listing) => !personalizedIds.has(listing.id))
        .map((listing) => ({
          id: listing.id,
          title: listing.title,
          imageUrl: listing.images?.find((image) => image && image.trim()) || "",
          formattedPrice: formatPriceHome(listing),
          sponsored: !!listing.isBoosted,
          onOpen: () => setLocation(`/listings/${listing.id}`),
        })),
    [promaxGroups, personalizedIds, setLocation],
  );

  // Real boosted listings only — used for hero (never invent promotions).
  // Country eligibility is enforced server-side; re-check client-side so a paid
  // boost can never bypass the selected marketplace country in this section.
  const boostedListings = useMemo(
    () => allListings.filter((l) => {
      if (!l.isBoosted) return false;
      if (activeCategory && l.categorySlug !== activeCategory) return false;
      if (l.boostExpiresAt && new Date(l.boostExpiresAt).getTime() <= Date.now()) return false;
      if (!isAdmin && activeCountry && l.country && l.country !== activeCountry) return false;
      return true;
    }),
    [allListings, activeCategory, activeCountry, isAdmin],
  );

  // Keep one row of Picks on each viewport. Desktop follows the product grid columns.
  const dealSlotCountForWidth = (viewportWidth: number) =>
    viewportWidth >= 1024 ? homePromoCardLimit(viewportWidth) : getTodaysDealSlotCount(viewportWidth);
  const [todaysDealSlotCount, setTodaysDealSlotCount] = useState(() =>
    dealSlotCountForWidth(typeof window === "undefined" ? 0 : window.innerWidth),
  );
  useEffect(() => {
    const updateSlotCount = () => setTodaysDealSlotCount(dealSlotCountForWidth(window.innerWidth));
    window.addEventListener("resize", updateSlotCount);
    updateSlotCount();
    return () => window.removeEventListener("resize", updateSlotCount);
  }, []);

  // Fill the visible slots with boosted listings first, then eligible regular products.
  const todaysDeals = useMemo(
    () =>
      selectTodaysDealSlots(allListings, {
        slotCount: todaysDealSlotCount,
        activeCategory,
        activeCountry: isAdmin ? null : activeCountry,
        skipCountryFilter: isAdmin,
      }),
    [allListings, activeCategory, activeCountry, isAdmin, todaysDealSlotCount],
  );
  const recordedBoostImpressionsRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    // Impression accounting is tied to a paid booster card entering the
    // server-ordered Home feed, not to a client-side random placement.
    for (const group of promaxGroups) {
      if (group.key !== "booster_vip" && group.key !== "booster_ordinary") continue;
      for (const listing of group.listings) {
        if (recordedBoostImpressionsRef.current.has(listing.id)) continue;
        recordedBoostImpressionsRef.current.add(listing.id);
        void fetch(`/api/listings/${listing.id}/impression`, { method: "POST" }).catch(() => {
          recordedBoostImpressionsRef.current.delete(listing.id);
        });
      }
    }
  }, [promaxGroups]);

  // ── Load persisted locationMode when user is ready ──
  useEffect(() => {
    if (!user?.id) {
      if (shoppingCity) setDetectedCity(shoppingCity);
      return;
    }
    setLocationModeState(loadLocationMode(user.id));
    // Seed detectedCity from cached position if available
    const cached = loadCachedPosition(user.id);
    if (cached?.city) setDetectedCity(cached.city);
  }, [user?.id, shoppingCity]);

  // ── Persist mode helper ──
  const setLocationMode = useCallback((mode: LocationMode) => {
    setLocationModeState(mode);
    saveLocationMode(user?.id, mode);
  }, [user?.id]);

  // ── Core location detection ──
  const detectAndUpdateLocation = useCallback(async (force = false) => {
    if (!navigator.geolocation || !user?.id) return;
    if (detectingRef.current) return;

    const cached = loadCachedPosition(user.id);

    // Skip if recent enough (< 5 min) and not forced
    if (!force && cached && Date.now() - cached.timestamp < 5 * 60 * 1000) return;

    detectingRef.current = true;
    setGpsDetecting(true);

    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, {
          enableHighAccuracy: false,
          timeout: 10_000,
          maximumAge: 300_000,
        })
      );

      const { latitude: lat, longitude: lng } = pos.coords;

      // Distance threshold: only update server if moved > 5 km
      let movedEnough = !cached;
      if (cached) {
        const distKm = haversineKm(cached.lat, cached.lng, lat, lng);
        movedEnough = distKm > 5;
      }

      // Always reverse-geocode to check city change even if not moved far
      const geo = await reverseGeocode(lat, lng);
      const rawCity = geo.city;
      const city = rawCity
        ? (matchCityToKnownList(rawCity, activeCountry ?? null) ?? rawCity)
        : cached?.city ?? "";

      const cityChanged = city !== cached?.city;

      if (movedEnough || cityChanged || !cached) {
        // Persist ONLY the raw GPS coordinates (used for distance-based
        // "nearby" browsing). We deliberately DO NOT write `location`/`state`
        // here: `users.location` is the seller's pickup / business address that
        // the user sets manually, and the delivery pickup is derived from it.
        // Silently overwriting it with the phone's current city broke delivery
        // for sellers who travel — the pickup showed wherever the phone was
        // instead of the real business address the seller entered.
        await apiFetch("/api/me/location", {
          method: "PATCH",
          body: JSON.stringify({
            latitude: lat,
            longitude: lng,
          }),
        });

        // Refresh user so feed queries (keyed on user.location) re-run
        await refreshUser?.();

        // Invalidate the server-owned feed for immediate refresh
        queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
      }

      saveCachedPosition(user.id, { lat, lng, city, timestamp: Date.now() });
      if (city) setDetectedCity(city);

    } catch {
      // GPS denied or unavailable — fail silently
    } finally {
      detectingRef.current = false;
      setGpsDetecting(false);
    }
  }, [user?.id, activeCountry, refreshUser, queryClient]);

  // ── Auto-detect on mount (if permission already granted) ──
  useEffect(() => {
    if (!user?.id || locationMode !== "auto") return;
    if (!navigator.geolocation) return;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then(p => { if (p.state === "granted") detectAndUpdateLocation(); })
        .catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // ── Re-check on tab focus if > 5 min since last check ──
  useEffect(() => {
    const onVisible = () => {
      if (locationMode !== "auto") return;
      const cached = user?.id ? loadCachedPosition(user.id) : null;
      if (!cached || Date.now() - cached.timestamp > 5 * 60 * 1000) {
        detectAndUpdateLocation();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [locationMode, detectAndUpdateLocation, user?.id]);

  // ── Periodic check every 10 minutes in auto mode ──
  useEffect(() => {
    if (locationMode !== "auto") return;
    const interval = setInterval(() => detectAndUpdateLocation(), 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [locationMode, detectAndUpdateLocation]);

  // ── IntersectionObserver: auto-fetch next page when sentinel enters viewport ──
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // ── Manual city selection ──
  const handleManualCitySelect = useCallback(async (city: string) => {
    setShowCityPicker(false);
    setDetectedCity(city);
    setLocationMode("manual");
    if (!user?.id) {
      setGuestCity(city);
      queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
      return;
    }
    try {
      await apiFetch("/api/me/location", {
        method: "PATCH",
        body: JSON.stringify({ location: city }),
      });
      await refreshUser?.();
      queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
    } catch {}
  }, [setLocationMode, refreshUser, queryClient, user?.id, setGuestCity]);

  // ── Switch back to auto GPS mode ──
  const switchToAutoMode = useCallback(() => {
    setLocationMode("auto");
    detectAndUpdateLocation(true);
  }, [setLocationMode, detectAndUpdateLocation]);

  const handleCategoryClick = (slug: string) => {
    setActiveCategory(prev => (prev === slug ? null : slug));
  };

  const userCountry = activeCountry;
  const countryFlag = userCountry ? COUNTRY_FLAGS[userCountry] : null;
  // Browse zone for city filters (product feed). Country prefs live in Settings → Country & Region.
  const displayCity = detectedCity ?? user?.location ?? shoppingCity ?? null;
  const needsGuestCountry = !user && !isAdmin && !activeCountry;

  useEffect(() => {
    const openPicker = () => {
      if (!isAdmin) setShowCityPicker(true);
    };
    window.addEventListener("flexa:open-delivery-picker", openPicker);
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("setDelivery") === "1") {
        openPicker();
        sp.delete("setDelivery");
        const next = sp.toString();
        window.history.replaceState(null, "", next ? `/?${next}` : "/");
      }
    } catch {
      /* ignore */
    }
    return () => window.removeEventListener("flexa:open-delivery-picker", openPicker);
  }, [isAdmin]);

  return (
    <div className="mx-auto w-full fm-home-amazon fm-home-alibaba" data-home-alibaba="true" style={{ maxWidth: 1440 }}>
      {/* Mobile search is in Layout header chrome so it stays fixed while scrolling. */}

      <div className="px-2.5 py-2 space-y-2.5 md:px-4 md:py-4 md:space-y-5">

        {/* Brand H1 — desktop/SEO; mobile stays compact for category visibility */}
        <header className="hidden md:block pt-1 pb-0.5">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground">
            {t("seo.homeHeading", { defaultValue: SEO_BRAND_NAME })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
            {t("seo.homeHeadingSupport")}
          </p>
        </header>
        <h1 className="sr-only md:hidden">{t("seo.homeHeading", { defaultValue: SEO_BRAND_NAME })}</h1>

        {/* === ADMIN VIEW — desktop ops only; mobile uses drawer / Settings admin menu === */}
        {isAdmin && canSelectAll && (
          <div className="hidden md:block bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 rounded-xl px-4 py-3 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-violet-500 shrink-0" />
              <span className="text-sm font-semibold text-foreground">
                {t("home.adminView", "Admin View")}
              </span>
              <span className="text-xs text-muted-foreground flex-1 truncate">
                — {adminCountry
                  ? `${COUNTRY_FLAGS[adminCountry] ?? ""} ${adminCountry}`
                  : t("home.allCountriesDesc", "All Countries")}
              </span>
              {isMultiCountryAdmin && (
                <span className="text-xs bg-violet-200 dark:bg-violet-800 text-violet-700 dark:text-violet-300 px-2 py-0.5 rounded-full font-medium">
                  {adminScopeCountriesList.length} {t("home.countries", "pays")}
                </span>
              )}
            </div>
            <MobileSelect
              value={adminCountry ?? "all"}
              onValueChange={v => setAdminCountry(v === "all" ? null : v)}
              placeholder={`🌍 ${t("home.allCountriesDesc", "All Countries")}`}
              options={[
                { value: "all", label: `🌍 ${t("home.allCountriesDesc", "All Countries")}` },
                ...pickerCountries.map(c => ({ value: c, label: `${COUNTRY_FLAGS[c] ?? ""} ${c}` })),
              ]}
              className="h-9 w-full text-sm"
              data-testid={isMultiCountryAdmin ? "select-admin-country-scoped" : "select-admin-country"}
            />
          </div>
        )}
        {isAdmin && !canSelectAll && (
          <div className="hidden md:block bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-violet-500 shrink-0" />
              <span className="text-sm font-semibold text-foreground">
                {t("home.adminView", "Admin View")}
              </span>
              <span className="text-xs text-muted-foreground flex-1 truncate">
                — {scopeLock
                  ? `${COUNTRY_FLAGS[scopeLock] ?? ""} ${scopeLock}`
                  : t("home.allCountriesDesc", "All Countries")}
              </span>
              <span className="text-xs bg-violet-200 dark:bg-violet-800 text-violet-700 dark:text-violet-300 px-2 py-0.5 rounded-full font-medium">
                {t("home.locked", "Locked")}
              </span>
            </div>
          </div>
        )}

        {/* Mobile Sell for staff (Admin View card removed from home) */}
        {isAdmin && (
          <div className="md:hidden flex justify-end">
            <Link
              href="/sell"
              className="inline-flex items-center gap-1 rounded-full bg-[hsl(152,65%,18%)] text-white px-3 py-2 min-h-10 text-xs font-bold"
              data-testid="home-sell-chip-admin"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t("nav.sell", { defaultValue: "Sell" })}
            </Link>
          </div>
        )}

        {/* === NO COUNTRY → BLOCKING overlay with inline country picker === */}
        {((user && !isAdmin && !user.country) || needsGuestCountry) && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-4 pb-6 sm:pb-0">
            <div className="w-full max-w-sm bg-background rounded-2xl shadow-2xl p-6 space-y-5">
              <div className="flex items-center gap-3">
                <span className="text-3xl">🌍</span>
                <div>
                  <p className="text-base font-bold text-foreground">
                    {t("home.selectCountryTitle", "Choose your country")}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t("home.selectCountryDesc", "Select a shopping country to see products available near you.")}
                  </p>
                </div>
              </div>

              <div className="space-y-2 max-h-[50vh] overflow-y-auto">
                {SUPPORTED_COUNTRIES.map(c => (
                  <button
                    key={c}
                    type="button"
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-muted/60 active:scale-[0.98] transition-all text-left"
                    onClick={async () => {
                      if (!user) {
                        setGuestCountry(c);
                        queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
                        queryClient.invalidateQueries({ predicate: (q) => {
                          const key = String(q.queryKey?.[0] ?? "");
                          return key.includes("/api/listings") || key.includes("/api/videos");
                        }});
                        return;
                      }
                      try {
                        await apiFetch("/api/me/country", {
                          method: "PATCH",
                          body: JSON.stringify({ country: c }),
                        });
                      } catch {}
                      await refreshUser?.();
                      queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
                      queryClient.invalidateQueries({ predicate: (q) => {
                        const key = String(q.queryKey?.[0] ?? "");
                        return key.includes("/api/listings") || key.includes("/api/videos");
                      }});
                    }}
                  >
                    <span className="text-2xl">{COUNTRY_FLAGS[c]}</span>
                    <span className="text-sm font-semibold text-foreground">{c}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* === LOCATION (compact mobile + full desktop GPS/city tools) === */}
        {!isAdmin && activeCountry && (user || guestLocation) && (
          <div className="space-y-2">
            {/* Mobile: flag + country + chevron, plus compact Sell */}
            <div className="md:hidden flex items-center gap-2">
              <button
                type="button"
                className="flex-1 min-w-0 flex items-center gap-2 rounded-full border border-primary/20 bg-primary/8 px-3 py-2 min-h-10 text-left"
                onClick={() => {
                  setShowCountryPicker((p) => !p);
                  setShowCityPicker(false);
                }}
                data-testid="button-open-country-picker"
                aria-label={t("home.changeCountry", { defaultValue: "Change country" })}
              >
                <span className="text-base shrink-0 leading-none">{countryFlag}</span>
                <span className="flex-1 min-w-0 text-sm font-semibold text-foreground truncate">
                  {displayCity || activeCountry}
                </span>
                <ChevronDown className={cn("h-4 w-4 text-primary shrink-0 transition-transform", showCountryPicker && "rotate-180")} />
              </button>
              <Link
                href={user ? "/sell" : "/auth/login"}
                className="inline-flex items-center gap-1 rounded-full bg-[hsl(152,65%,18%)] text-white px-3 py-2 min-h-10 text-xs font-bold shrink-0"
                data-testid="home-sell-chip"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {t("nav.sell", { defaultValue: "Sell" })}
              </Link>
            </div>

            {/* Desktop: full location banner */}
            <div className="hidden md:flex items-center justify-between bg-primary/8 border border-primary/15 rounded-xl px-4 py-2.5 gap-2">
              <button
                type="button"
                className="flex items-center gap-2 min-w-0 text-left rounded-lg hover:bg-primary/5 transition-colors -ml-1 pl-1 pr-2 py-0.5"
                onClick={() => {
                  setShowCountryPicker((p) => !p);
                  setShowCityPicker(false);
                }}
                data-testid="button-open-country-picker-desktop"
                aria-label={t("home.changeCountry", { defaultValue: "Change country" })}
              >
                <span className="text-xl shrink-0">{countryFlag}</span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {displayCity
                      ? t("home.showingInCity", { city: displayCity, defaultValue: `Showing listings in ${displayCity}` })
                      : t("home.showingInCountry", { country: activeCountry, defaultValue: `Showing listings in ${activeCountry}` })}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {gpsDetecting
                      ? t("home.detectingLocation", "Detecting your location…")
                      : locationMode === "auto"
                      ? hasGps
                        ? t("home.autoDetected", "📍 Auto-detected")
                        : t("home.autoGps", "📍 Auto GPS — tap refresh to detect")
                      : t("home.manuallySelected", "✎ Manually selected")}
                    <span className="text-primary font-medium"> · {t("home.tapToChangeCountry", { defaultValue: "Tap to change country" })}</span>
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1"
                  onClick={() => {
                    setShowCountryPicker((p) => !p);
                    setShowCityPicker(false);
                  }}
                  data-testid="button-change-country"
                >
                  <span className="text-sm leading-none">{countryFlag}</span>
                  {t("home.country", { defaultValue: "Country" })}
                </Button>
                {locationMode === "auto" ? (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-primary"
                      onClick={() => detectAndUpdateLocation(true)}
                      disabled={gpsDetecting}
                      title="Refresh my location"
                      data-testid="button-refresh-location"
                    >
                      <RefreshCw className={cn("h-3.5 w-3.5", gpsDetecting && "animate-spin")} />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1"
                      onClick={() => {
                        setShowCityPicker((p) => !p);
                        setShowCountryPicker(false);
                      }}
                      data-testid="button-open-city-picker"
                    >
                      <Pencil className="h-3 w-3" />
                      Manual
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1"
                      onClick={switchToAutoMode}
                      disabled={gpsDetecting}
                      data-testid="button-switch-auto"
                    >
                      <Navigation className="h-3 w-3" />
                      Auto GPS
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => {
                        setShowCityPicker((p) => !p);
                        setShowCountryPicker(false);
                      }}
                      data-testid="button-open-city-picker"
                    >
                      <ChevronDown className={cn("h-4 w-4 transition-transform", showCityPicker && "rotate-180")} />
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Country picker — Haiti, DR, and all supported markets */}
            {showCountryPicker && (
              <div
                className="rounded-xl border border-border bg-card p-2 space-y-1 max-h-[40vh] overflow-y-auto animate-in slide-in-from-top-1 duration-150"
                data-testid="home-country-picker"
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={cn(
                      "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors",
                      c === activeCountry ? "bg-primary/10 border border-primary/25" : "hover:bg-muted/60 border border-transparent",
                    )}
                    data-testid={`home-country-option-${c.replace(/\s+/g, "-").toLowerCase()}`}
                    onClick={async () => {
                      if (!user) {
                        setGuestCountry(c);
                      } else {
                        try {
                          await apiFetch("/api/me/country", {
                            method: "PATCH",
                            body: JSON.stringify({ country: c }),
                          });
                        } catch {}
                        await refreshUser?.();
                      }
                      setShowCountryPicker(false);
                      setShowCityPicker(false);
                      queryClient.invalidateQueries({ queryKey: ["listings-infinite"] });
                      queryClient.invalidateQueries({
                        predicate: (q) => {
                          const key = String(q.queryKey?.[0] ?? "");
                          return key.includes("/api/listings") || key.includes("/api/videos");
                        },
                      });
                    }}
                  >
                    <span className="text-xl">{COUNTRY_FLAGS[c]}</span>
                    <span className="text-sm font-semibold flex-1">{c}</span>
                    {c === activeCountry ? <CheckCircle2 className="h-4 w-4 text-primary shrink-0" /> : null}
                  </button>
                ))}
              </div>
            )}

            {/* Collapsible city picker — cities for the selected country only */}
            {showCityPicker && (
              <div className="flex items-center gap-2 px-1 animate-in slide-in-from-top-1 duration-150">
                <MobileSelect
                  value={displayCity ?? ""}
                  onValueChange={handleManualCitySelect}
                  placeholder="Select a city…"
                  options={citiesFor(activeCountry).map(c => ({ value: c, label: c }))}
                  className="h-9 text-sm flex-1"
                  data-testid="select-manual-city"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={() => setShowCityPicker(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        )}

        {/* === GEO SCOPE FILTER CHIPS === */}
        {!isAdmin && activeCountry && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-2.5 px-2.5 md:gap-2 md:-mx-4 md:px-4">
            {(["nearby", "city", "country"] as Scope[]).map(s => (
              <button
                key={s}
                onClick={() => {
                  // Nearby needs GPS — guests without coords browse country-wide instead
                  if (!user && s === "nearby") {
                    setScope("country");
                    return;
                  }
                  setScope(s);
                }}
                className={cn(
                  "flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all whitespace-nowrap md:gap-1.5 md:px-3 md:py-1.5 md:text-xs",
                  scope === s
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-foreground border-border hover:border-primary/50"
                )}
                data-testid={`button-scope-${s}`}
              >
                {s === "nearby" && <MapPin className="h-3 w-3" />}
                {t(`home.scope.${s}`, {
                  defaultValue:
                    s === "nearby" ? "Near You" : s === "city" ? "My City" : `In ${userCountry ?? "country"}`,
                })}
              </button>
            ))}
            {(feedPages?.pages?.[0] as any)?.expandedFromScope && (
              <span className="flex-shrink-0 self-center text-xs text-muted-foreground italic ml-1">
                {t("home.expandedScope", { defaultValue: "Expanded results" })}
              </span>
            )}
          </div>
        )}

        {/* Category explore: Shop by Category below is the single primary zone (no duplicate chip row). */}

        {/* === INTELLIGENT HERO CAROUSEL (official + eligible seller banners) === */}
        <HomeHeroCarousel
          country={userCountry || shoppingCountry || "Haiti"}
          onNavigate={(url) => setLocation(url)}
        />

        {/* === SHOP BY CATEGORY === */}
        {Array.isArray(categories) && categories.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-base font-bold text-foreground">
                {t("home.shopByCategory", { defaultValue: "Shop by Category" })}
              </h2>
              <Link
                href="/search"
                className="text-xs font-semibold text-[hsl(152,65%,28%)] flex items-center gap-0.5"
              >
                {t("buttons.seeAll")} <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-11" data-testid="shop-by-category">
              {categories.slice(0, 10).map((cat: Category) => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => handleCategoryClick(cat.slug)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg bg-muted/50 border border-border/80 p-1.5 active:scale-[0.98] transition",
                    activeCategory === cat.slug && "border-[#F97316] bg-orange-50 dark:bg-orange-950/20",
                  )}
                  data-testid={`link-shop-category-${cat.slug}`}
                >
                  <span className="text-xl leading-none">{cat.icon}</span>
                  <span className="text-[9px] font-semibold text-foreground text-center line-clamp-2 leading-tight">
                    {t(`categories.${cat.slug}`, { defaultValue: cat.name })}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* === FOR YOU — per-account search personalization near top of Home === */}
        {user && !isAdmin && personalizedListings.length > 0 && (
          <section data-testid="for-you-section" aria-label={t("home.forYou", { defaultValue: "For You" })}>
            <div className="flex items-center justify-between mb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Search className="h-4 w-4 text-primary" />
                  <h2 className="text-base font-bold text-foreground">
                    {t("home.forYou", { defaultValue: "For You" })}
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("home.basedOnSearchesDesc")}
                </p>
              </div>
              <button
                onClick={() => setLocation("/search")}
                className="flex items-center gap-0.5 text-xs text-primary font-semibold flex-shrink-0"
              >
                {t("buttons.seeAll")} <ChevronRight className="h-3 w-3" />
              </button>
            </div>
            {personalizedSearches.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-none mb-3">
                {personalizedSearches.map(term => (
                  <button
                    key={term}
                    onClick={() => setLocation(`/search?q=${encodeURIComponent(term)}`)}
                    className="flex-shrink-0 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold border border-primary/20 hover:bg-primary/20 transition-colors whitespace-nowrap"
                  >
                    {term}
                  </button>
                ))}
              </div>
            )}
            <div className="fm-home-grid" data-testid="for-you-grid">
              {personalizedListings.slice(0, 12).map((l, index) => {
                const imageUrl = (l.images?.find((img) => img && img.trim()) || "").trim();
                return (
                  <div key={`for-you-${l.id}`} className="min-w-0" data-for-you="true">
                    <HomeProductCard
                      imageUrl={imageUrl}
                      formattedPrice={formatPriceHome(l)}
                      title={l.title}
                      sponsored={!!l.isBoosted}
                      priority={index < 6}
                      onOpen={() => setLocation(`/listings/${l.id}`)}
                      testId={`card-listing-${l.id}`}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* === TODAY'S DEALS / PICKS — 3 mobile, 4 tablet, 5–6 desktop === */}
        {todaysDeals.slots.length > 0 && (
          <section
            className="rounded-xl border border-orange-300/70 bg-[#FBF6EC] dark:bg-orange-950/15 dark:border-orange-900/40 p-2 sm:p-3"
            data-testid="todays-deals-section"
            data-used-fallback={todaysDeals.usedFallback ? "true" : "false"}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground sm:text-base">
                {todaysDeals.useNeutralHeading
                  ? t("home.todaysPicks", { defaultValue: "Today's Picks" })
                  : t("home.todaysDeals", { defaultValue: "Today's Deals" })}
              </h2>
              {!todaysDeals.useNeutralHeading && (
                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-orange-600 dark:text-orange-300">
                  <span aria-hidden>⚡</span>
                  {t("home.boostedListings", { defaultValue: "Boosted listings" })}
                </span>
              )}
            </div>
            <div className="fm-home-grid fm-home-unified-promo-grid" data-testid="todays-deals-grid">
              {todaysDeals.slots.map((listing) => {
                const imageUrl = (listing.images?.find((img) => img && img.trim()) || "").trim();
                return (
                  <div key={`deal-${listing.id}`} className="min-w-0">
                    <HomeProductCard
                      imageUrl={imageUrl}
                      formattedPrice={formatPriceHome(listing)}
                      title={listing.title}
                      sponsored={!!listing.isBoosted}
                      onOpen={() => setLocation(`/listings/${listing.id}`)}
                      testId={`card-listing-${listing.id}`}
                    />
                  </div>
                );
              })}
            </div>
            <Link
              href="/search?boosted=true"
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-full border border-orange-400/80 bg-transparent px-3 py-2 text-[12px] font-bold text-orange-600 transition-colors hover:bg-orange-50 dark:border-orange-700 dark:text-orange-300 dark:hover:bg-orange-950/40"
              data-testid="view-all-boosted-listings"
            >
              {t("home.viewAllBoosted", { defaultValue: "View All Boosted Listings" })}
              <span aria-hidden>→</span>
            </Link>
          </section>
        )}

        {/* === HOME PROMO STRIP — max 3 videos in one row; fill empty cells with products === */}
        <VideoPromoSection
          countryFilter={isAdmin ? effectiveAdminCountry : (activeCountry ?? null)}
          onFillersChange={onPromoFillersChange}
          products={promoFillProducts}
          impressionsEnabled={
            !needsGuestCountry &&
            !(user && !isAdmin && !user.country) &&
            !!(isAdmin || activeCountry)
          }
        />

        {/* === FEATURED PRODUCTS (3-col mobile Alibaba density) — shared PROMAX order === */}
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground sm:text-base">
            {t("home.featuredProducts", { defaultValue: "Featured Products" })}
          </h2>
        </div>

        {/* === PROMAX GROUPS — server-owned hourly order; skip For You dupes above === */}
        {feedLoading ? (
          <div className="fm-home-grid" aria-hidden>
            {[...Array(12)].map((_, i) => (
              <Skeleton key={i} className="aspect-[3/4] rounded-none" />
            ))}
          </div>
        ) : (
          promaxGroups.some(group => group.listings.some((l) => !personalizedIds.has(l.id))) && (
            <div
              className="fm-home-grid"
              aria-label="Marketplace products"
              data-home-grid-cols="3"
            >
              {(() => {
                let aboveFoldIndex = 0;
                const fillerSet = new Set(promoFillerIds);
                return promaxGroups.flatMap(({ key, listings }) =>
                  listings
                    .filter((listing) => !personalizedIds.has(listing.id) && !fillerSet.has(listing.id))
                    .map((listing) => {
                      const priority = aboveFoldIndex < 6;
                      aboveFoldIndex += 1;
                      const imageUrl = (listing.images?.find((img) => img && img.trim()) || "").trim();
                      return (
                        <div key={listing.id} data-promax-group={key} className="min-w-0">
                          <HomeProductCard
                            imageUrl={imageUrl}
                            formattedPrice={formatPriceHome(listing)}
                            title={listing.title}
                            sponsored={!!listing.isBoosted}
                            priority={priority}
                            onOpen={() => setLocation(`/listings/${listing.id}`)}
                            testId={`card-listing-${listing.id}`}
                          />
                        </div>
                      );
                    }),
                );
              })()}
            </div>
          )
        )}

        {/* Infinite pagination stays in normal document flow; no reserved rows. */}
        <div ref={sentinelRef} className="h-px" />
        {isFetchingNextPage ? (
          <div className="flex items-center justify-center py-6 gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-sm">{t("home.loadingMore", { defaultValue: "Loading more…" })}</span>
          </div>
        ) : !hasNextPage && promaxGroups.some(group => group.listings.length > 0) ? (
          <div className="flex flex-col items-center py-8 gap-2">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10">
              <CheckCircle2 className="h-5 w-5 text-primary" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              {t("home.allCaughtUp", { defaultValue: "You're all caught up!" })}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("home.allCaughtUpDesc", { defaultValue: "Check back later for new listings." })}
            </p>
          </div>
        ) : promaxGroups.every(group => group.listings.length === 0) && !feedLoading ? (
            <div className="text-center py-16 bg-muted/30 border border-border rounded-2xl">
              <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-semibold text-foreground">{t("home.noListings")}</p>
              <p className="text-sm text-muted-foreground mt-1 mb-4">{t("home.noListingsDesc")}</p>
              <Button onClick={() => setLocation("/sell")} data-testid="button-start-selling">
                {t("nav.sell")}
              </Button>
            </div>
        ) : null}

        {/* === SELL CTA CARD === */}
        {!user && (
          <div className="rounded-2xl bg-gradient-to-r from-primary to-blue-400 text-white p-6 flex items-center justify-between">
            <div>
              <p className="font-bold text-lg">{t("home.sellCta")}</p>
              <p className="text-sm text-white/80">{t("home.sellCtaDesc")}</p>
            </div>
            <Button
              className="bg-white text-primary hover:bg-white/90 font-bold flex-shrink-0"
              onClick={() => setLocation("/sell")}
              data-testid="button-start-selling-cta"
            >
              {t("nav.sell")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
