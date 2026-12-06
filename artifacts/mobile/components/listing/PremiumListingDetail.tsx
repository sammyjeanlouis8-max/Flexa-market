import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Video, ResizeMode } from "expo-av";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchListing, getApiBase, type Listing } from "@/lib/api";
import { isDominicanListingCountry } from "@/lib/checkoutApi";
import {
  addFavorite,
  isFavorite,
  removeFavorite,
} from "@/lib/favoritesApi";
import { cleanListingImageUrls } from "@/lib/listingImages";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { createConversation } from "@/lib/chatApi";
import colors from "@/constants/colors";
import { formatMoney } from "@/lib/orderUi";
import { deleteListing, setListingVisibility } from "@/lib/sellerListingsApi";
import { fetchSellerAnalytics, type SellerAnalytics } from "@/lib/sellerAnalyticsApi";
import { fetchBoostAnalytics, type BoostAnalyticsSummary } from "@/lib/boostApi";
import { blockUser, reportListing, reportUser } from "@/lib/videosApi";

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

  const mainHeight = Math.min(winH * 0.48, 460);

  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [imageIndex, setImageIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [favorited, setFavorited] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [purchaseBusy, setPurchaseBusy] = useState(false);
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

  // Fullscreen media viewer (images + promo video with poster).
  const [fullscreen, setFullscreen] = useState(false);
  const galleryRef = useRef<ScrollView>(null);

  const media: GalleryItem[] = useMemo(() => {
    if (!listing) return [];
    const items: GalleryItem[] = [];
    const images = cleanListingImageUrls(listing.images ?? []);
    // Images first so the primary frame always has a photo; promo video follows.
    for (const uri of images) {
      items.push({ type: "image", uri });
    }
    const poster = images[0];
    const promoVideo = (listing as any).boostVideoUrl || listing.listingVideoUrl;
    const promoResolved = promoVideo ? resolveMediaUrl(promoVideo) : null;
    if (promoResolved) items.push({ type: "video", uri: promoResolved, poster });
    return items;
  }, [listing]);

  // Keep index in range when listing / media list changes (avoids empty black frame).
  useEffect(() => {
    if (!media.length) {
      if (imageIndex !== 0) setImageIndex(0);
      return;
    }
    if (imageIndex >= media.length) setImageIndex(media.length - 1);
  }, [media.length, imageIndex]);

  // Prefetch neighbors so next/prev in lightbox rarely flashes black.
  useEffect(() => {
    if (!media.length) return;
    const uris = [media[imageIndex], media[(imageIndex + 1) % media.length], media[(imageIndex - 1 + media.length) % media.length]]
      .filter(Boolean)
      .map((item) => (item!.type === "image" ? item!.uri : item!.poster || item!.uri))
      .filter(Boolean);
    void Image.prefetch(uris);
  }, [media, imageIndex]);

  const current = media[imageIndex] ?? null;
  const stepGallery = useCallback(
    (delta: number) => {
      if (media.length <= 1) return;
      setImageIndex((i) => {
        const next = (i + delta + media.length) % media.length;
        galleryRef.current?.scrollTo({ x: next * winW, animated: true });
        return next;
      });
    },
    [media.length, winW],
  );

  useEffect(() => {
    galleryRef.current?.scrollTo({ x: imageIndex * winW, animated: false });
  }, [imageIndex, winW]);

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
    setLoading(true);
    setError(null);
    setImageIndex(0);
    setQty(1);
    (async () => {
      try {
        const countryParam = country || user?.country || "Haiti";
        const data = await fetchListing(listingId, { token, country: countryParam });
        setListing(data);
        if (token) {
          const liked = await isFavorite(listingId, { token });
          setFavorited(liked);
        } else {
          setFavorited(false);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not load listing";
        setError(
          /country|required/i.test(msg)
            ? "Select a marketplace country to view this product, then try again."
            : /not found/i.test(msg)
              ? "This product is unavailable or was removed."
              : msg,
        );
      } finally {
        setLoading(false);
      }
    })();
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
          void reportUser(listing.sellerId!, "Seller reported from listing PDP", { token: token! })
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
            void blockUser(listing.sellerId!, { token: token! })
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
    try {
      const conv = await createConversation({ listingId, sellerId: listing.sellerId }, { token });
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      Alert.alert("Chat", e instanceof Error ? e.message : "Could not start conversation");
    }
  };

  const canPurchase =
    !!listing &&
    !!listingId &&
    listing.sellerId &&
    !isOwnListing &&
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
    router.push({ pathname: "/stripe-checkout", params: { listingId: String(listingId) } });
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
            colors={["#2F1B68", "#6D28D9"]}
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
          colors={["#2F1B68", "#6D28D9"]}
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
          <View style={[styles.mediaMainWrap, { height: mainHeight, width: winW }]}>
            {media.length ? (
              <ScrollView
                ref={galleryRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                onMomentumScrollEnd={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
                  const page = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, winW));
                  if (page >= 0 && page < media.length) setImageIndex(page);
                }}
              >
                {media.map((item, idx) => (
                  <Pressable
                    key={`${item.type}-${idx}-${item.uri}`}
                    onPress={() => setFullscreen(true)}
                    style={{ width: winW, height: mainHeight }}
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
                        {item.poster ? (
                          <Image
                            recyclingKey={item.poster}
                            source={{ uri: item.poster }}
                            style={StyleSheet.absoluteFillObject}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "#0F172A" }]} />
                        )}
                        <Video
                          source={{ uri: item.uri }}
                          style={StyleSheet.absoluteFillObject}
                          posterSource={item.poster ? { uri: item.poster } : undefined}
                          usePoster={Boolean(item.poster)}
                          useNativeControls
                          resizeMode={ResizeMode.COVER}
                          shouldPlay={false}
                          isLooping={false}
                        />
                        <View style={styles.videoPlayOverlay}>
                          <Feather name="play" size={20} color="#FFFFFF" />
                        </View>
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

            {media.length ? (
              <Text style={styles.mediaCounter}>
                {imageIndex + 1} / {media.length}
              </Text>
            ) : null}

            {media.length > 1 ? (
              <>
                <Pressable
                  onPress={() => stepGallery(-1)}
                  style={[styles.mediaNavBtn, { left: 10 }]}
                  accessibilityLabel="Previous photo"
                >
                  <Feather name="chevron-left" size={16} color="#0F172A" />
                </Pressable>
                <Pressable
                  onPress={() => stepGallery(1)}
                  style={[styles.mediaNavBtn, { right: 10 }]}
                  accessibilityLabel="Next photo"
                >
                  <Feather name="chevron-right" size={16} color="#0F172A" />
                </Pressable>
              </>
            ) : null}
          </View>

          {media.length > 1 ? (
            <ScrollView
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
                    onPress={() => setImageIndex(idx)}
                    style={[styles.thumb, isSel && styles.thumbActive]}
                  >
                    <Image source={{ uri }} style={styles.thumbImg} contentFit="cover" />
                    {item.type === "video" ? (
                      <View style={styles.thumbPlay}>
                        <Feather name="play" size={12} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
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
            <Text style={styles.price}>{money}</Text>
            <Text style={styles.title}>{listing.title}</Text>

            <View style={styles.infoCards}>
              <View style={styles.infoCard}>
                <Feather name="check-circle" size={16} color="#F97316" />
                <Text style={styles.infoLabel}>Condition</Text>
                <Text style={styles.infoValue}>{conditionLabel(listing.condition) ?? "—"}</Text>
              </View>
              <View style={styles.infoCard}>
                <Feather name="tag" size={16} color="#F97316" />
                <Text style={styles.infoLabel}>Category</Text>
                <Text style={styles.infoValue}>{listing.category ?? "—"}</Text>
              </View>
              {listing.itemSize ? (
                <View style={styles.infoCard}>
                  <Feather name={"ruler" as any} size={16} color="#F97316" />
                  <Text style={styles.infoLabel}>Size</Text>
                  <Text style={styles.infoValue}>{listing.itemSize}</Text>
                </View>
              ) : null}
              <View style={styles.infoCard}>
                <Feather name="map-pin" size={16} color="#F97316" />
                <Text style={styles.infoLabel}>Location</Text>
                <Text style={styles.infoValue}>{listing.city ?? listing.location ?? listing.country ?? "—"}</Text>
              </View>
              <View style={styles.infoCard}>
                <Feather name="package" size={16} color="#F97316" />
                <Text style={styles.infoLabel}>Availability</Text>
                <Text style={styles.infoValue}>
                  {listing.status === "removed"
                    ? "Hidden"
                    : listing.moderationStatus === "pending"
                      ? "Under Review"
                      : listing.moderationStatus === "rejected"
                        ? "Rejected"
                        : availability.status === "in"
                    ? "In Stock"
                    : availability.status === "low"
                      ? "Low Stock"
                      : availability.status === "out"
                        ? "Out of Stock"
                        : "Unavailable"}
                </Text>
              </View>
            </View>

            {isOwnListing ? (
              <View style={styles.ownerPanel}>
                <View style={styles.ownerHeaderRow}>
                  <View style={styles.ownerIconWrap}>
                    <Feather name="package" size={20} color={colors.flexaGreen} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ownerTitle}>Your Product</Text>
                    <Text style={styles.ownerSubtitle}>You are the owner of this product.</Text>
                  </View>
                </View>

                <View style={styles.ownerActionsRow}>
                  <Pressable style={[styles.ownerGhostBtn, styles.ownerActionHalf]} onPress={onEditProduct}>
                    <Feather name="edit-2" size={18} color={colors.flexaGreen} />
                    <Text style={styles.ownerGhostText}>Edit Product</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.ownerBoostBtn, styles.ownerActionHalf]}
                    onPress={() => setBoostMenuOpen(true)}
                  >
                    <Feather name="zap" size={18} color="#FFFFFF" />
                    <Text style={styles.ownerBoostText}>Boost</Text>
                    <Feather name="chevron-down" size={18} color="#FFFFFF" />
                  </Pressable>
                </View>

                <View style={styles.ownerActionsRow}>
                  <Pressable
                    style={[styles.ownerGhostBtn, styles.ownerActionThird]}
                    onPress={() => void onToggleVisibility()}
                    disabled={ownerActionBusy === "hide"}
                  >
                    <Feather
                      name={listing.status === "removed" ? "eye" : "eye-off"}
                      size={18}
                      color={colors.flexaGreen}
                    />
                    <Text style={styles.ownerGhostText}>
                      {listing.status === "removed" ? "Unhide" : "Hide"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.ownerDangerBtn, styles.ownerActionThird]}
                    onPress={() => setDeleteConfirmOpen(true)}
                    disabled={ownerActionBusy === "delete"}
                  >
                    <Feather name="trash-2" size={18} color="#DC2626" />
                    <Text style={styles.ownerDangerText}>Delete</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.ownerGhostBtn, styles.ownerActionThird]}
                    onPress={() => void onOpenStatistics()}
                  >
                    <Feather name="bar-chart-2" size={18} color={colors.flexaGreen} />
                    <Text style={styles.ownerGhostText}>Statistics</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={styles.sellerCard}>
              <View style={styles.sellerTop}>
                {seller?.avatar ? (
                  <Image source={{ uri: seller.avatar }} style={styles.sellerAvatar} contentFit="cover" />
                ) : (
                  <View style={[styles.sellerAvatar, styles.sellerAvatarEmpty]}>
                    <Feather name="user" size={18} color="#94A3B8" />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.sellerNameRow}>
                    <Text style={styles.sellerName} numberOfLines={1}>
                      {seller?.name ?? "Seller"}
                    </Text>
                    {sellerVerified ? <Feather name="check-circle" size={14} color="#3B82F6" /> : null}
                  </View>
                  <Text style={styles.sellerMeta} numberOfLines={1}>
                    ★ {Number(seller?.rating ?? 0).toFixed(1)} ({seller?.reviewCount ?? sellerReviewsCount ?? 0}) ·{" "}
                    {seller?.totalSales ?? 0} sales
                  </Text>
                </View>
                <Pressable style={styles.viewProfileBtn} onPress={() => router.push(`/shop/${listing.sellerId}`)}>
                  <Text style={styles.viewProfileBtnText}>Profile</Text>
                </Pressable>
              </View>
              {!isOwnListing ? (
                <Pressable style={styles.messageBtn} onPress={() => void onMessageSeller()}>
                  <Feather name="message-circle" size={16} color="#0F172A" />
                  <Text style={styles.messageBtnText}>Message seller</Text>
                </Pressable>
              ) : null}
              {!isOwnListing ? (
                <View style={styles.safetyActions} testID="pdp-safety-actions">
                  <Pressable style={styles.safetyLink} onPress={onReportListing} testID="pdp-report-listing">
                    <Feather name="flag" size={13} color="#B45309" />
                    <Text style={styles.safetyLinkText}>Report listing</Text>
                  </Pressable>
                  <Pressable style={styles.safetyLink} onPress={onReportSeller} testID="pdp-report-seller">
                    <Feather name="alert-circle" size={13} color="#B45309" />
                    <Text style={styles.safetyLinkText}>Report seller</Text>
                  </Pressable>
                  <Pressable style={styles.safetyLink} onPress={onBlockSeller} testID="pdp-block-seller">
                    <Feather name="slash" size={13} color="#B91C1C" />
                    <Text style={[styles.safetyLinkText, { color: "#B91C1C" }]}>Block user</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Description</Text>
              <Text style={styles.sectionBodyText}>
                {listing.description?.trim() ? listing.description.trim() : "—"}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Shipping</Text>
              {shippingOptions.length ? (
                <View style={styles.shipList}>
                  {shippingOptions.map((opt, idx) => (
                    <View key={idx} style={styles.shipRow}>
                      <Feather name="truck" size={16} color="#0F172A" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.shipTitle}>{opt.title}</Text>
                        <Text style={styles.shipSub}>
                          {opt.days[0]}–{opt.days[1]} business days
                        </Text>
                      </View>
                      <Text style={styles.shipPrice}>{opt.priceLabel}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.sectionBodyText}>Shipping will be calculated during checkout.</Text>
              )}
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Returns</Text>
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

            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Reviews</Text>
                <Pressable onPress={() => setTab("reviews")}>
                  <Text style={styles.seeAllLink}>See all</Text>
                </Pressable>
              </View>
              {sellerReviews && sellerReviews.length ? (
                <RatingDistributionBars reviews={sellerReviews} average={sellerReviewsAvg} />
              ) : (
                <Text style={styles.sectionBodyText}>No reviews yet.</Text>
              )}
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Similar</Text>
                <Pressable onPress={() => setTab("similar")}>
                  <Text style={styles.seeAllLink}>See all</Text>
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
        <View style={[styles.purchaseBar, { paddingBottom: Math.max(10, insets.bottom) }]}>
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
          >
            <Feather name="shopping-cart" size={16} color="#FFFFFF" />
            <Text style={styles.addCartText}>{inCart ? "In cart" : "Add to cart"}</Text>
          </Pressable>

          <Pressable
            style={[styles.buyNowBtn, soldOut && styles.btnDisabled]}
            onPress={() => onBuyNow()}
            disabled={soldOut || !canPurchase}
          >
            <Text style={styles.buyNowText}>Buy now</Text>
            <Text style={styles.buyNowPrice}>{lineTotalMoney}</Text>
          </Pressable>
        </View>
      ) : null}

      <Modal visible={fullscreen} transparent animationType="fade" onRequestClose={() => setFullscreen(false)}>
        <View style={styles.fullscreenRoot}>
          <Pressable style={styles.fullscreenClose} onPress={() => setFullscreen(false)} accessibilityLabel="Close">
            <Feather name="x" size={24} color="#FFFFFF" />
          </Pressable>
          {media.length > 1 ? (
            <>
              <Pressable
                style={[styles.fullscreenNav, { left: 14 }]}
                onPress={() => stepGallery(-1)}
                accessibilityLabel="Previous photo"
              >
                <Feather name="chevron-left" size={28} color="#0F172A" />
              </Pressable>
              <Pressable
                style={[styles.fullscreenNav, { right: 14 }]}
                onPress={() => stepGallery(1)}
                accessibilityLabel="Next photo"
              >
                <Feather name="chevron-right" size={28} color="#0F172A" />
              </Pressable>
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
              <View style={styles.fullscreenImg}>
                {current.poster ? (
                  <Image
                    key={`fs-poster-${current.poster}`}
                    recyclingKey={`fs-poster-${current.poster}`}
                    source={{ uri: current.poster }}
                    style={StyleSheet.absoluteFillObject}
                    contentFit="contain"
                  />
                ) : null}
                <Video
                  key={`fs-vid-${current.uri}`}
                  source={{ uri: current.uri }}
                  style={StyleSheet.absoluteFillObject}
                  posterSource={current.poster ? { uri: current.poster } : undefined}
                  usePoster={Boolean(current.poster)}
                  useNativeControls
                  shouldPlay={false}
                  resizeMode={ResizeMode.CONTAIN}
                />
                <View pointerEvents="none" style={styles.fullscreenVideoHint}>
                  <Feather name="play" size={28} color="#FFFFFF" />
                </View>
              </View>
            ) : (
              <View style={styles.fullscreenEmpty}>
                <ActivityIndicator color="#FFFFFF" />
              </View>
            )}
          </View>
          {media.length ? (
            <Text style={styles.fullscreenCounter}>
              {imageIndex + 1} / {media.length}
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
    backgroundColor: colors.flexaGreen,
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

  mediaCard: { paddingBottom: 8, gap: 8 },
  mediaMainWrap: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
    marginLeft: 0,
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
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(15,23,42,0.45)",
    alignItems: "center",
    justifyContent: "center",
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
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(226,232,240,0.9)",
    zIndex: 2,
  },

  thumbRow: { marginTop: 2, paddingHorizontal: 12 },
  thumbRowInner: { gap: 8, paddingHorizontal: 2 },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#F1F5F9",
    position: "relative",
  },
  thumbActive: { borderColor: colors.flexaOrange },
  thumbImg: { width: "100%", height: "100%" },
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

  tabs: { paddingHorizontal: 14, marginTop: 2 },
  tabRow: { flexDirection: "row", justifyContent: "space-between" },
  tabBtn: { flex: 1, alignItems: "center" },
  tabActiveWrap: { alignItems: "center", paddingVertical: 8, position: "relative" },
  tabText: { color: "#64748B", fontWeight: "600", fontSize: 14 },
  tabTextActive: { color: "#F97316", fontWeight: "700" },
  tabUnderline: { position: "absolute", bottom: -2, height: 2, width: 48, borderRadius: 2, backgroundColor: "#F97316" },

  panel: { padding: 14, gap: 14 },
  price: { fontSize: 24, fontWeight: "700", color: "#0F172A", letterSpacing: -0.3 },
  title: { fontSize: 16, fontWeight: "600", color: "#0F172A", lineHeight: 22 },

  infoCards: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  infoCard: {
    width: "48%",
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    gap: 2,
  },
  infoLabel: { color: "#94A3B8", fontSize: 11, fontWeight: "600" },
  infoValue: { color: "#0F172A", fontSize: 13, fontWeight: "600" },
  ownerPanel: {
    backgroundColor: "#F5F3FF",
    borderRadius: 24,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#E9D5FF",
  },
  ownerHeaderRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  ownerIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  ownerTitle: { color: colors.flexaGreen, fontSize: 26, fontWeight: "900" },
  ownerSubtitle: { color: colors.flexaGreen, fontSize: 14, fontWeight: "600" },
  ownerActionsRow: { flexDirection: "row", gap: 10 },
  ownerActionHalf: { flex: 1 },
  ownerActionThird: { flex: 1 },
  ownerGhostBtn: {
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#A855F7",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 10,
  },
  ownerGhostText: { color: colors.flexaGreen, fontWeight: "900", fontSize: 15 },
  ownerBoostBtn: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.flexaOrange,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 10,
  },
  ownerBoostText: { color: "#FFFFFF", fontWeight: "900", fontSize: 15 },
  ownerDangerBtn: {
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#FCA5A5",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 10,
  },
  ownerDangerText: { color: "#DC2626", fontWeight: "900", fontSize: 15 },

  sellerCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 10,
  },
  sellerTop: { flexDirection: "row", gap: 10, alignItems: "center" },
  sellerAvatar: { width: 36, height: 36, borderRadius: 18 },
  sellerAvatarEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: "#E2E8F0" },
  sellerNameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  sellerName: { fontWeight: "700", fontSize: 14, color: "#0F172A", flexShrink: 1 },
  sellerMeta: { marginTop: 2, color: "#64748B", fontWeight: "500", fontSize: 12 },
  viewProfileBtn: {
    borderWidth: 1,
    borderColor: "#FDBA74",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  viewProfileBtnText: { color: "#F97316", fontWeight: "700", fontSize: 12 },

  messageBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
  },
  messageBtnText: { fontWeight: "600", color: "#0F172A", fontSize: 14 },
  safetyActions: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "space-between",
  },
  safetyLink: { flexDirection: "row", alignItems: "center", gap: 4 },
  safetyLinkText: { color: "#B45309", fontWeight: "700", fontSize: 12 },

  section: { gap: 8 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#94A3B8",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionBodyText: { color: "#334155", fontWeight: "400", lineHeight: 20, fontSize: 14 },
  shipList: { gap: 8 },
  shipRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6 },
  shipTitle: { fontWeight: "600", color: "#0F172A", fontSize: 14 },
  shipSub: { fontSize: 12, color: "#64748B", fontWeight: "500", marginTop: 2 },
  shipPrice: { fontWeight: "600", color: "#0F172A", fontSize: 13 },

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

  purchaseBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 8,
    backgroundColor: "#FFFFFF",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  qtyBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    width: 108,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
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
  fullscreenNav: { position: "absolute", top: "50%", width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", zIndex: 2 },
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

