import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Pressable as GesturePressable } from "react-native-gesture-handler";
import { LinearGradient } from "expo-linear-gradient";
import { Audio, Video, ResizeMode } from "expo-av";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchListing, getApiBase, type Listing } from "@/lib/api";
import { isDominicanListingCountry } from "@/lib/checkoutApi";
import { createOffer } from "@/lib/offersApi";
import {
  addFavorite,
  isFavorite,
  removeFavorite,
} from "@/lib/favoritesApi";
import { cleanListingImageUrls } from "@/lib/listingImages";
import {
  canStepGallery,
  clampGalleryIndex,
  stepGalleryIndex,
  thumbScrollOffset,
} from "@/lib/galleryNav";
import { resolveMediaUrl, toPlayableVideoUrl, toVideoPosterUrl } from "@/lib/mediaUrl";
import { createConversation } from "@/lib/chatApi";
import colors from "@/constants/colors";
import { formatMoney } from "@/lib/orderUi";
import { ProductEngagementBar } from "@/components/listing/ProductEngagementBar";
import { EmeraldBenefitsStrip } from "@/components/listing/EmeraldBenefitsStrip";
import { deleteListing, setListingVisibility } from "@/lib/sellerListingsApi";
import { fetchSellerAnalytics, type SellerAnalytics } from "@/lib/sellerAnalyticsApi";
import { fetchBoostAnalytics, type BoostAnalyticsSummary } from "@/lib/boostApi";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { reportListing } from "@/lib/videosApi";
import { isContactOnlyListing } from "@/lib/contactOnly";

const THUMB_SIZE = 56;
const THUMB_GAP = 8;
const THUMB_STRIDE = THUMB_SIZE + THUMB_GAP;

type GalleryItem =
  | { type: "image"; uri: string }
  | { type: "video"; uri: string; poster?: string };

type OwnerStatsState = {
  sellerAnalytics: SellerAnalytics | null;
  boostAnalytics: BoostAnalyticsSummary | null;
};

function conditionLabel(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.replace(/_/g, " ").trim();
  if (!s) return null;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const DESC_COLLAPSE_LEN = 280;

function DescriptionBlock({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!text) {
    return <Text style={styles.sectionBodyText}>—</Text>;
  }
  const needsToggle = text.length > DESC_COLLAPSE_LEN;
  const shown = !needsToggle || expanded ? text : `${text.slice(0, DESC_COLLAPSE_LEN).trimEnd()}…`;
  return (
    <View>
      <Text style={styles.sectionBodyText}>{shown}</Text>
      {needsToggle ? (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          hitSlop={8}
          accessibilityRole="button"
          testID="pdp-description-toggle"
        >
          <Text style={styles.seeMore}>{expanded ? "See less" : "See more"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function clampInt(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function formatMoneyWithCurrency(price: number, currency?: string | null) {
  if (currency === "HTG")
    return `G ${price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (currency === "DOP")
    return `RD$ ${price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return formatMoney(price, currency ?? "USD");
}

function getStockStatus(listing: Listing | null) {
  const stock = listing?.stockQuantity == null ? null : Number(listing.stockQuantity);
  if (!listing) return { status: "unknown" as const, stock: null as number | null };
  if (listing.status === "sold" || (stock != null && stock <= 0)) {
    return { status: "out" as const, stock };
  }
  if (stock != null && stock <= 5) {
    return { status: "low" as const, stock };
  }
  if (listing.status === "available" || stock == null || stock > 0) {
    return { status: "in" as const, stock };
  }
  return { status: "unavailable" as const, stock };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<T>;
}

type SellerProfile = {
  id: number;
  name: string;
  avatar: string | null;
  rating: number;
  reviewCount: number;
  isVerified: boolean;
  totalSales?: number;
};

type SellerReviewRow = {
  id: number;
  reviewerId: number;
  reviewerName: string;
  reviewerAvatar: string | null;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  createdAt: string;
};

type ShippingReturnPolicy = {
  country: string;
  returnWindowDays: number;
  returnPolicy: string;
};

type DeliveryQuoteLocal = {
  carrier: string;
  type: "standard" | "express" | "economy";
  estimatedDays: [number, number];
  feeCents: number;
  feeUsd: number;
  currency: string;
  currencySymbol: string;
  trackingAvailable: boolean;
};

type ShippingQuoteInternational = {
  destinationCountry: string;
  weightKg: number;
  returnPolicy: string;
  returnWindowDays: number;
  options: Array<{
    carrierName: string;
    serviceLabel: string;
    priceUsd: number;
    estimatedDaysMin: number;
    estimatedDaysMax: number;
    trackingAvailable: boolean;
  }>;
};

function RatingDistributionBars({
  reviews,
  average,
}: {
  reviews: SellerReviewRow[];
  average: number;
}) {
  const counts = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of reviews) map.set(r.rating, (map.get(r.rating) ?? 0) + 1);
    return map;
  }, [reviews]);

  const total = reviews.length || 0;
  const max = Math.max(1, ...[1, 2, 3, 4, 5].map((s) => counts.get(s) ?? 0));

  return (
    <View style={styles.distWrap}>
      <View style={styles.distHeader}>
        <Feather name="star" size={16} color="#FBBF24" />
        <Text style={styles.distAvgText}>{average.toFixed(1)} / 5</Text>
      </View>
      <View style={{ height: 8 }} />
      {[5, 4, 3, 2, 1].map((s) => {
        const c = counts.get(s) ?? 0;
        const pct = total ? (c / total) * 100 : 0;
        const barW = `${(c / max) * 100}%`;
        return (
          <View key={s} style={styles.distRow}>
            <Text style={styles.distStarTxt}>{s}</Text>
            <View style={styles.distBarBg}>
              <View style={[styles.distBarFill, { width: barW as any }]} />
            </View>
            <Text style={styles.distPctTxt}>{Math.round(pct)}%</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function PremiumListingDetail() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const listingId = id ? Number(id) : null;

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { token, user } = useAuth();
  const { country, isReady: marketReady } = useMarketplace();
  const { addItem, isInCart, totalUnits } = useCart();
  const { t } = useLanguage();

  const mainHeight = Math.min(winH * 0.48, 460);

  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [imageIndex, setImageIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [favorited, setFavorited] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [purchaseBusy, setPurchaseBusy] = useState(false);
  const [messageBusy, setMessageBusy] = useState(false);
  const [boostMenuOpen, setBoostMenuOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [ownerActionBusy, setOwnerActionBusy] = useState<null | "hide" | "delete">(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [statsLoading, setStatsLoading] = useState(false);
  const [ownerStats, setOwnerStats] = useState<OwnerStatsState>({
    sellerAnalytics: null,
    boostAnalytics: null,
  });

  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [sellerReviews, setSellerReviews] = useState<SellerReviewRow[] | null>(null);
  const [shippingReturn, setShippingReturn] = useState<ShippingReturnPolicy | null>(null);
  const [shippingOptions, setShippingOptions] = useState<
    Array<{ title: string; days: [number, number]; priceLabel: string }>
  >([]);
  const [similar, setSimilar] = useState<Listing[]>([]);

  const [tab, setTab] = useState<"details" | "reviews" | "similar">("details");
  const [openShip, setOpenShip] = useState(false);
  const [openReturns, setOpenReturns] = useState(false);
  const [openReviewsPreview, setOpenReviewsPreview] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState("");
  const [offerMessage, setOfferMessage] = useState("");
  const [offerBusy, setOfferBusy] = useState(false);

  // Fullscreen media viewer (images + product video with poster).
  const [fullscreen, setFullscreen] = useState(false);
  const [galleryVideoPlaying, setGalleryVideoPlaying] = useState(false);
  const [galleryVideoMuted, setGalleryVideoMuted] = useState(false);
  const [galleryVideoLoading, setGalleryVideoLoading] = useState(false);
  const [galleryVideoError, setGalleryVideoError] = useState(false);
  const [galleryVideoPositionMs, setGalleryVideoPositionMs] = useState(0);
  const [galleryVideoDurationMs, setGalleryVideoDurationMs] = useState(0);
  const galleryVideoRef = useRef<Video>(null);
  const fullscreenVideoRef = useRef<Video>(null);
  /** User asked to play — keep shouldPlay true through buffering (status.isPlaying=false). */
  const userWantsVideoPlaybackRef = useRef(false);
  const galleryRef = useRef<ScrollView>(null);
  const thumbRailRef = useRef<ScrollView>(null);
  /** Measured pager width — do not assume winW (safe-area / layout lag broke scrollTo). */
  const [pagerWidth, setPagerWidth] = useState(winW);
  const pagerWidthRef = useRef(winW);
  const imageIndexRef = useRef(0);
  /** When true, next imageIndex change came from the pager — skip programmatic scrollTo. */
  const skipGalleryScrollSync = useRef(false);

  const media: GalleryItem[] = useMemo(() => {
    if (!listing) return [];
    const items: GalleryItem[] = [];
    const images = cleanListingImageUrls(listing.images ?? []);
    // Images first so the primary frame always has a photo; promo video follows.
    for (const uri of images) {
      items.push({ type: "image", uri });
    }
    const poster =
      toVideoPosterUrl(listing.listingVideoUrl) ||
      resolveMediaUrl(images[0]) ||
      images[0];
    // Product listing video (optional, subscription) — not a paid Boost promo.
    // Keep photos first so the primary product photo remains the default cover.
    // expo-av needs an absolute video-stream URL (wasabi-image relative paths black-screen).
    const productVideo = listing.listingVideoUrl
      ? toPlayableVideoUrl(listing.listingVideoUrl)
      : null;
    if (productVideo) items.push({ type: "video", uri: productVideo, poster });
    return items;
  }, [listing]);

  // Keep index in range when listing / media list changes (avoids empty black frame).
  useEffect(() => {
    const next = clampGalleryIndex(imageIndex, media.length);
    if (next !== imageIndex) setImageIndex(next);
  }, [media.length, imageIndex]);

  // Pause product video when swiping to photos (photos stay available alongside video).
  useEffect(() => {
    const current = media[imageIndex];
    if (current?.type === "video") return;
    userWantsVideoPlaybackRef.current = false;
    setGalleryVideoPlaying(false);
    setGalleryVideoLoading(false);
    void galleryVideoRef.current?.pauseAsync().catch(() => {});
    void fullscreenVideoRef.current?.pauseAsync().catch(() => {});
  }, [imageIndex, media]);

  // Stop playback when the screen blurs, the app backgrounds, or this page unmounts.
  useEffect(() => {
    const pauseAll = () => {
      userWantsVideoPlaybackRef.current = false;
      setGalleryVideoPlaying(false);
      setGalleryVideoLoading(false);
      void galleryVideoRef.current?.pauseAsync().catch(() => {});
      void fullscreenVideoRef.current?.pauseAsync().catch(() => {});
    };
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") return;
      pauseAll();
    });
    return () => {
      sub.remove();
      pauseAll();
    };
  }, []);

  const playGalleryVideoWithSound = useCallback(async () => {
    // Drive shouldPlay immediately so expo-av starts even if the ref is briefly null
    // (common right after swiping onto the video page).
    userWantsVideoPlaybackRef.current = true;
    setGalleryVideoError(false);
    setGalleryVideoMuted(false);
    setGalleryVideoPlaying(true);
    setGalleryVideoLoading(true);
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
    } catch {
      /* ignore */
    }
    const player = fullscreen ? fullscreenVideoRef.current : galleryVideoRef.current;
    if (!player) {
      // shouldPlay={true} will start once Video mounts / ref attaches.
      setGalleryVideoLoading(false);
      return;
    }
    try {
      const st = await player.getStatusAsync();
      if (!st.isLoaded) {
        const uri = media[imageIndex]?.type === "video" ? media[imageIndex].uri : null;
        if (uri) {
          await player.loadAsync({ uri }, { shouldPlay: true, isMuted: false }, false);
        }
      }
      await player.setIsMutedAsync(false);
      await player.playAsync();
      setGalleryVideoPlaying(true);
    } catch {
      if (userWantsVideoPlaybackRef.current) {
        setGalleryVideoError(true);
        setGalleryVideoPlaying(false);
        userWantsVideoPlaybackRef.current = false;
      }
    } finally {
      setGalleryVideoLoading(false);
    }
  }, [fullscreen, imageIndex, media]);

  // If the user tapped Play before the Video ref existed, start once it mounts.
  useEffect(() => {
    if (!galleryVideoPlaying || !userWantsVideoPlaybackRef.current) return;
    const current = media[imageIndex];
    if (current?.type !== "video") return;
    const player = fullscreen ? fullscreenVideoRef.current : galleryVideoRef.current;
    if (!player) return;
    let cancelled = false;
    (async () => {
      try {
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
        const st = await player.getStatusAsync();
        if (cancelled) return;
        if (st.isLoaded && st.isPlaying) return;
        await player.setIsMutedAsync(false);
        await player.playAsync();
      } catch {
        /* onError / status handler will surface retry */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [galleryVideoPlaying, fullscreen, imageIndex, media]);

  const toggleGalleryVideoPlayback = useCallback(async () => {
    const player = fullscreen ? fullscreenVideoRef.current : galleryVideoRef.current;
    if (player) {
      try {
        const st = await player.getStatusAsync();
        if (st.isLoaded && st.isPlaying) {
          userWantsVideoPlaybackRef.current = false;
          await player.pauseAsync();
          setGalleryVideoPlaying(false);
          return;
        }
      } catch {
        /* fall through to play */
      }
    } else if (galleryVideoPlaying && userWantsVideoPlaybackRef.current) {
      // Second tap while waiting for mount → cancel intent.
      userWantsVideoPlaybackRef.current = false;
      setGalleryVideoPlaying(false);
      return;
    }
    await playGalleryVideoWithSound();
  }, [fullscreen, galleryVideoPlaying, playGalleryVideoWithSound]);

  const toggleGalleryVideoMute = useCallback(async () => {
    const next = !galleryVideoMuted;
    setGalleryVideoMuted(next);
    const player = fullscreen ? fullscreenVideoRef.current : galleryVideoRef.current;
    try {
      await player?.setIsMutedAsync(next);
    } catch {
      /* ignore */
    }
  }, [fullscreen, galleryVideoMuted]);

  const formatVideoClock = (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0) return "0:00";
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const onGalleryVideoStatus = useCallback((st: {
    isLoaded: boolean;
    isPlaying?: boolean;
    isBuffering?: boolean;
    positionMillis?: number;
    durationMillis?: number;
    error?: string;
  }) => {
    if (!st.isLoaded) {
      if (st.error) {
        setGalleryVideoError(true);
        setGalleryVideoPlaying(false);
        setGalleryVideoLoading(false);
        userWantsVideoPlaybackRef.current = false;
      }
      return;
    }
    // Never clear playing while the user still wants playback (buffering flaps isPlaying).
    if (st.isPlaying) {
      setGalleryVideoPlaying(true);
    } else if (!userWantsVideoPlaybackRef.current) {
      setGalleryVideoPlaying(false);
    }
    setGalleryVideoLoading(!!st.isBuffering && !st.isPlaying);
    if (typeof st.positionMillis === "number") setGalleryVideoPositionMs(st.positionMillis);
    if (typeof st.durationMillis === "number") setGalleryVideoDurationMs(st.durationMillis);
  }, []);

  // Prefetch neighbors so next/prev in lightbox rarely flashes black.
  useEffect(() => {
    if (!media.length) return;
    const neighbors = [
      media[imageIndex],
      media[clampGalleryIndex(imageIndex + 1, media.length)],
      media[clampGalleryIndex(imageIndex - 1, media.length)],
    ];
    const uris = neighbors
      .filter(Boolean)
      .map((item) => (item!.type === "image" ? item!.uri : item!.poster || item!.uri))
      .filter(Boolean);
    void Image.prefetch(uris);
  }, [media, imageIndex]);

  const current = media[imageIndex] ?? null;
  const canGoPrev = canStepGallery(imageIndex, -1, media.length);
  const canGoNext = canStepGallery(imageIndex, 1, media.length);
  imageIndexRef.current = imageIndex;

  const scrollGalleryTo = useCallback(
    (index: number, animated: boolean) => {
      const w = Math.max(1, pagerWidthRef.current || pagerWidth || winW);
      galleryRef.current?.scrollTo({ x: index * w, y: 0, animated });
      thumbRailRef.current?.scrollTo({
        x: thumbScrollOffset(index, THUMB_STRIDE, winW),
        animated,
      });
    },
    [pagerWidth, winW],
  );

  const goToImage = useCallback(
    (nextIndex: number, opts?: { fromPager?: boolean }) => {
      if (!media.length) return;
      const next = clampGalleryIndex(nextIndex, media.length);
      if (next === imageIndexRef.current && opts?.fromPager) return;
      imageIndexRef.current = next;
      if (opts?.fromPager) {
        skipGalleryScrollSync.current = true;
        setImageIndex(next);
        return;
      }
      // Arrows / thumbs: update index and scroll immediately (do not wait on useEffect).
      skipGalleryScrollSync.current = true;
      setImageIndex(next);
      scrollGalleryTo(next, true);
    },
    [media.length, scrollGalleryTo],
  );

  const stepGallery = useCallback(
    (delta: number) => {
      if (media.length <= 1) return;
      const next = stepGalleryIndex(imageIndexRef.current, delta, media.length);
      if (next === imageIndexRef.current) return;
      goToImage(next);
    },
    [media.length, goToImage],
  );

  // Keep thumbs / pager synced when index changes from clamp or external paths.
  useEffect(() => {
    if (!media.length) return;
    if (skipGalleryScrollSync.current) {
      skipGalleryScrollSync.current = false;
      // Still sync thumb rail when pager reported the page.
      thumbRailRef.current?.scrollTo({
        x: thumbScrollOffset(imageIndex, THUMB_STRIDE, winW),
        animated: true,
      });
      return;
    }
    scrollGalleryTo(imageIndex, true);
  }, [imageIndex, media.length, scrollGalleryTo, winW]);

  const listingStock = listing?.stockQuantity == null ? null : Number(listing.stockQuantity);
  const maxQty = useMemo(() => {
    const max = listingStock != null ? Math.max(1, Math.min(30, listingStock)) : 30;
    return max;
  }, [listingStock]);
  const soldOut = listing?.status === "sold" || (listingStock != null && listingStock <= 0);
  const isOwnListing = Boolean(listing?.isOwner ?? (!!user?.id && !!listing?.sellerId && user.id === listing.sellerId));
  const unitPrice = Number(listing?.price ?? 0);
  const money = useMemo(
    () => formatMoneyWithCurrency(unitPrice, listing?.currency ?? "USD"),
    [listing?.currency, unitPrice],
  );
  const lineTotalMoney = useMemo(
    () => formatMoneyWithCurrency(unitPrice * Math.max(1, qty), listing?.currency ?? "USD"),
    [listing?.currency, unitPrice, qty],
  );
  const listingCountry = listing?.country ?? country ?? user?.country ?? "Haiti";
  const listingIdSafe = listingId ?? 0;
  const inCart = listingId != null ? isInCart(listingId) : false;
  const availability = getStockStatus(listing);

  useEffect(() => {
    if (!listingId || !marketReady) return;
    const controller = new AbortController();
    let timedOut = false;
    let cancelled = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20_000);
    setLoading(true);
    setError(null);
    setImageIndex(0);
    setQty(1);
    (async () => {
      try {
        const countryParam = country || user?.country || "Haiti";
        const data = await fetchListing(listingId, {
          token,
          country: countryParam,
          signal: controller.signal,
        });
        if (cancelled) return;
        setListing(data);
        if (token) {
          const liked = await isFavorite(listingId, { token }).catch(() => false);
          if (!cancelled) setFavorited(liked);
        } else {
          setFavorited(false);
        }
      } catch (e) {
        if (cancelled && !timedOut) return;
        const msg = e instanceof Error ? e.message : "Could not load listing";
        setError(
          timedOut
            ? "Product details took too long to load. Check your connection and try again."
            : /country|required/i.test(msg)
              ? "Select a marketplace country to view this product, then try again."
              : /not found/i.test(msg)
                ? "This product is unavailable or was removed."
                : msg,
        );
      } finally {
        clearTimeout(timeout);
        if (!cancelled || timedOut) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [listingId, marketReady, token, country, user?.country]);

  const loadSellerAndExtras = useCallback(async () => {
    if (!listing || !listing.sellerId) return;
    try {
      const sellerId = listing.sellerId!;
      const countryForShipping = country || user?.country || listing.country || "Haiti";

      const weightLbs = Number((listing as any).weightLbs ?? 1);
      const weightKg = weightLbs / 2.20462;

      const [sellerRes, reviewsRes, returnRes] = await Promise.all([
        fetchJson<SellerProfile>(`${getApiBase()}/users/${sellerId}`),
        fetchJson<SellerReviewRow[]>(`${getApiBase()}/users/${sellerId}/reviews`),
        fetchJson<ShippingReturnPolicy>(
          `${getApiBase()}/shipping/return-policy?country=${encodeURIComponent(countryForShipping)}`
        ),
      ]);

      setSeller(sellerRes);
      setSellerReviews(reviewsRes);
      setShippingReturn(returnRes);

      // Similar listings (same category/subcategory).
      const qs = new URLSearchParams({
        country: countryForShipping,
        page: "1",
        limit: "6",
      });
      if (listing.categorySlug) qs.set("category", listing.categorySlug);
      const subSlug = (listing as any).subcategorySlug;
      if (subSlug) qs.set("subcategory", String(subSlug));
      const simRes = await fetch(`${getApiBase()}/listings?${qs.toString()}`);
      if (simRes.ok) {
        const data = await simRes.json();
        const rows = (data?.listings ?? data) as Listing[];
        setSimilar(rows.filter((x) => Number(x.id) !== Number(listing.id)));
      }

      // Shipping options
      if (["Haiti", "Dominican Republic"].includes(countryForShipping)) {
        const res = await fetch(`${getApiBase()}/delivery/local-quote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ country: countryForShipping, weightKg }),
        });
        if (res.ok) {
          const data = await res.json();
          const options: DeliveryQuoteLocal[] = data.options ?? [];
          setShippingOptions(
            options.slice(0, 2).map((opt) => ({
              title: opt.type === "express" ? "Express" : "Standard",
              days: opt.estimatedDays,
              priceLabel: `${opt.currencySymbol}${(opt.feeCents / 100).toLocaleString(undefined, {
                maximumFractionDigits: 0,
              })}`,
            })),
          );
        }
      } else {
        const res = await fetch(`${getApiBase()}/shipping/quote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destinationCountry: countryForShipping,
            weightKg,
            itemValueUsd: Number(listing.price) ?? 0,
          }),
        });
        if (res.ok) {
          const data = await res.json() as ShippingQuoteInternational;
          setShippingOptions(
            (data.options ?? []).slice(0, 2).map((o) => ({
              title: o.serviceLabel,
              days: [o.estimatedDaysMin, o.estimatedDaysMax],
              priceLabel: `$${o.priceUsd.toFixed(0)}`,
            })),
          );
        }
      }
    } catch (e) {
      if (__DEV__) console.warn("[pdp extras]", e);
    }
  }, [listing, country, user?.country]);

  useEffect(() => {
    if (!listing) return;
    void loadSellerAndExtras();
  }, [listing, loadSellerAndExtras]);

  useEffect(() => {
    setQty((q) => clampInt(q, 1, maxQty));
  }, [maxQty]);

  const onToggleFavorite = async () => {
    if (!listingId) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    if (favBusy) return;
    setFavBusy(true);
    try {
      if (favorited) {
        await removeFavorite(listingId, { token });
        setFavorited(false);
      } else {
        await addFavorite(listingId, { token });
        setFavorited(true);
      }
    } catch (e) {
      Alert.alert("Favorites", e instanceof Error ? e.message : "Could not update favorites");
    } finally {
      setFavBusy(false);
    }
  };

  const onShare = async () => {
    if (!listingId || !listing) return;
    const url = `https://flexamarket.com/listing/${listingId}`;
    try {
      await Share.share({
        title: listing.title,
        message: `${listing.title} — ${money}\n${url}`,
        url,
      });
    } catch {
      // dismissed
    }
  };

  const requireAuthForSafety = () => {
    if (!token) {
      Alert.alert("Sign in required", "Sign in to report or block.", [
        { text: "Cancel", style: "cancel" },
        { text: "Sign in", onPress: () => router.push("/auth/login" as any) },
      ]);
      return false;
    }
    return true;
  };

  const onReportListing = () => {
    if (!listing?.id || isOwnListing) return;
    if (!requireAuthForSafety()) return;
    Alert.alert("Report listing", "Why are you reporting this listing?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Inappropriate",
        onPress: () =>
          void reportListing(listing.id, "Inappropriate or abusive content", { token: token! })
            .then(() => Alert.alert("Reported", "Thanks — our team will review this listing."))
            .catch((e: unknown) =>
              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
      {
        text: "Scam / fraud",
        onPress: () =>
          void reportListing(listing.id, "Suspected scam or fraud", { token: token! })
            .then(() => Alert.alert("Reported", "Thanks — our team will review this listing."))
            .catch((e: unknown) =>
              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
    ]);
  };

  const onReportSeller = () => {
    if (!listing?.sellerId || isOwnListing) return;
    if (!requireAuthForSafety()) return;
    Alert.alert("Report seller", "Report this seller to Flexa moderation?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Report",
        style: "destructive",
        onPress: () =>
          void reportContent(
            {
              targetType: "user",
              targetId: listing.sellerId!,
              reason: "Seller reported from listing PDP",
            },
            token!,
          )
            .then(() => Alert.alert("Reported", "Thanks — our team will review this seller."))
            .catch((e: unknown) =>
              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
    ]);
  };

  const onBlockSeller = () => {
    if (!listing?.sellerId || isOwnListing) return;
    if (!requireAuthForSafety()) return;
    Alert.alert(
      "Block user",
      "You will no longer see this seller’s listings or messages. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () =>
            void blockUser(listing.sellerId!, token!)
              .then(() => {
                Alert.alert("Blocked", "This user has been blocked.");
                if (router.canGoBack()) router.back();
                else router.replace("/(tabs)" as any);
              })
              .catch((e: unknown) =>
                Alert.alert("Block failed", e instanceof Error ? e.message : "Try again"),
              ),
        },
      ],
    );
  };

  const onMessageSeller = async () => {
    if (messageBusy) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    if (!listing?.sellerId || !listingId) {
      Alert.alert("Unavailable", "This listing cannot be messaged yet.");
      return;
    }
    if (isOwnListing) {
      Alert.alert("Your listing", "You cannot message yourself.");
      return;
    }
    setMessageBusy(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const conv = await createConversation(
        { listingId, sellerId: listing.sellerId },
        { token, signal: controller.signal },
      );
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      const timedOut = controller.signal.aborted;
      Alert.alert(
        "Chat",
        timedOut
          ? "Messaging took too long. Check your connection and try again."
          : e instanceof Error
            ? e.message
            : "Could not start conversation",
      );
    } finally {
      clearTimeout(timeout);
      setMessageBusy(false);
    }
  };

  const contactOnly = useMemo(
    () => isContactOnlyListing(listing),
    [listing],
  );

  const canPurchase =
    !!listing &&
    !!listingId &&
    listing.sellerId &&
    !isOwnListing &&
    !contactOnly &&
    !soldOut &&
    listing.status === "available";

  const onAddToCart = () => {
    if (!listing || !listingId) return;
    if (!canPurchase) return;
    if (purchaseBusy) return;
    if (inCart) {
      router.push("/cart");
      return;
    }
    setPurchaseBusy(true);
    try {
      addItem({
        listingId,
        title: listing.title,
        price: Number(listing.price),
        currency: listing.currency ?? "USD",
        image: listing.images?.[0] ?? null,
        country: listing.country ?? null,
        city: listing.city ?? listing.location ?? null,
        sellerId: listing.sellerId!,
        quantity: qty,
      });
      if (isDominicanListingCountry(listing.country)) {
        Alert.alert(
          "Added to cart",
          "Dominican Republic items must be checked out from Buy Now (seller shipping).",
        );
      }
    } finally {
      setTimeout(() => setPurchaseBusy(false), 550);
    }
  };

  const onBuyNow = () => {
    if (!listing || !listingId) return;
    if (!canPurchase) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    router.push({
      pathname: "/stripe-checkout",
      params: {
        listingId: String(listingId),
        quantity: String(Math.max(1, Math.floor(Number(qty) || 1))),
      },
    });
  };

  const onOpenOffer = () => {
    if (!listing || isOwnListing) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    setOfferAmount(String(Number(listing.price) || ""));
    setOfferMessage("");
    setOfferOpen(true);
  };

  const onSubmitOffer = async () => {
    if (!token || !listingId || !listing || offerBusy) return;
    const amount = Number(offerAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert(t("market_offerInvalid"), t("market_offerInvalidBody"));
      return;
    }
    setOfferBusy(true);
    try {
      await createOffer(
        {
          listingId,
          amount,
          message: offerMessage.trim() || undefined,
        },
        { token },
      );
      setOfferOpen(false);
      Alert.alert(t("listingOfferSent") || "Offer sent!", t("market_offerSentBody"));
    } catch (e) {
      Alert.alert(t("market_offerFailed"), e instanceof Error ? e.message : t("common_retry"));
    } finally {
      setOfferBusy(false);
    }
  };

  const onEditProduct = () => {
    if (!listingId) return;
    router.push(`/sell-edit/${listingId}`);
  };

  const onToggleVisibility = async () => {
    if (!token || !listingId || !listing) return;
    const makeVisible = listing.status === "removed";
    setOwnerActionBusy("hide");
    try {
      const updated = await setListingVisibility(listingId, makeVisible, { token });
      setListing(updated);
      Alert.alert(
        makeVisible ? "Product restored" : "Product hidden",
        makeVisible
          ? "Your product is visible in marketplace listings again."
          : "Your product has been hidden from public marketplace listings.",
      );
    } catch (e) {
      Alert.alert("Visibility", e instanceof Error ? e.message : "Could not update product visibility");
    } finally {
      setOwnerActionBusy(null);
    }
  };

  const onDeleteProduct = async () => {
    if (!token || !listingId) return;
    setOwnerActionBusy("delete");
    try {
      await deleteListing(listingId, { token });
      setDeleteConfirmOpen(false);
      Alert.alert("Product deleted", "This product was removed successfully.", [
        { text: "OK", onPress: () => router.replace("/my-listings") },
      ]);
    } catch (e) {
      Alert.alert("Delete failed", e instanceof Error ? e.message : "Could not delete product");
    } finally {
      setOwnerActionBusy(null);
    }
  };

  const onOpenStatistics = async () => {
    if (!token || !listingId) return;
    setStatsOpen(true);
    if (ownerStats.sellerAnalytics || ownerStats.boostAnalytics) return;
    setStatsLoading(true);
    try {
      const [sellerAnalytics, boostAnalytics] = await Promise.all([
        fetchSellerAnalytics({ token }, "30d").catch(() => null),
        fetchBoostAnalytics({ token }, { range: "30d", status: "all" }).catch(() => null),
      ]);
      setOwnerStats({ sellerAnalytics, boostAnalytics });
    } finally {
      setStatsLoading(false);
    }
  };

  const listingAnalyticsRow = ownerStats.sellerAnalytics?.listings.find(
    (row) => Number(row.id) === Number(listingId),
  ) ?? null;
  const listingBoostRows = (ownerStats.boostAnalytics?.campaigns ?? []).filter(
    (row) => Number(row.listingId) === Number(listingId),
  );
  const listingBoostTotals = listingBoostRows.reduce(
    (acc, row) => {
      acc.impressions += Number(row.impressions || 0);
      acc.clicks += Number(row.clicks || 0);
      acc.spend += Number(row.spend || 0);
      return acc;
    },
    { impressions: 0, clicks: 0, spend: 0 },
  );

  const sellerVerified = !!seller?.isVerified;
  const sellerReviewsCount = sellerReviews?.length ?? 0;
  const sellerReviewsAvg = useMemo(() => {
    if (!sellerReviews || sellerReviews.length === 0) return Number(seller?.rating ?? 0);
    const sum = sellerReviews.reduce((a, r) => a + Number(r.rating || 0), 0);
    return sum / sellerReviews.length;
  }, [sellerReviews, seller?.rating]);

  const badge = (() => {
    if (!totalUnits || totalUnits <= 0) return null;
    return totalUnits > 99 ? "99+" : String(totalUnits);
  })();

  if (loading) {
    return (
      <View style={styles.root}>
        <ActivityIndicator color={colors.flexaOrange} style={{ marginTop: 60 }} />
      </View>
    );
  }

  if (error || !listing) {
    return (
      <View style={styles.root}>
        <View style={[styles.header, { paddingTop: insets.top }]}>
          <LinearGradient
            colors={[colors.flexaEmeraldDark, colors.flexaEmerald]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={[styles.headerRow, { paddingTop: 0 }]}>
            <Pressable onPress={() => router.back()} style={styles.headerIconBtn}>
              <Feather name="arrow-left" size={22} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.headerLogo}>Flexa Market</Text>
            <View style={{ width: 38 }} />
          </View>
        </View>
        <View style={styles.centeredError}>
          <Feather name="alert-circle" size={40} color="#94A3B8" />
          <Text style={styles.errorText}>{error ?? "This product is unavailable."}</Text>
          <Pressable style={styles.retryBtn} onPress={() => router.replace("/")}>
            <Text style={styles.retryBtnText}>Back to home</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <LinearGradient
          colors={[colors.flexaEmeraldDark, colors.flexaEmerald]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            style={styles.headerIconBtn}
          >
            <Feather name="arrow-left" size={22} color="#FFFFFF" />
          </Pressable>

          <Text style={styles.headerLogo}>
            <Text style={{ color: "#F97316" }}>Flexa</Text> Market
          </Text>

          <View style={styles.headerRight}>
            <Pressable onPress={() => void onShare()} style={styles.headerIconBtn} accessibilityLabel="Share">
              <Feather name="share-2" size={18} color="#FFFFFF" />
            </Pressable>
            {!isOwnListing ? (
              <Pressable onPress={() => void onToggleFavorite()} style={styles.headerIconBtn} accessibilityLabel="Favorite">
                <Feather name="heart" size={18} color={favorited ? "#F97316" : "#FFFFFF"} />
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push("/cart")} style={styles.headerIconBtn} accessibilityLabel="Cart">
              <Feather name="shopping-cart" size={18} color="#FFFFFF" />
              {badge ? (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{badge}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(108, insets.bottom + 96) }}
      >
        <View style={styles.mediaCard}>
          <View
            style={[styles.mediaMainWrap, { height: mainHeight, width: winW }]}
            pointerEvents="box-none"
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0 && w !== pagerWidthRef.current) {
                pagerWidthRef.current = w;
                setPagerWidth(w);
                // Re-align current page after width settles (rotation / first layout).
                requestAnimationFrame(() => {
                  galleryRef.current?.scrollTo({
                    x: imageIndexRef.current * w,
                    y: 0,
                    animated: false,
                  });
                });
              }
            }}
          >
            {media.length ? (
              <ScrollView
                ref={galleryRef}
                horizontal
                pagingEnabled
                nestedScrollEnabled
                directionalLockEnabled
                disableIntervalMomentum
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                style={styles.mediaPager}
                onMomentumScrollEnd={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
                  const w = Math.max(1, pagerWidthRef.current || winW);
                  const page = Math.round(e.nativeEvent.contentOffset.x / w);
                  if (page >= 0 && page < media.length) goToImage(page, { fromPager: true });
                }}
              >
                {media.map((item, idx) => (
                  <Pressable
                    key={`${item.type}-${idx}-${item.uri}`}
                    onPress={() => {
                      if (item.type === "video") {
                        void toggleGalleryVideoPlayback();
                        return;
                      }
                      setFullscreen(true);
                    }}
                    style={{ width: pagerWidth || winW, height: mainHeight }}
                    accessibilityRole={item.type === "video" ? "button" : undefined}
                    accessibilityLabel={item.type === "video" ? "Play product video" : undefined}
                    testID={item.type === "video" ? "listing-gallery-video" : undefined}
                  >
                    {item.type === "image" ? (
                      <Image
                        recyclingKey={item.uri}
                        source={{ uri: item.uri }}
                        style={styles.mediaMainImage}
                        contentFit="cover"
                        transition={100}
                      />
                    ) : (
                      <View style={styles.mediaMainImage}>
                        {item.poster && !galleryVideoPlaying ? (
                          <Image
                            recyclingKey={item.poster}
                            source={{ uri: item.poster }}
                            style={StyleSheet.absoluteFillObject}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "#0F172A" }]} />
                        )}
                        {idx === imageIndex ? (
                          <Video
                            ref={galleryVideoRef}
                            source={{ uri: item.uri }}
                            style={StyleSheet.absoluteFillObject}
                            posterSource={item.poster ? { uri: item.poster } : undefined}
                            usePoster={Boolean(item.poster) && !galleryVideoPlaying}
                            useNativeControls={false}
                            resizeMode={ResizeMode.CONTAIN}
                            shouldPlay={galleryVideoPlaying}
                            isMuted={galleryVideoMuted}
                            isLooping
                            onLoadStart={() => {
                              setGalleryVideoLoading(true);
                              setGalleryVideoError(false);
                            }}
                            onReadyForDisplay={() => setGalleryVideoLoading(false)}
                            onError={() => {
                              setGalleryVideoError(true);
                              setGalleryVideoPlaying(false);
                              setGalleryVideoLoading(false);
                            }}
                            onPlaybackStatusUpdate={onGalleryVideoStatus}
                          />
                        ) : null}
                        {galleryVideoLoading ? (
                          <View style={styles.videoPlayOverlay} pointerEvents="none">
                            <ActivityIndicator color="#FFFFFF" />
                          </View>
                        ) : null}
                        {galleryVideoError ? (
                          <Pressable
                            style={styles.videoPlayOverlay}
                            onPress={(e) => {
                              e?.stopPropagation?.();
                              void playGalleryVideoWithSound();
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Retry video playback"
                            testID="listing-gallery-video-retry"
                          >
                            <Feather name="refresh-cw" size={20} color="#FFFFFF" />
                            <Text style={styles.videoRetryText}>Retry</Text>
                          </Pressable>
                        ) : !galleryVideoPlaying ? (
                          <Pressable
                            style={styles.videoPlayOverlay}
                            onPress={(e) => {
                              e?.stopPropagation?.();
                              void playGalleryVideoWithSound();
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Play product video with sound"
                            testID="listing-gallery-video-play"
                          >
                            <Feather name="play" size={20} color="#FFFFFF" />
                          </Pressable>
                        ) : (
                          <View style={styles.videoControlsRow} pointerEvents="box-none">
                            <Pressable
                              style={styles.videoCtrlBtn}
                              hitSlop={10}
                              onPress={(e) => {
                                e?.stopPropagation?.();
                                void toggleGalleryVideoMute();
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={galleryVideoMuted ? "Unmute video" : "Mute video"}
                              testID="listing-gallery-video-mute"
                            >
                              <Feather
                                name={galleryVideoMuted ? "volume-x" : "volume-2"}
                                size={16}
                                color="#FFFFFF"
                              />
                            </Pressable>
                            <Text style={styles.videoClock} pointerEvents="none">
                              {formatVideoClock(galleryVideoPositionMs)} / {formatVideoClock(galleryVideoDurationMs)}
                            </Text>
                            <Pressable
                              style={styles.videoCtrlBtn}
                              hitSlop={10}
                              onPress={(e) => {
                                e?.stopPropagation?.();
                                setFullscreen(true);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel="Open fullscreen video"
                              testID="listing-gallery-video-expand"
                            >
                              <Feather name="maximize-2" size={16} color="#FFFFFF" />
                            </Pressable>
                          </View>
                        )}
                      </View>
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.mediaPlaceholder}>
                <Feather name="image" size={34} color="#94A3B8" />
              </View>
            )}

            {/* Overlay sits above the pager (zIndex + elevation) so arrows receive presses.
                pointerEvents=box-none lets swipes pass through empty areas to the ScrollView. */}
            <View style={styles.mediaOverlay} pointerEvents="box-none">
              {media.length ? (
                <Text style={styles.mediaCounter} pointerEvents="none">
                  {imageIndex + 1}/{media.length}
                </Text>
              ) : null}

              {/* Dedicated play hit-target above nested ScrollViews — parent Pressable taps are flaky. */}
              {media[imageIndex]?.type === "video" && !galleryVideoPlaying && !galleryVideoLoading ? (
                <Pressable
                  style={styles.videoOverlayPlayBtn}
                  onPress={() => void playGalleryVideoWithSound()}
                  accessibilityRole="button"
                  accessibilityLabel="Play product video with sound"
                  testID="listing-overlay-video-play"
                >
                  <Feather name="play" size={28} color="#FFFFFF" />
                </Pressable>
              ) : null}

              {media.length > 1 ? (
                <>
                  <GesturePressable
                    onPress={() => stepGallery(-1)}
                    disabled={!canGoPrev}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canGoPrev }}
                    accessibilityLabel="Previous photo"
                    style={[
                      styles.mediaNavBtn,
                      { left: 8 },
                      !canGoPrev && styles.mediaNavBtnDisabled,
                    ]}
                    testID="button-img-prev"
                  >
                    <Feather name="chevron-left" size={20} color="#0F172A" />
                  </GesturePressable>
                  <GesturePressable
                    onPress={() => stepGallery(1)}
                    disabled={!canGoNext}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canGoNext }}
                    accessibilityLabel="Next photo"
                    style={[
                      styles.mediaNavBtn,
                      { right: 8 },
                      !canGoNext && styles.mediaNavBtnDisabled,
                    ]}
                    testID="button-img-next"
                  >
                    <Feather name="chevron-right" size={20} color="#0F172A" />
                  </GesturePressable>
                </>
              ) : null}
            </View>
          </View>

          {media.length > 1 ? (
            <ScrollView
              ref={thumbRailRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.thumbRow}
              contentContainerStyle={styles.thumbRowInner}
            >
              {media.map((item, idx) => {
                const isSel = idx === imageIndex;
                const uri = item.type === "image" ? item.uri : item.poster ?? item.uri;
                return (
                  <Pressable
                    key={`${item.type}-${idx}`}
                    onPress={() => goToImage(idx)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSel }}
                    accessibilityLabel={`Show image ${idx + 1}`}
                    style={[styles.thumb, isSel && styles.thumbActive]}
                  >
                    {uri ? (
                      <Image source={{ uri }} style={styles.thumbImg} contentFit="cover" />
                    ) : (
                      <View style={[styles.thumbImg, styles.thumbMissing]}>
                        <Feather name="image" size={16} color="#94A3B8" />
                      </View>
                    )}
                    {item.type === "video" ? (
                      <View style={styles.thumbPlay} pointerEvents="none">
                        <Feather name="play" size={12} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <EmeraldBenefitsStrip
            hasSecureCheckout
            hasLocalShipping={shippingOptions.length > 0}
            hasReturns={!!shippingReturn?.returnPolicy?.trim()}
          />
        </View>

        <View style={styles.tabs}>
          <View style={styles.tabRow}>
            {(["details", "reviews", "similar"] as const).map((tid) => {
              const label = tid === "details" ? "Details" : tid === "reviews" ? `Reviews (${sellerReviewsCount})` : "Similar";
              const active = tab === tid;
              return (
                <Pressable key={tid} onPress={() => setTab(tid)} style={styles.tabBtn}>
                  <View style={active ? styles.tabActiveWrap : undefined}>
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                    {active ? <View style={styles.tabUnderline} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {tab === "details" && (
          <View style={styles.panel}>
            {/* Pro Max 2027: dense hero meta — title → proof → price (Temu density, Flexa brand) */}
            <View style={styles.titlePriceBlock} testID="pdp-title-price">
              <Text style={styles.title} numberOfLines={3}>
                {listing.title}
              </Text>
              <View style={styles.priceRow}>
                <Text style={styles.price}>{money}</Text>
              </View>
              <View style={styles.proofRow} testID="pdp-engagement-proof">
                <Feather name="star" size={14} color="#F59E0B" />
                <Text style={styles.proofRating}>
                  {Number(sellerReviewsAvg ?? seller?.rating ?? 0).toFixed(1)}
                </Text>
                <Pressable onPress={() => setTab("reviews")} hitSlop={6}>
                  <Text style={styles.proofLink}>
                    ({sellerReviewsCount || seller?.reviewCount || 0} reviews)
                  </Text>
                </Pressable>
                <Text style={styles.proofDot}>|</Text>
                <Feather name="message-circle" size={14} color="#64748B" />
                <Text style={styles.proofMuted}>
                  {Number((listing as any).commentCount ?? 0)} comments
                </Text>
              </View>
            </View>

            <Pressable style={styles.protectBanner} testID="pdp-buyer-protection" accessibilityRole="button">
              <Feather name="shield" size={16} color="#0B5F4B" />
              <Text style={styles.protectText}>Secure checkout & buyer protection</Text>
              <Feather name="chevron-right" size={16} color="#0B5F4B" />
            </Pressable>

            {/* Icon info rows — real listing fields only */}
            <View style={styles.infoRows} testID="pdp-info-rows">
              {(
                [
                  ["settings", "Condition", conditionLabel(listing.condition) ?? "—", false],
                  ["tag", "Category", listing.category ?? "—", false],
                  [
                    "map-pin",
                    "Location",
                    listing.city ?? listing.location ?? listing.country ?? "—",
                    false,
                  ],
                  [
                    "package",
                    "Availability",
                    listing.status === "removed"
                      ? "Hidden"
                      : listing.moderationStatus === "pending"
                        ? "Under Review"
                        : listing.moderationStatus === "rejected"
                          ? "Rejected"
                          : availability.status === "in"
                            ? listingStock != null && listingStock > 0
                              ? `In Stock (${listingStock} units)`
                              : "In Stock"
                            : availability.status === "low"
                              ? listingStock != null
                                ? `Low Stock (${listingStock} units)`
                                : "Low Stock"
                              : availability.status === "out"
                                ? "Out of Stock"
                                : "Unavailable",
                    availability.status === "in" || availability.status === "low",
                  ],
                ] as Array<[string, string, string, boolean]>
              ).map(([icon, label, value, highlight]) => (
                <View key={label} style={styles.infoRow}>
                  <Feather name={icon as any} size={16} color="#64748B" />
                  <Text style={styles.infoLabel}>{label}</Text>
                  <Text style={[styles.infoValue, highlight && styles.infoValueIn]} numberOfLines={1}>
                    {value}
                  </Text>
                </View>
              ))}
            </View>

            {isOwnListing ? (
              <View style={styles.ownerPanel} testID="listing-owner-panel">
                <View style={styles.ownerHeaderRow}>
                  <Feather name="package" size={16} color={colors.flexaEmerald} />
                  <Text style={styles.ownerTitle}>Your Product</Text>
                </View>

                <View style={styles.ownerActionsRow}>
                  <Pressable
                    style={[styles.ownerGhostBtn, styles.ownerActionHalf]}
                    onPress={onEditProduct}
                    accessibilityRole="button"
                    accessibilityLabel="Edit product"
                    testID="listing-owner-edit"
                  >
                    <Feather name="edit-2" size={18} color={colors.flexaEmerald} />
                    <Text style={styles.ownerGhostText} numberOfLines={1}>
                      Edit
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.ownerBoostBtn, styles.ownerActionHalf]}
                    onPress={() => setBoostMenuOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Boost product"
                    testID="listing-owner-boost"
                  >
                    <Feather name="zap" size={18} color="#FFFFFF" />
                    <Text style={styles.ownerBoostText} numberOfLines={1}>
                      Boost
                    </Text>
                    <Feather name="chevron-down" size={16} color="#FFFFFF" />
                  </Pressable>
                </View>

                <View style={styles.ownerActionsRow}>
                  <Pressable
                    style={[styles.ownerGhostBtn, styles.ownerActionThird]}
                    onPress={() => void onToggleVisibility()}
                    disabled={ownerActionBusy === "hide"}
                    accessibilityRole="button"
                    accessibilityLabel={listing.status === "removed" ? "Unhide product" : "Hide product"}
                    testID="listing-owner-hide"
                  >
                    <Feather
                      name={listing.status === "removed" ? "eye" : "eye-off"}
                      size={18}
                      color={colors.flexaEmerald}
                    />
                    <Text style={styles.ownerGhostText} numberOfLines={1}>
                      {listing.status === "removed" ? "Unhide" : "Hide"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.ownerDangerBtn, styles.ownerActionThird]}
                    onPress={() => setDeleteConfirmOpen(true)}
                    disabled={ownerActionBusy === "delete"}
                    accessibilityRole="button"
                    accessibilityLabel="Delete product"
                    testID="listing-owner-delete"
                  >
                    <Feather name="trash-2" size={18} color="#B91C1C" />
                    <Text style={styles.ownerDangerText} numberOfLines={1}>
                      Delete
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.ownerGhostBtn, styles.ownerActionThird]}
                    onPress={() => void onOpenStatistics()}
                    accessibilityRole="button"
                    accessibilityLabel="Product statistics"
                    testID="listing-owner-stats"
                  >
                    <Feather name="bar-chart-2" size={18} color={colors.flexaEmerald} />
                    <Text style={styles.ownerGhostText} numberOfLines={1}>
                      Stats
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* Premium seller card */}
            <View style={styles.sellerCard} testID="pdp-seller-card">
              <Pressable
                style={styles.sellerCardTop}
                onPress={() => router.push(`/shop/${listing.sellerId}`)}
                accessibilityRole="link"
                accessibilityLabel="View seller profile"
                testID="pdp-view-seller"
              >
                {seller?.avatar ? (
                  <Image source={{ uri: seller.avatar }} style={styles.sellerAvatar} contentFit="cover" />
                ) : (
                  <View style={[styles.sellerAvatar, styles.sellerAvatarEmpty]}>
                    <Feather name="shopping-bag" size={16} color="#0B5F4B" />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  {sellerVerified ? (
                    <Text style={styles.sellerStoreLabel}>VERIFIED SELLER</Text>
                  ) : null}
                  <View style={styles.sellerNameRow}>
                    <Text style={styles.sellerName} numberOfLines={1}>
                      {seller?.name ?? "Seller"}
                    </Text>
                    {sellerVerified ? <Feather name="check-circle" size={13} color="#0B5F4B" /> : null}
                  </View>
                  <Text style={styles.sellerMeta} numberOfLines={1}>
                    ★ {Number(seller?.rating ?? 0).toFixed(1)} ({seller?.totalSales ?? 0} sales)
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color="#94A3B8" />
              </Pressable>
              <View style={styles.sellerActions}>
                <Pressable
                  style={styles.sellerOutlineOrange}
                  onPress={() => router.push(`/shop/${listing.sellerId}`)}
                  testID="pdp-seller-view-profile"
                >
                  <Feather name="user" size={14} color="#F97316" />
                  <Text style={styles.sellerOutlineOrangeText}>View profile</Text>
                </Pressable>
                {!isOwnListing ? (
                  <Pressable
                    style={styles.sellerOutlineGreen}
                    onPress={() => void onMessageSeller()}
                    testID="pdp-seller-message"
                  >
                    <Feather name="message-circle" size={14} color="#0B5F4B" />
                    <Text style={styles.sellerOutlineGreenText}>Message</Text>
                  </Pressable>
                ) : null}
              </View>
              {!isOwnListing ? (
                <View style={styles.safetyActions} testID="pdp-safety-actions">
                  <Pressable
                    style={styles.safetyLink}
                    onPress={onReportListing}
                    testID="pdp-report-listing"
                    accessibilityRole="button"
                    accessibilityLabel="Report listing"
                  >
                    <Feather name="flag" size={13} color="#B45309" />
                    <Text style={styles.safetyLinkText}>Report listing</Text>
                  </Pressable>
                  <Pressable
                    style={styles.safetyLink}
                    onPress={onReportSeller}
                    testID="pdp-report-seller"
                    accessibilityRole="button"
                    accessibilityLabel="Report seller"
                  >
                    <Feather name="alert-circle" size={13} color="#B45309" />
                    <Text style={styles.safetyLinkText}>Report seller</Text>
                  </Pressable>
                  <Pressable
                    style={styles.safetyLink}
                    onPress={onBlockSeller}
                    testID="pdp-block-seller"
                    accessibilityRole="button"
                    accessibilityLabel="Block user"
                  >
                    <Feather name="slash" size={13} color="#B91C1C" />
                    <Text style={[styles.safetyLinkText, styles.safetyLinkDanger]}>Block user</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            <View style={styles.section}>
              <View style={styles.accordionHead}>
                <Feather name="file-text" size={16} color="#0F172A" />
                <Text style={[styles.sectionTitle, { flex: 1, marginBottom: 0 }]}>Product description</Text>
              </View>
              <DescriptionBlock text={listing.description?.trim() || ""} />
            </View>

            {listing.id ? <ProductEngagementBar listingId={listing.id} /> : null}

            <Pressable style={styles.accordionRow} onPress={() => setOpenShip((v) => !v)} testID="pdp-shipping-accordion">
              <Feather name="truck" size={16} color="#0F172A" />
              <Text style={styles.accordionLabel}>Shipping & Delivery</Text>
              <Feather name={openShip ? "chevron-up" : "chevron-down"} size={18} color="#94A3B8" />
            </Pressable>
            {openShip ? (
              <View style={styles.accordionBody}>
                {shippingOptions.length ? (
                  shippingOptions.map((opt, idx) => (
                    <View key={idx} style={styles.shipRow}>
                      <Feather name="truck" size={14} color={colors.flexaEmerald} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.shipTitle}>{opt.title}</Text>
                        <Text style={styles.shipSub}>
                          {opt.days[0]}–{opt.days[1]} business days
                        </Text>
                      </View>
                      <Text style={styles.shipPrice}>{opt.priceLabel}</Text>
                    </View>
                  ))
                ) : (
                  <Text style={styles.sectionBodyText}>Calculated at checkout for your country.</Text>
                )}
              </View>
            ) : null}

            <Pressable style={styles.accordionRow} onPress={() => setOpenReturns((v) => !v)} testID="pdp-returns-accordion">
              <Feather name="rotate-ccw" size={16} color="#0F172A" />
              <Text style={styles.accordionLabel}>Return Policy</Text>
              <Feather name={openReturns ? "chevron-up" : "chevron-down"} size={18} color="#94A3B8" />
            </Pressable>
            {openReturns ? (
              <View style={styles.accordionBody}>
                <Text style={styles.sectionBodyText}>
                  {shippingReturn?.returnPolicy?.trim()
                    ? shippingReturn.returnPolicy.trim()
                    : "Return policy will be confirmed at checkout."}
                </Text>
                {shippingReturn?.returnWindowDays != null && shippingReturn.returnWindowDays > 0 ? (
                  <Text style={styles.shipSub}>
                    Return window: {shippingReturn.returnWindowDays} day
                    {shippingReturn.returnWindowDays === 1 ? "" : "s"}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <Pressable
              style={styles.accordionRow}
              onPress={() => setOpenReviewsPreview((v) => !v)}
              testID="pdp-reviews-accordion"
            >
              <Feather name="star" size={16} color="#0F172A" />
              <Text style={styles.accordionLabel}>Customer Reviews ({sellerReviewsCount})</Text>
              <Pressable onPress={() => setTab("reviews")} hitSlop={8}>
                <Text style={styles.seeAllLink}>{t("seeAll")}</Text>
              </Pressable>
              <Feather name={openReviewsPreview ? "chevron-up" : "chevron-down"} size={18} color="#94A3B8" />
            </Pressable>
            {openReviewsPreview ? (
              <View style={styles.accordionBody}>
                {sellerReviews && sellerReviews.length ? (
                  <RatingDistributionBars reviews={sellerReviews} average={sellerReviewsAvg} />
                ) : (
                  <Text style={styles.sectionBodyText}>No reviews yet.</Text>
                )}
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>{t("market_similarProducts") || "Similar products"}</Text>
                <Pressable onPress={() => setTab("similar")}>
                  <Text style={styles.seeAllLink}>{t("seeAll")}</Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.similarRow}>
                {similar.slice(0, 8).map((item) => {
                  const uri = resolveMediaUrl(item.images?.[0]);
                  const priceLabel = formatMoneyWithCurrency(Number(item.price ?? 0), item.currency ?? "USD");
                  return (
                    <Pressable
                      key={item.id}
                      style={styles.similarCard}
                      onPress={() => router.push({ pathname: "/listing/[id]", params: { id: String(item.id) } })}
                    >
                      <View style={styles.similarImageWrap}>
                        {uri ? (
                          <Image source={{ uri }} style={styles.similarImage} contentFit="cover" />
                        ) : (
                          <View style={[styles.similarImage, styles.similarImageEmpty]}>
                            <Feather name="image" size={20} color="#94A3B8" />
                          </View>
                        )}
                      </View>
                      <Text style={styles.similarTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.similarPrice}>{priceLabel}</Text>
                      {item.city || item.location ? (
                        <Text style={styles.similarLoc} numberOfLines={1}>
                          {item.city ?? item.location}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        )}

        {tab === "reviews" && (
          <View style={styles.panel}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Reviews ({sellerReviewsCount})</Text>
              {sellerReviews && sellerReviews.length ? (
                <RatingDistributionBars reviews={sellerReviews} average={sellerReviewsAvg} />
              ) : (
                <Text style={styles.sectionBodyText}>No reviews yet.</Text>
              )}
              {sellerReviews?.slice(0, 3).map((r) => (
                <View key={r.id} style={styles.reviewRow}>
                  <View style={styles.reviewTop}>
                    <Text style={styles.reviewName}>{r.reviewerName}</Text>
                    {r.isVerifiedPurchase ? (
                      <View style={styles.verifiedPill}>
                        <Feather name="check" size={12} color="#FFFFFF" />
                        <Text style={styles.verifiedPillText}>Verified</Text>
                      </View>
                    ) : null}
                    {token && r.reviewerId && Number(user?.id) !== Number(r.reviewerId) ? (
                      <View style={{ flexDirection: "row", gap: 10, marginLeft: "auto" }}>
                        <Pressable
                          testID={`pdp-review-report-${r.id}`}
                          hitSlop={8}
                          onPress={() =>
                            Alert.alert("Report review", "Report this review as inappropriate?", [
                              { text: "Cancel", style: "cancel" },
                              {
                                text: "Report",
                                style: "destructive",
                                onPress: () =>
                                  void reportContent(
                                    {
                                      targetType: "seller_review",
                                      targetId: r.id,
                                      reason: "Inappropriate seller review",
                                    },
                                    token,
                                  )
                                    .then(() =>
                                      Alert.alert("Reported", "Thanks — moderators will review."),
                                    )
                                    .catch((e: unknown) =>
                                      Alert.alert(
                                        "Report failed",
                                        e instanceof Error ? e.message : "Try again",
                                      ),
                                    ),
                              },
                            ])
                          }
                        >
                          <Text style={{ color: "#B91C1C", fontWeight: "700", fontSize: 12 }}>Report</Text>
                        </Pressable>
                        <Pressable
                          testID={`pdp-review-block-${r.id}`}
                          hitSlop={8}
                          onPress={() =>
                            Alert.alert(
                              "Block user",
                              "You will no longer see this user’s reviews or messages. Continue?",
                              [
                                { text: "Cancel", style: "cancel" },
                                {
                                  text: "Block",
                                  style: "destructive",
                                  onPress: () =>
                                    void blockUser(Number(r.reviewerId), token)
                                      .then(() => Alert.alert("Blocked", "User blocked."))
                                      .catch((e: unknown) =>
                                        Alert.alert(
                                          "Block failed",
                                          e instanceof Error ? e.message : "Try again",
                                        ),
                                      ),
                                },
                              ],
                            )
                          }
                        >
                          <Text style={{ color: "#B91C1C", fontWeight: "700", fontSize: 12 }}>Block</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.reviewComment} numberOfLines={4}>
                    {r.comment}
                  </Text>
                  <Text style={styles.reviewDate}>{new Date(r.createdAt).toLocaleDateString()}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {tab === "similar" && (
          <View style={styles.panel}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Similar</Text>
              <View style={styles.similarGrid}>
                {similar.slice(0, 6).map((item) => {
                  const uri = resolveMediaUrl(item.images?.[0]);
                  const priceLabel = formatMoneyWithCurrency(Number(item.price ?? 0), item.currency ?? "USD");
                  return (
                    <Pressable
                      key={item.id}
                      style={styles.similarCardGrid}
                      onPress={() => router.push({ pathname: "/listing/[id]", params: { id: String(item.id) } })}
                    >
                      <View style={styles.similarImageWrap}>
                        {uri ? (
                          <Image source={{ uri }} style={styles.similarImage} contentFit="cover" />
                        ) : (
                          <View style={[styles.similarImage, styles.similarImageEmpty]}>
                            <Feather name="image" size={20} color="#94A3B8" />
                          </View>
                        )}
                      </View>
                      <Text style={styles.similarTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.similarPrice}>{priceLabel}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {!isOwnListing && listing.status === "available" ? (
        <View style={[styles.purchaseBarWrap, { paddingBottom: Math.max(10, insets.bottom) }]} testID="pdp-purchase-bar">
          {contactOnly ? (
            <Pressable
              style={[styles.contactOnlyBtn, messageBusy && styles.btnDisabled]}
              onPress={() => void onMessageSeller()}
              disabled={messageBusy}
              accessibilityRole="button"
              accessibilityLabel={t("messageSeller")}
              testID="button-contact-only-chat"
            >
              <Feather name="message-circle" size={18} color="#FFFFFF" />
              <Text style={styles.contactOnlyBtnText} numberOfLines={1}>
                {messageBusy ? t("openingChat") : t("messageSeller")}
              </Text>
            </Pressable>
          ) : soldOut ? (
            <View style={styles.oosBanner} testID="pdp-out-of-stock">
              <Feather name="package" size={16} color="#B91C1C" />
              <Text style={styles.oosBannerText}>{t("outOfStock") || "Out of stock"}</Text>
            </View>
          ) : (
            <>
              <View style={styles.purchaseBar}>
                <Pressable
                  style={[styles.messageBtn, messageBusy && styles.btnDisabled]}
                  onPress={() => void onMessageSeller()}
                  disabled={messageBusy}
                  accessibilityLabel="Message seller"
                  testID="pdp-message-seller"
                >
                  <Feather name="message-circle" size={18} color={colors.flexaEmerald} />
                </Pressable>

                <View style={styles.qtyBox} accessibilityLabel={`Quantity ${qty}`}>
                  <Pressable
                    style={[styles.qtyBtn, qty <= 1 && styles.qtyBtnDisabled]}
                    disabled={qty <= 1}
                    onPress={() => setQty((q) => Math.max(1, q - 1))}
                    accessibilityLabel="Decrease quantity"
                  >
                    <Text style={styles.qtyGlyph}>−</Text>
                  </Pressable>
                  <Text style={styles.qtyNum}>{qty}</Text>
                  <Pressable
                    style={[styles.qtyBtn, qty >= maxQty && styles.qtyBtnDisabled]}
                    disabled={qty >= maxQty || soldOut}
                    onPress={() => setQty((q) => Math.min(maxQty, q + 1))}
                    accessibilityLabel="Increase quantity"
                  >
                    <Text style={styles.qtyGlyph}>+</Text>
                  </Pressable>
                </View>

                <Pressable
                  style={[styles.addCartBtn, inCart ? styles.addCartBtnInCart : null, soldOut && styles.btnDisabled]}
                  onPress={() => onAddToCart()}
                  disabled={soldOut || !canPurchase}
                  testID="pdp-add-to-cart"
                >
                  <Feather name="shopping-cart" size={16} color="#FFFFFF" />
                  <Text style={styles.addCartText}>{inCart ? "In cart" : "Add to cart"}</Text>
                </Pressable>

                <Pressable
                  style={[styles.buyNowBtn, soldOut && styles.btnDisabled]}
                  onPress={() => onBuyNow()}
                  disabled={soldOut || !canPurchase}
                  testID="pdp-buy-now"
                >
                  <Text style={styles.buyNowText}>{t("market_buyNow") || "Buy now"}</Text>
                  <Text style={styles.buyNowPrice}>{lineTotalMoney}</Text>
                </Pressable>
              </View>
              <Pressable
                style={[styles.offerBtn, soldOut && styles.btnDisabled]}
                onPress={() => onOpenOffer()}
                disabled={soldOut}
                testID="pdp-make-offer"
              >
                <Feather name="tag" size={16} color="#0F172A" />
                <Text style={styles.offerBtnText}>{t("listingOffer") || t("market_makeOffer")}</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}

      <Modal visible={offerOpen} transparent animationType="slide" onRequestClose={() => setOfferOpen(false)}>
        <View style={styles.offerModalRoot}>
          <View style={styles.offerModalCard} testID="pdp-offer-modal">
            <Text style={styles.offerModalTitle}>{t("listingOffer") || t("market_makeOffer")}</Text>
            <Text style={styles.offerModalHint}>{t("market_offerHint")}</Text>
            <TextInput
              style={styles.offerInput}
              value={offerAmount}
              onChangeText={setOfferAmount}
              keyboardType="decimal-pad"
              placeholder={t("market_offerAmount")}
              placeholderTextColor="#94A3B8"
              testID="pdp-offer-amount"
            />
            <TextInput
              style={[styles.offerInput, { minHeight: 72 }]}
              value={offerMessage}
              onChangeText={setOfferMessage}
              placeholder={t("market_offerMessage")}
              placeholderTextColor="#94A3B8"
              multiline
              testID="pdp-offer-message"
            />
            <Pressable
              style={[styles.buyNowBtn, offerBusy && { opacity: 0.7 }]}
              onPress={() => void onSubmitOffer()}
              disabled={offerBusy}
              testID="pdp-offer-submit"
            >
              {offerBusy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buyNowText}>{t("market_sendOffer")}</Text>
              )}
            </Pressable>
            <Pressable onPress={() => setOfferOpen(false)} testID="pdp-offer-cancel">
              <Text style={styles.offerCancel}>{t("cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={fullscreen} transparent animationType="fade" onRequestClose={() => setFullscreen(false)}>
        <View style={styles.fullscreenRoot}>
          <Pressable style={styles.fullscreenClose} onPress={() => setFullscreen(false)} accessibilityLabel="Close">
            <Feather name="x" size={24} color="#FFFFFF" />
          </Pressable>
          {media.length > 1 ? (
            <>
              <GesturePressable
                style={[
                  styles.fullscreenNav,
                  { left: 14 },
                  !canGoPrev && styles.mediaNavBtnDisabled,
                ]}
                onPress={() => stepGallery(-1)}
                disabled={!canGoPrev}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canGoPrev }}
                accessibilityLabel="Previous photo"
              >
                <Feather name="chevron-left" size={28} color="#0F172A" />
              </GesturePressable>
              <GesturePressable
                style={[
                  styles.fullscreenNav,
                  { right: 14 },
                  !canGoNext && styles.mediaNavBtnDisabled,
                ]}
                onPress={() => stepGallery(1)}
                disabled={!canGoNext}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canGoNext }}
                accessibilityLabel="Next photo"
              >
                <Feather name="chevron-right" size={28} color="#0F172A" />
              </GesturePressable>
            </>
          ) : null}
          {/* Sized stage + absoluteFill media — unsized Animated parent made % Image collapse to black. */}
          <View style={styles.fullscreenStage}>
            {current?.type === "image" ? (
              <ScrollView
                style={styles.fullscreenImg}
                contentContainerStyle={styles.fullscreenZoomContent}
                maximumZoomScale={3}
                minimumZoomScale={1}
                centerContent
                bouncesZoom
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
              >
                <Image
                  key={`fs-img-${current.uri}`}
                  recyclingKey={`fs-${current.uri}`}
                  source={{ uri: current.uri }}
                  style={{ width: winW, height: winH * 0.7 }}
                  contentFit="contain"
                  transition={100}
                />
              </ScrollView>
            ) : current?.type === "video" ? (
              <Pressable
                style={styles.fullscreenImg}
                onPress={() => void toggleGalleryVideoPlayback()}
                accessibilityRole="button"
                accessibilityLabel="Play product video with sound"
                testID="listing-fullscreen-video"
              >
                {current.poster && !galleryVideoPlaying ? (
                  <Image
                    key={`fs-poster-${current.poster}`}
                    recyclingKey={`fs-poster-${current.poster}`}
                    source={{ uri: current.poster }}
                    style={StyleSheet.absoluteFillObject}
                    contentFit="contain"
                  />
                ) : null}
                <Video
                  ref={fullscreenVideoRef}
                  key={`fs-vid-${current.uri}`}
                  source={{ uri: current.uri }}
                  style={StyleSheet.absoluteFillObject}
                  posterSource={current.poster ? { uri: current.poster } : undefined}
                  usePoster={Boolean(current.poster) && !galleryVideoPlaying}
                  useNativeControls={false}
                  shouldPlay={galleryVideoPlaying}
                  isMuted={galleryVideoMuted}
                  isLooping
                  resizeMode={ResizeMode.CONTAIN}
                  onLoadStart={() => {
                    setGalleryVideoLoading(true);
                    setGalleryVideoError(false);
                  }}
                  onReadyForDisplay={() => setGalleryVideoLoading(false)}
                  onError={() => {
                    setGalleryVideoError(true);
                    setGalleryVideoPlaying(false);
                    setGalleryVideoLoading(false);
                  }}
                  onPlaybackStatusUpdate={onGalleryVideoStatus}
                />
                {galleryVideoLoading ? (
                  <View pointerEvents="none" style={styles.fullscreenVideoHint}>
                    <ActivityIndicator color="#FFFFFF" size="large" />
                  </View>
                ) : galleryVideoError ? (
                  <View pointerEvents="none" style={styles.fullscreenVideoHint}>
                    <Feather name="refresh-cw" size={28} color="#FFFFFF" />
                  </View>
                ) : !galleryVideoPlaying ? (
                  <View pointerEvents="none" style={styles.fullscreenVideoHint}>
                    <Feather name="play" size={28} color="#FFFFFF" />
                  </View>
                ) : (
                  <View style={styles.fullscreenVideoChrome} pointerEvents="box-none">
                    <Pressable
                      style={styles.videoCtrlBtn}
                      onPress={(e) => {
                        e?.stopPropagation?.();
                        void toggleGalleryVideoMute();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={galleryVideoMuted ? "Unmute video" : "Mute video"}
                      testID="listing-fullscreen-video-mute"
                    >
                      <Feather
                        name={galleryVideoMuted ? "volume-x" : "volume-2"}
                        size={18}
                        color="#FFFFFF"
                      />
                    </Pressable>
                    <Text style={styles.videoClock}>
                      {formatVideoClock(galleryVideoPositionMs)} / {formatVideoClock(galleryVideoDurationMs)}
                    </Text>
                  </View>
                )}
              </Pressable>
            ) : (
              <View style={styles.fullscreenEmpty}>
                <ActivityIndicator color="#FFFFFF" />
              </View>
            )}
          </View>
          {media.length ? (
            <Text style={styles.fullscreenCounter}>
              {imageIndex + 1}/{media.length}
            </Text>
          ) : null}
        </View>
      </Modal>

      <Modal visible={boostMenuOpen} transparent animationType="fade" onRequestClose={() => setBoostMenuOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setBoostMenuOpen(false)}>
          <View style={styles.boostSheet}>
            <Text style={styles.sheetTitle}>Boost this product</Text>
            <Text style={styles.sheetSubtitle}>Choose how you want to promote this listing.</Text>
            <Pressable
              style={styles.sheetOption}
              onPress={() => {
                setBoostMenuOpen(false);
                router.push({ pathname: "/boost", params: { listingId: String(listingIdSafe) } });
              }}
            >
              <Feather name="zap" size={18} color={colors.flexaOrange} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetOptionTitle}>Boost Product Only</Text>
                <Text style={styles.sheetOptionSub}>Promote this product with its existing photos and information.</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.sheetOption}
              onPress={() => {
                setBoostMenuOpen(false);
                router.push({ pathname: "/boost-video", params: { listingId: String(listingIdSafe) } });
              }}
            >
              <Feather name="video" size={18} color={colors.flexaOrange} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetOptionTitle}>Boost Video</Text>
                <Text style={styles.sheetOptionSub}>Use an existing product video or upload a promotional video.</Text>
              </View>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={deleteConfirmOpen} transparent animationType="fade" onRequestClose={() => setDeleteConfirmOpen(false)}>
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Delete this product?</Text>
            <Text style={styles.dialogBody}>Are you sure you want to delete this product?</Text>
            <View style={styles.dialogActions}>
              <Pressable style={styles.dialogCancel} onPress={() => setDeleteConfirmOpen(false)}>
                <Text style={styles.dialogCancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.dialogDelete} onPress={() => void onDeleteProduct()}>
                <Text style={styles.dialogDeleteText}>
                  {ownerActionBusy === "delete" ? "Deleting..." : "Delete Product"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={statsOpen} transparent animationType="slide" onRequestClose={() => setStatsOpen(false)}>
        <View style={styles.dialogBackdrop}>
          <View style={styles.statsCard}>
            <View style={styles.statsHeader}>
              <Text style={styles.dialogTitle}>Product Statistics</Text>
              <Pressable onPress={() => setStatsOpen(false)}>
                <Feather name="x" size={20} color="#0F172A" />
              </Pressable>
            </View>
            {statsLoading ? (
              <ActivityIndicator color={colors.flexaGreen} style={{ marginVertical: 24 }} />
            ) : (
              <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
                <View style={styles.statsGrid}>
                  <View style={styles.statTile}>
                    <Text style={styles.statValue}>{listingAnalyticsRow?.views ?? listing?.viewCount ?? 0}</Text>
                    <Text style={styles.statLabel}>Product views</Text>
                  </View>
                  <View style={styles.statTile}>
                    <Text style={styles.statValue}>{listing?.favoriteCount ?? 0}</Text>
                    <Text style={styles.statLabel}>Favorites</Text>
                  </View>
                  <View style={styles.statTile}>
                    <Text style={styles.statValue}>{listingBoostTotals.impressions}</Text>
                    <Text style={styles.statLabel}>Promo impressions</Text>
                  </View>
                  <View style={styles.statTile}>
                    <Text style={styles.statValue}>{listingBoostTotals.clicks}</Text>
                    <Text style={styles.statLabel}>Promo clicks</Text>
                  </View>
                </View>
                <View style={styles.statsListCard}>
                  <Text style={styles.statsSectionTitle}>Available metrics</Text>
                  <Text style={styles.statsLine}>Unique visitors: Unavailable</Text>
                  <Text style={styles.statsLine}>Customer inquiries: Unavailable</Text>
                  <Text style={styles.statsLine}>Completed sales: Unavailable</Text>
                  <Text style={styles.statsLine}>Active promotional campaigns: {listingBoostRows.length}</Text>
                  <Text style={styles.statsLine}>
                    Promotional spend: {formatMoney(listingBoostTotals.spend, listing?.currency ?? "USD")}
                  </Text>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    position: "relative",
    paddingBottom: 10,
    backgroundColor: colors.flexaEmerald,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    zIndex: 50,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  headerLogo: { color: "#FFFFFF", fontWeight: "900", fontSize: 18, flex: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  cartBadge: {
    position: "absolute",
    right: -6,
    top: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  cartBadgeText: { color: "#fff", fontWeight: "800", fontSize: 12 },

  centeredError: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  errorText: { color: "#64748B", fontWeight: "700", textAlign: "center" },
  retryBtn: { marginTop: 14, backgroundColor: colors.flexaOrange, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
  retryBtnText: { color: "#fff", fontWeight: "900" },

  mediaCard: { paddingBottom: 4, gap: 6 },
  mediaMainWrap: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
    marginLeft: 0,
  },
  mediaPager: {
    zIndex: 0,
  },
  mediaOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    elevation: 20,
  },
  mediaMainImage: { width: "100%", height: "100%" },
  mediaPlaceholder: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  videoPlayOverlay: {
    position: "absolute",
    alignSelf: "center",
    top: "44%",
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(15,23,42,0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5,
  },
  videoOverlayPlayBtn: {
    position: "absolute",
    alignSelf: "center",
    top: "42%",
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(15,23,42,0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 30,
    elevation: 30,
  },
  videoExpandBtn: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(15,23,42,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoControlsRow: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  videoCtrlBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(15,23,42,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoClock: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    backgroundColor: "rgba(15,23,42,0.45)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
  },
  videoRetryText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 6,
  },
  fullscreenVideoChrome: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  mediaCounter: {
    position: "absolute",
    bottom: 12,
    right: 12,
    backgroundColor: "rgba(15,23,42,0.55)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 11,
    overflow: "hidden",
  },
  mediaNavBtn: {
    position: "absolute",
    top: "50%",
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(226,232,240,0.9)",
    zIndex: 21,
    elevation: 21,
  },
  mediaNavBtnDisabled: {
    opacity: 0.35,
  },

  thumbRow: { marginTop: 2, paddingHorizontal: 12 },
  thumbRowInner: { gap: THUMB_GAP, paddingHorizontal: 2 },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#F1F5F9",
    position: "relative",
  },
  thumbActive: { borderColor: colors.flexaOrange },
  thumbImg: { width: "100%", height: "100%" },
  thumbMissing: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E2E8F0",
  },
  thumbPlay: {
    position: "absolute",
    top: "35%",
    left: "35%",
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(15,23,42,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },

  tabs: { paddingHorizontal: 14, marginTop: 0 },
  tabRow: { flexDirection: "row", justifyContent: "space-between" },
  tabBtn: { flex: 1, alignItems: "center" },
  tabActiveWrap: { alignItems: "center", paddingVertical: 6, position: "relative" },
  tabText: { color: "#64748B", fontWeight: "600", fontSize: 14 },
  tabTextActive: { color: "#F97316", fontWeight: "700" },
  tabUnderline: { position: "absolute", bottom: -2, height: 2, width: 48, borderRadius: 2, backgroundColor: "#F97316" },

  panel: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8, gap: 6 },
  titlePriceBlock: { gap: 4 },
  title: { fontSize: 15, fontWeight: "700", color: "#0F172A", lineHeight: 20 },
  proofRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 },
  proofRating: { color: colors.flexaOrange, fontWeight: "800", fontSize: 12 },
  proofLink: { color: "#0F172A", fontWeight: "700", fontSize: 12, textDecorationLine: "underline" },
  proofMuted: { color: "#64748B", fontWeight: "600", fontSize: 12 },
  proofDot: { color: "#CBD5E1", fontWeight: "700", fontSize: 12 },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  price: { fontSize: 24, fontWeight: "800", color: "#0F172A", letterSpacing: -0.4, lineHeight: 28 },
  stockChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stockChipIn: { backgroundColor: colors.flexaEmeraldLight, borderColor: "#A7F3D0" },
  stockChipLow: { backgroundColor: "#FFF7ED", borderColor: "#FDBA74" },
  stockChipOut: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  stockChipText: { fontSize: 11, fontWeight: "700", color: "#0F172A" },

  serviceBlock: { gap: 6 },
  servicePills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  servicePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.flexaEmerald,
    backgroundColor: "#FFFFFF",
  },
  servicePillText: { color: colors.flexaEmeraldDark, fontSize: 11, fontWeight: "700" },

  specSection: { gap: 6 },
  specCarousel: { gap: 8, paddingRight: 4 },
  specCard: {
    width: 112,
    minHeight: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    gap: 4,
  },
  specCardLabel: { color: "#64748B", fontSize: 11, fontWeight: "600" },
  specCardValue: { color: "#0F172A", fontSize: 13, fontWeight: "800", lineHeight: 16 },

  /** Legacy hairline specs kept for any residual refs */
  specList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  specRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 7,
  },
  specRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  specLabel: { color: "#64748B", fontSize: 13, fontWeight: "500", flexShrink: 0 },
  specValue: {
    color: "#0F172A",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "right",
    flex: 1,
  },
  ownerPanel: {
    backgroundColor: colors.flexaEmeraldLight,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#A7F3D0",
  },
  ownerHeaderRow: { flexDirection: "row", gap: 6, alignItems: "center" },
  ownerTitle: {
    color: colors.flexaEmeraldDark,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  ownerActionsRow: { flexDirection: "row", gap: 6 },
  ownerActionHalf: { flex: 1, minWidth: 0 },
  ownerActionThird: { flex: 1, minWidth: 0 },
  ownerGhostBtn: {
    minHeight: 44,
    maxHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(15, 23, 42, 0.12)",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  ownerGhostText: {
    color: colors.flexaEmeraldDark,
    fontWeight: "700",
    fontSize: 13,
    flexShrink: 1,
  },
  ownerBoostBtn: {
    minHeight: 44,
    maxHeight: 48,
    borderRadius: 10,
    backgroundColor: colors.flexaOrange,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  ownerBoostText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
    flexShrink: 1,
  },
  ownerDangerBtn: {
    minHeight: 44,
    maxHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(185, 28, 28, 0.28)",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  ownerDangerText: {
    color: "#B91C1C",
    fontWeight: "700",
    fontSize: 13,
    flexShrink: 1,
  },

  seeMore: {
    marginTop: 4,
    color: colors.flexaEmerald,
    fontWeight: "800",
    fontSize: 13,
  },

  protectBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  protectText: { flex: 1, color: "#0B5F4B", fontWeight: "600", fontSize: 13 },
  infoRows: { gap: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#E2E8F0" },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  infoLabel: { flex: 1, color: "#64748B", fontSize: 13, fontWeight: "500" },
  infoValue: { color: "#0F172A", fontWeight: "700", fontSize: 13, maxWidth: "48%", textAlign: "right" },
  infoValueIn: { color: "#0B5F4B" },
  sellerCard: {
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    padding: 12,
    gap: 10,
  },
  sellerCardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  sellerStoreLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: "#0B5F4B",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 1,
  },
  sellerAvatar: { width: 40, height: 40, borderRadius: 20 },
  sellerAvatarEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: "#D1FAE5" },
  sellerNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  sellerName: { fontWeight: "800", fontSize: 15, color: "#0F172A", flexShrink: 1 },
  sellerMeta: { marginTop: 1, color: "#64748B", fontWeight: "500", fontSize: 12 },
  sellerActions: { flexDirection: "row", gap: 8 },
  sellerOutlineOrange: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1.5,
    borderColor: "#F97316",
    borderRadius: 10,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
  },
  sellerOutlineOrangeText: { color: "#F97316", fontWeight: "700", fontSize: 13 },
  sellerOutlineGreen: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1.5,
    borderColor: "#0B5F4B",
    borderRadius: 10,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
  },
  sellerOutlineGreenText: { color: "#0B5F4B", fontWeight: "700", fontSize: 13 },
  safetyActions: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "space-between",
  },
  safetyLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  safetyLinkText: { color: "#B45309", fontWeight: "700", fontSize: 12 },
  safetyLinkDanger: { color: "#B91C1C" },
  accordionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  accordionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  accordionLabel: { flex: 1, fontWeight: "700", fontSize: 14, color: "#0F172A" },
  accordionBody: { paddingBottom: 12, gap: 8 },
  reviewSummaryInline: { flexDirection: "row", alignItems: "center", gap: 4 },
  reviewSummaryScore: { fontSize: 18, fontWeight: "900", color: "#0F172A" },

  section: { gap: 4 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#94A3B8",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionBodyText: { color: "#334155", fontWeight: "400", lineHeight: 18, fontSize: 13 },
  shipList: { gap: 4 },
  shipRow: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 4 },
  shipTitle: { fontWeight: "600", color: "#0F172A", fontSize: 13 },
  shipSub: { fontSize: 11, color: "#64748B", fontWeight: "500", marginTop: 1 },
  shipPrice: { fontWeight: "600", color: "#0F172A", fontSize: 12 },

  distWrap: { gap: 10 },
  distHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  distAvgText: { fontWeight: "900", fontSize: 20, color: "#0F172A" },
  distRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  distStarTxt: { width: 12, fontWeight: "900", color: "#0F172A" },
  distPctTxt: { width: 42, textAlign: "right", fontWeight: "800", color: "#94A3B8", fontSize: 12 },
  distBarBg: { flex: 1, height: 10, backgroundColor: "#CBD5E1", borderRadius: 999, overflow: "hidden" },
  distBarFill: { height: 10, backgroundColor: "#F97316", borderRadius: 999 },

  seeAllLink: { color: "#F97316", fontWeight: "700", fontSize: 13 },

  similarRow: { gap: 10, paddingRight: 4 },
  similarGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  similarCard: { width: 128 },
  similarCardGrid: { width: "31%" },
  similarImageWrap: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
  },
  similarImage: { width: "100%", height: "100%" },
  similarImageEmpty: { alignItems: "center", justifyContent: "center" },
  similarTitle: { marginTop: 6, fontSize: 12, fontWeight: "600", color: "#0F172A", lineHeight: 16 },
  similarPrice: { marginTop: 2, fontSize: 13, fontWeight: "700", color: "#0F172A" },
  similarLoc: { marginTop: 2, fontSize: 11, fontWeight: "500", color: "#94A3B8" },

  reviewRow: { borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0", borderRadius: 12, padding: 12, gap: 6 },
  reviewTop: { flexDirection: "row", gap: 8, alignItems: "center" },
  reviewName: { fontWeight: "700", color: "#0F172A", fontSize: 13 },
  verifiedPill: { flexDirection: "row", gap: 4, alignItems: "center", backgroundColor: "#16a34a", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  verifiedPillText: { color: "#FFFFFF", fontWeight: "700", fontSize: 11 },
  reviewComment: { color: "#334155", fontWeight: "400", fontSize: 13, lineHeight: 18 },
  reviewDate: { color: "#94A3B8", fontWeight: "500", fontSize: 11 },

  purchaseBarWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E5E7EB",
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 6,
  },
  purchaseBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  contactOnlyBtn: {
    height: 48,
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: colors.flexaGreen,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  contactOnlyBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 15,
  },
  oosBanner: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  oosBannerText: {
    color: "#B91C1C",
    fontWeight: "800",
    fontSize: 14,
  },
  messageBtn: {
    width: 44,
    height: 44,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.flexaEmerald,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
    flexGrow: 0,
    flexShrink: 0,
  },
  qtyBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    width: 96,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#F8FAFC",
    flexGrow: 0,
    flexShrink: 0,
  },
  qtyBtn: { width: 34, height: 44, alignItems: "center", justifyContent: "center" },
  qtyBtnDisabled: { opacity: 0.4 },
  qtyGlyph: { fontSize: 18, fontWeight: "600", color: "#0F172A", lineHeight: 20 },
  qtyNum: {
    minWidth: 28,
    textAlign: "center",
    fontWeight: "700",
    color: "#0F172A",
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },

  addCartBtn: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
  },
  addCartBtnInCart: { backgroundColor: colors.flexaGreen },
  addCartText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },

  buyNowBtn: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  buyNowText: { color: "#FFFFFF", fontWeight: "700", fontSize: 12 },
  buyNowPrice: { color: "#FFFFFF", fontWeight: "600", fontSize: 11, opacity: 0.95, marginTop: 1 },
  btnDisabled: { opacity: 0.45 },
  offerBtn: {
    width: "100%",
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  offerBtnText: { color: "#0F172A", fontWeight: "800", fontSize: 13 },
  offerModalRoot: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  offerModalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 10,
    paddingBottom: 32,
  },
  offerModalTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  offerModalHint: { fontSize: 13, color: "#64748B", lineHeight: 18 },
  offerInput: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  offerCancel: {
    textAlign: "center",
    color: "#64748B",
    fontWeight: "700",
    marginTop: 4,
    paddingVertical: 8,
  },

  fullscreenRoot: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "center", alignItems: "center" },
  fullscreenClose: { position: "absolute", top: 56, right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center", zIndex: 2 },
  fullscreenStage: {
    width: "100%",
    height: "70%",
    marginTop: 48,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#0F172A",
  },
  fullscreenImg: { ...StyleSheet.absoluteFillObject },
  fullscreenZoomContent: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  fullscreenEmpty: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  fullscreenVideoHint: {
    position: "absolute",
    alignSelf: "center",
    top: "45%",
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(15,23,42,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  fullscreenNav: {
    position: "absolute",
    top: "50%",
    marginTop: -23,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 30,
    elevation: 30,
  },
  fullscreenCounter: { position: "absolute", bottom: 64, color: "#FFFFFF", fontWeight: "800" },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.55)",
    justifyContent: "flex-end",
  },
  boostSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  sheetTitle: { fontSize: 18, fontWeight: "900", color: "#0F172A" },
  sheetSubtitle: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  sheetOption: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  sheetOptionTitle: { fontSize: 15, fontWeight: "900", color: "#0F172A" },
  sheetOptionSub: { fontSize: 12, color: "#64748B", marginTop: 2, lineHeight: 18 },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  dialogCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  dialogTitle: { fontSize: 18, fontWeight: "900", color: "#0F172A" },
  dialogBody: { fontSize: 14, color: "#475569", lineHeight: 21 },
  dialogActions: { flexDirection: "row", gap: 10 },
  dialogCancel: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  dialogCancelText: { color: "#0F172A", fontWeight: "800" },
  dialogDelete: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center",
  },
  dialogDeleteText: { color: "#FFFFFF", fontWeight: "900" },
  statsCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  statsHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statTile: {
    width: "48%",
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
  },
  statValue: { fontSize: 20, fontWeight: "900", color: colors.flexaGreen },
  statLabel: { marginTop: 4, fontSize: 12, color: "#64748B", fontWeight: "700" },
  statsListCard: {
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 6,
  },
  statsSectionTitle: { fontSize: 14, fontWeight: "900", color: "#0F172A" },
  statsLine: { fontSize: 13, color: "#475569", fontWeight: "600" },
});

