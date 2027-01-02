import { newCheckoutAttempt } from "@/lib/checkoutAttempt";
import { isContactOnlyListing } from "../../../../lib/marketplace-policy/contact-only.mjs";
import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useSEO } from "@/hooks/useSEO";
import { useRoute, useLocation, Link } from "wouter";
import { Heart, MapPin, Star, MessageCircle, Tag, Zap, ArrowLeft, ChevronLeft, ChevronRight, Pencil, Trash2, Globe, Phone, CreditCard, Banknote, BadgeCheck, Share2, Copy, CheckCircle2, Shield, Gift, Ticket, Play, Film, Volume2, VolumeX, ShoppingCart, Truck, Users, Search, AlertTriangle, Send, ImageIcon, MoreHorizontal, Maximize2, Headphones, Minus, Plus, RefreshCw, BarChart2, Eye, EyeOff } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useGetListing, useGetListings, useAddFavorite, useRemoveFavorite, useCreateConversation, useCreateOffer, useDeleteListing, getGetListingQueryKey, getGetFavoritesQueryKey, getGetListingsQueryKey, getGetFeaturedListingsQueryKey, getGetUserListingsQueryKey } from "@workspace/api-client-react";
import ListingCard from "@/components/ListingCard";
import { useAuth } from "@/contexts/auth";
import { useCart } from "@/contexts/cart";
import { useAuthRequired } from "@/components/auth/AuthRequiredModal";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import CommentsSection from "@/components/CommentsSection";
import ProductEngagementBar from "@/components/ProductEngagementBar";
import CommissionBreakdown, { type Quote } from "@/components/CommissionBreakdown";
import ShareMenu from "@/components/ShareMenu";
import { useTranslation } from "react-i18next";
import { useViewTracker, formatViewCount } from "@/hooks/useViewTracker";
import { formatPrice, useExchangeRate, htgToUsd, dopToUsd } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { readSavedCheckoutAddress, saveCheckoutAddress } from "@/lib/savedCheckoutAddress";
import { persistCheckoutAddress, type SavedUserAddress } from "@/lib/userAddressesApi";
import { SavedAddressPicker } from "@/components/checkout/SavedAddressPicker";
import { evaluateDeliveryEligibility } from "@/lib/deliveryEligibility";

import { listingCarriersForCountry } from "@/lib/listingCarriers";
import { listingImageProps } from "@/lib/listingImage";
import { cleanListingImageUrls } from "@/lib/listingImages";
import { toPlayableProductVideoUrl } from "@/lib/boostedDealVideo";
import { AdaptiveVideoPlayer } from "@/components/media/AdaptiveVideoPlayer";
import {
  consumeMarketplaceBackPath,
  markBackNavigation,
  markScrollRestore,
} from "@/lib/marketplaceNavHistory";
import {
  CheckoutOutlineButton,
  CheckoutPrimaryButton,
  CheckoutStepper,
  GlassCard,
  PaymentSuccessPanel,
  ProcessingPaymentPanel,
  PromoHero,
  RadioDot,
} from "@/components/checkout/CheckoutPrimitives";
import { CheckoutProductBackdrop } from "@/components/checkout/CheckoutProductBackdrop";
import { StripeEmbeddedCheckout } from "@/components/checkout/StripeEmbeddedCheckout";
import { fetchStripeConfig, type StripeCapabilities } from "@/lib/stripeBrowser";

function isLocalDeliveryCountry(country: string | null | undefined) {
  return country === "Haiti" || country === "Dominican Republic";
}

// Weight-based carrier rate estimates (USD). Uses billableWeight = max(actual, DIM).
function calcCarrierRate(carrier: string, lbs: number): number {
  type Tier = [number, number];
  const tables: Record<string, Tier[]> = {
    "USPS":  [[0.5,12],[1,16],[2,22],[5,32],[10,50],[20,75],[50,105],[Infinity,140]],
    "FedEx": [[0.5,18],[1,22],[2,30],[5,45],[10,68],[20,100],[50,145],[Infinity,185]],
    "UPS":   [[0.5,17],[1,21],[2,28],[5,42],[10,63],[20,95],[50,138],[Infinity,175]],
    "DHL":   [[0.5,20],[1,25],[2,34],[5,50],[10,75],[20,110],[50,158],[Infinity,200]],
  };
  const tiers = tables[carrier];
  if (!tiers) return 0;
  for (const [maxW, price] of tiers) {
    if (lbs <= maxW) return price;
  }
  return 0;
}

export default function ListingDetail() {
  const [, params] = useRoute("/listings/:id");
  const id = parseInt(params?.id ?? "0", 10);
  const [, setLocation] = useLocation();
  const { user, token } = useAuth();
  const { requireAuth } = useAuthRequired();
  const {
    country: shoppingCountry,
    guestLocation,
    detecting: shoppingDetecting,
    setGuestCountry,
  } = useShoppingLocation();
  const deliveryDestination =
    (user?.location && user.location.trim()) ||
    (guestLocation?.manual && guestLocation.city?.trim()) ||
    null;
  const { addItem, removeItem, isInCart, updateQuantity, items: cartItems } = useCart();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Dynamic SEO — filled once listing data loads (see below after useGetListing)

  const [imgIndex, setImgIndex] = useState(0);
  // ── Pinch-to-zoom / double-tap-to-zoom state ──────────────────────────────
  const [zoom, setZoom]   = useState(1);
  const [panX, setPanX]   = useState(0);
  const [panY, setPanY]   = useState(0);
  const heroRef           = useRef<HTMLDivElement>(null);
  const thumbRailRef      = useRef<HTMLDivElement>(null);
  const zoomLive          = useRef(1);   // live value during gesture (avoids stale closures)
  const panLive           = useRef({ x: 0, y: 0 });
  const pinchRef          = useRef<{ dist: number; z0: number } | null>(null);
  const panStartRef       = useRef<{ ox: number; oy: number } | null>(null);
  const swipeStartXRef    = useRef<number | null>(null);
  const lastTapRef        = useRef(0);
  const [restockOpen, setRestockOpen] = useState(false);
  const [restockQty, setRestockQty] = useState("10");
  const [restocking, setRestocking] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [removeVideoConfirmOpen, setRemoveVideoConfirmOpen] = useState(false);
  const [removeVideoLoading, setRemoveVideoLoading] = useState(false);
  const [adminActioning, setAdminActioning] = useState<"approve" | "reject" | "delete" | null>(null);
  const [adminConfirmAction, setAdminConfirmAction] = useState<"reject" | "delete" | null>(null);
  const [adminReason, setAdminReason] = useState("");
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState("");
  const [offerMsg, setOfferMsg] = useState("");
  const [offerSent, setOfferSent] = useState(false);
  const [buyNowOpen, setBuyNowOpen] = useState(false);
  // Offer price override — set when arriving from Offers page with an accepted offer
  const [offerPriceOverride, setOfferPriceOverride] = useState<number | null>(null);
  const [offerIdForPurchase, setOfferIdForPurchase] = useState<number | null>(null);
  const [payStep, setPayStep] = useState<"promo" | "address" | "delivery" | "select" | "review" | "processing" | "stripe_embed" | "usdt" | "moncash" | "natcash" | "wallet" | "friend">("promo");
  const [selectedPayMethod, setSelectedPayMethod] = useState<"stripe" | "wallet" | "klarna" | "afterpay_clearpay" | "affirm" | "usdt" | "friend" | null>(null);
  const [stripeEmbed, setStripeEmbed] = useState<{
    clientSecret: string;
    publishableKey: string;
    capabilities?: StripeCapabilities | null;
  } | null>(null);
  const [stripeCaps, setStripeCaps] = useState<StripeCapabilities | null>(null);
  const [addressEditMode, setAddressEditMode] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [shipApartment, setShipApartment] = useState("");
  const [shipCountry, setShipCountry] = useState("");
  const [lastPaidMethod, setLastPaidMethod] = useState<string>("Stripe");
  const [lastTransactionId, setLastTransactionId] = useState<string>("");
  const [walletPayLoading, setWalletPayLoading] = useState(false);
  const [friendQuery, setFriendQuery] = useState("");
  const [friendSearching, setFriendSearching] = useState(false);
  const [friendResults, setFriendResults] = useState<Array<{id: number; name: string; avatar: string|null; country: string|null}>>([]);
  const [friendRecipient, setFriendRecipient] = useState<{id: number; name: string; avatar: string|null} | null>(null);
  const [friendConfirmOpen, setFriendConfirmOpen] = useState(false);
  const [friendSending, setFriendSending] = useState(false);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [payDone, setPayDone] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const stripeAttempt = useRef<string | null>(null);
  useEffect(() => {
    if (!buyNowOpen) stripeAttempt.current = null;
  }, [buyNowOpen]);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [bnplLoading, setBnplLoading] = useState<string | null>(null);
  const [bnplEligible, setBnplEligible] = useState<boolean | null>(null);
  const [bnplSettings, setBnplSettings] = useState<{ klarnaEnabled: boolean; affirmEnabled: boolean; afterpayEnabled: boolean } | null>(null);
  // Address autocomplete
  const [streetSuggestions, setStreetSuggestions] = useState<Array<{ display_name: string; address: { road?: string; suburb?: string; city?: string; town?: string; village?: string; state?: string; postcode?: string; country?: string } }>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const streetDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [usdtTxHash, setUsdtTxHash] = useState("");
  const [mobileMoneyTxId, setMobileMoneyTxId] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  // Shipping form state — persisted to localStorage so a half-filled checkout
  // survives navigation. The key is per-listing so distinct orders don't collide.
  const formKey = `flexamarket_checkout_${id}`;
  const readForm = () => {
    try { return JSON.parse(localStorage.getItem(formKey) ?? "{}"); } catch { return {}; }
  };
  const saved = readForm();
  const [shipName,   setShipName]   = useState<string>(saved.shipName   ?? "");
  const [shipPhone,  setShipPhone]  = useState<string>(saved.shipPhone  ?? "");
  const [shipEmail,  setShipEmail]  = useState<string>(saved.shipEmail  ?? "");
  const [shipStreet, setShipStreet] = useState<string>(saved.shipStreet ?? "");
  const [shipCity,   setShipCity]   = useState<string>(saved.shipCity   ?? "");
  const [shipRegion, setShipRegion] = useState<string>(saved.shipRegion ?? "");
  const [shipZip,    setShipZip]    = useState<string>(saved.shipZip    ?? "");
  const [displayViewCount, setDisplayViewCount] = useState<number | null>(null);
  const [videoMuted, setVideoMuted] = useState(true);
  // Must stay above every loading/not-found return. Safari can briefly put the
  // cached listing query back into a loading state during browser back/forward
  // navigation; declaring this hook below that return changes the hook count.
  const [failedMediaUrls, setFailedMediaUrls] = useState<Set<string>>(new Set());
  const [pdpTab, setPdpTab] = useState<"details" | "specs" | "reviews" | "qa">("details");
  const [pdpSearchQ, setPdpSearchQ] = useState("");
  const [galleryFullscreen, setGalleryFullscreen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const pdpTabsRef = useRef<HTMLDivElement>(null);
  const pdpTabPanelRef = useRef<HTMLDivElement>(null);

  /** Switch PDP tab and bring the panel into view under the sticky tab bar. */
  const handlePdpTabClick = (tabId: "details" | "specs" | "reviews" | "qa") => {
    setPdpTab(tabId);
    // After the panel swaps, scroll so tabs sit under the green header and
    // the section content is not left under Related Products or clipped.
    requestAnimationFrame(() => {
      const tabsEl = pdpTabsRef.current;
      if (!tabsEl) return;
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      const scrollParent = tabsEl.closest(".app-main-scroll") as HTMLElement | null;
      const stickyTop =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pdp-tabs-sticky-top")) || 0;
      // Mobile: only .app-main-scroll scrolls (header is outside → sticky top ≈ 0).
      // Desktop: document scrolls with sticky header → offset by measured header height.
      if (scrollParent && !isDesktop) {
        const parentTop = scrollParent.getBoundingClientRect().top;
        const tabsTop = tabsEl.getBoundingClientRect().top;
        const nextTop = scrollParent.scrollTop + (tabsTop - parentTop) - stickyTop;
        scrollParent.scrollTo({ top: Math.max(0, nextTop), behavior: "smooth" });
        return;
      }
      const nextTop = window.scrollY + tabsEl.getBoundingClientRect().top - stickyTop;
      window.scrollTo({ top: Math.max(0, nextTop), behavior: "smooth" });
    });
  };

  // Measure green header height for sticky tab offset (desktop / window scroll).
  // On mobile, content scrolls inside .app-main-scroll below the header → top 0.
  useEffect(() => {
    const updateStickyTop = () => {
      const header = document.querySelector("header.mobile-app-header") as HTMLElement | null;
      const mobileScroll = window.matchMedia("(max-width: 767px)").matches;
      const topPx = mobileScroll ? 0 : Math.round(header?.getBoundingClientRect().height ?? 64);
      document.documentElement.style.setProperty("--pdp-tabs-sticky-top", `${topPx}px`);
    };
    updateStickyTop();
    window.addEventListener("resize", updateStickyTop);
    const header = document.querySelector("header.mobile-app-header");
    const ro = header ? new ResizeObserver(updateStickyTop) : null;
    if (header && ro) ro.observe(header);
    return () => {
      window.removeEventListener("resize", updateStickyTop);
      ro?.disconnect();
      document.documentElement.style.removeProperty("--pdp-tabs-sticky-top");
    };
  }, []);

  // Reset mute state whenever the user swipes to a different media item.
  // Guarantees every boost video starts muted (browsers require muted for autoplay).
  useEffect(() => { setVideoMuted(true); }, [imgIndex]);

  const [promoCode, setPromoCode] = useState("");
  const [promoValidating, setPromoValidating] = useState(false);
  const [promoValidation, setPromoValidation] = useState<{ valid: boolean; code: string; discountAmount: number; finalPrice: number; description: string | null } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [purchaseResult, setPurchaseResult] = useState<{ bonusEarned: number; discountAmount: number; promoCodeApplied: string | null; transactionId?: number | null } | null>(null);

  // Delivery method is set by the seller on the listing, not chosen by the buyer
  const [deliveryMethod, setDeliveryMethod] = useState<string>("motorcycle");
  const [deliverySpeedTier, setDeliverySpeedTier] = useState<"regular" | "rapid" | "express" | "pickup" | "custom">("rapid");
  const [baseFeeUsd, setBaseFeeUsd] = useState<number>(0);
  const [customDeliveryInput, setCustomDeliveryInput] = useState<string>("");
  const [deliveryFeeUsd, setDeliveryFeeUsd] = useState<number>(0);
  const [deliveryFeeLoading, setDeliveryFeeLoading] = useState(false);
  const [deliveryFeeIsEstimate, setDeliveryFeeIsEstimate] = useState(false);
  const [doorstep,setDoorstep]=useState(false);
  const [unit,setUnit]=useState("");
  const [instructions,setInstructions]=useState("");
  useEffect(()=>{setDoorstep(false);setUnit("");setInstructions("")},[id]);
  const [selectedCarrier, setSelectedCarrier] = useState<string | null>(null);
  // Driver tip
  const [tipUsd, setTipUsd] = useState<number>(0);
  const [customTipInput, setCustomTipInput] = useState("");
  const [showCustomTip, setShowCustomTip] = useState(false);
  // Smart tip prompt (after purchase, if no driver in 5 min)
  const [localDeliveryPurchased, setLocalDeliveryPurchased] = useState(false);
  const [purchasedDeliveryId, setPurchasedDeliveryId] = useState<number | null>(null);
  const [showTipPrompt, setShowTipPrompt] = useState(false);
  const [tipPromptSent, setTipPromptSent] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewHover, setReviewHover] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [blockLoading, setBlockLoading] = useState(false);
  const [buyQty, setBuyQty] = useState(1);
  const [returnPolicyText, setReturnPolicyText] = useState<string | null>(null);
  const [returnWindowDays, setReturnWindowDays] = useState<number | null>(null);

  const { t } = useTranslation();

  // Fetch the live USDT TRX wallet address configured by admin.
  const { data: usdtWalletData } = useQuery<{ address: string }>({
    queryKey: ["usdt-wallet-address"],
    queryFn: async () => {
      const res = await fetch("/api/payment-providers/usdt-wallet");
      if (!res.ok) throw new Error("usdt wallet fetch failed");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const usdtWalletAddress = usdtWalletData?.address ?? "";

  // Fetch live MonCash / NatCash phone numbers configured by admin.
  const { data: paymentNumbers } = useQuery<{ moncash: string; natcash: string }>({
    queryKey: ["payment-provider-numbers"],
    queryFn: async () => {
      const res = await fetch("/api/payment-providers/numbers");
      if (!res.ok) throw new Error("numbers fetch failed");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const PLATFORM_MONCASH_NUMBER = paymentNumbers?.moncash ?? "+509 3600-3636";
  const NATCASH_NUMBER = paymentNumbers?.natcash ?? "+509 3900-3636";

  // Fetch wallet balance so we can show it on the wallet payment option.
  const { data: walletData } = useQuery<{ balanceUsd: number; availableUsd: number; promoBalance: number }>({
    queryKey: ["wallet-balance-checkout"],
    queryFn: async () => {
      const res = await fetch("/api/wallet/balance", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error("wallet fetch failed");
      return res.json();
    },
    enabled: !!token && buyNowOpen,
    staleTime: 30_000,
    retry: false,
  });
  const walletReal  = walletData?.availableUsd ?? walletData?.balanceUsd ?? 0;
  const walletPromo = walletData?.promoBalance ?? 0;
  const walletTotal = walletReal + walletPromo;

  // Fetch BNPL eligibility + settings when checkout opens
  useEffect(() => {
    if (!buyNowOpen || !token) return;
    fetch("/api/bnpl/settings").then(r => r.json()).then(d => {
      setBnplSettings({ klarnaEnabled: d.klarnaEnabled, affirmEnabled: d.affirmEnabled, afterpayEnabled: d.afterpayEnabled });
    }).catch(() => {});
    fetch("/api/bnpl/eligibility", { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()).then(d => {
      setBnplEligible(d.eligible ?? false);
    }).catch(() => setBnplEligible(false));
  }, [buyNowOpen, token]);

  // Production GET /api/listings/:id requires ?country= (COUNTRY_REQUIRED).
  // Never fetch without a country — that yields 400 and used to render as "Listing not found".
  const rawPdpCountry = (shoppingCountry || user?.country || "").trim();
  const pdpCountry =
    !rawPdpCountry || rawPdpCountry === "__ALL__" || rawPdpCountry.toLowerCase() === "all"
      ? (user?.country || "").trim()
      : rawPdpCountry;
  const waitingForCountry = !pdpCountry && !user && shoppingDetecting;
  const {
    data: listing,
    isLoading,
    isFetching,
    isError,
    error: listingError,
    refetch: refetchListing,
  } = useGetListing(id, {
    query: {
      enabled: Number.isFinite(id) && id > 0 && !!pdpCountry,
      queryKey: [...getGetListingQueryKey(id), pdpCountry || "none"] as const,
      retry: (failureCount, err) => {
        const status = (err as { status?: number })?.status;
        const code = (err as { code?: string })?.code;
        if (status === 404 || status === 403 || status === 400) return false;
        if (code === "COUNTRY_REQUIRED" || code === "LISTING_COUNTRY_MISMATCH") return false;
        return failureCount < 2;
      },
      queryFn: async ({ signal }: { signal?: AbortSignal }) => {
        const qs = `?${new URLSearchParams({ country: pdpCountry }).toString()}`;
        const headers: Record<string, string> = { Accept: "application/json" };
        // Auth is Bearer in localStorage (not cookies). Owner/admin bypasses need it.
        const bearer =
          token ||
          (typeof window !== "undefined"
            ? localStorage.getItem("flexamarket_token") || sessionStorage.getItem("flexamarket_token")
            : null);
        if (bearer) headers.Authorization = `Bearer ${bearer}`;
        const res = await fetch(`/api/listings/${id}${qs}`, {
          signal,
          credentials: "include",
          headers,
        });
        const body = await res.json().catch(() => ({} as Record<string, unknown>));
        if (!res.ok) {
          const err = new Error(
            (body as { error?: string })?.error || `Listing ${id} failed (${res.status})`,
          ) as Error & {
            status?: number;
            code?: string;
            listingCountry?: string;
            selectedCountry?: string;
          };
          err.status = res.status;
          err.code = (body as { code?: string })?.code;
          err.listingCountry = (body as { listingCountry?: string })?.listingCountry;
          err.selectedCountry = (body as { selectedCountry?: string })?.selectedCountry;
          throw err;
        }
        // Generated ListingDetail shape — keep loose so OpenAPI client drift cannot block PDP.
        return ((body as { listing?: unknown }).listing ?? body) as any;
      },
    },
  });

  // Live country return policy — never invent Haiti/DR returns (CORE PDP)
  useEffect(() => {
    const c = (pdpCountry || listing?.country || "").trim();
    if (!c) {
      setReturnPolicyText(null);
      setReturnWindowDays(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/shipping/return-policy?country=${encodeURIComponent(c)}`);
        if (!res.ok) return;
        const data = await res.json() as { returnPolicy?: string | null; returnWindowDays?: number | null };
        if (cancelled) return;
        const text = typeof data.returnPolicy === "string" ? data.returnPolicy.trim() : "";
        setReturnPolicyText(text || null);
        setReturnWindowDays(
          typeof data.returnWindowDays === "number" && data.returnWindowDays >= 0
            ? data.returnWindowDays
            : null,
        );
      } catch {
        if (!cancelled) {
          setReturnPolicyText(null);
          setReturnWindowDays(null);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [pdpCountry, listing?.country]);

  useEffect(() => {
    if (!buyNowOpen) return;
    let cancelled = false;
    void fetchStripeConfig({
      country: (listing as any)?.country ?? user?.country ?? null,
      token,
    })
      .then((cfg) => {
        if (!cancelled) setStripeCaps(cfg.capabilities);
      })
      .catch(() => {
        if (!cancelled) setStripeCaps(null);
      });
    return () => { cancelled = true; };
  }, [buyNowOpen, listing, token, user?.country]);

  const contactOnly = isContactOnlyListing(listing);
  const localizedReturnPolicy = useMemo(() => {
    const countryName = (listing as any)?.country || "";
    if (returnWindowDays === 0) {
      return t("listing.noReturnsCountry", {
        country: countryName,
        defaultValue: countryName ? `No returns in ${countryName} — final sale` : "Final sale — no returns",
      });
    }
    if (returnWindowDays != null && returnWindowDays > 0) {
      return t("tr.returnDays", { count: returnWindowDays });
    }
    return returnPolicyText;
  }, [returnWindowDays, returnPolicyText, listing, t]);
  const productLocation = listing
    ? [(listing as any).city || listing.location, (listing as any).country]
        .filter(Boolean)
        .join(", ") || null
    : null;
  const relatedCategory = listing?.categorySlug || listing?.category;
  const relatedCountry = shoppingCountry ?? user?.country;
  const { data: relatedData } = useGetListings(
    {
      category: relatedCategory || undefined,
      limit: 18,
      ...(relatedCountry ? { country: relatedCountry } : {}),
    },
    {
      query: {
        enabled: !!relatedCategory,
        queryKey: getGetListingsQueryKey({
          category: relatedCategory || undefined,
          limit: 18,
          ...(relatedCountry ? { country: relatedCountry } : {}),
        }),
      },
    },
  );
  const relatedListingsAll = (relatedData?.listings ?? []).filter((l: { id: number }) => l.id !== id).slice(0, 18);
  const relatedListings = relatedListingsAll.slice(0, 6);

  // Map listing condition to schema.org itemCondition values
  const schemaCondition: Record<string, string> = {
    new:            "https://schema.org/NewCondition",
    like_new:       "https://schema.org/LikeNewCondition",
    good:           "https://schema.org/UsedCondition",
    fair:           "https://schema.org/UsedCondition",
    poor:           "https://schema.org/DamagedCondition",
  };

  const listingCurrency = ((listing as any)?.currency as string | undefined) ?? "USD";
  const listingPriceLabel = listing
    ? (listingCurrency === "HTG"
      ? `${Number(listing.price).toLocaleString("fr-HT")} HTG`
      : `$${Number(listing.price).toLocaleString("en-US")} ${listingCurrency}`)
    : "";
  const listingPlace = listing
    ? [listing.city || listing.location, (listing as any).country].filter(Boolean).join(", ")
    : "";
  const listingDescRaw = ((listing as any)?.description as string | undefined)?.trim() || "";
  const listingMetaDescription = listing?.title
    ? [
        listing.title,
        listingPriceLabel,
        listingPlace || null,
        listingDescRaw
          ? listingDescRaw.replace(/\s+/g, " ").slice(0, 90)
          : "Available on FLEXA MARKET.",
      ].filter(Boolean).join(" — ").slice(0, 160)
    : undefined;
  const listingImages = cleanListingImageUrls((listing as any)?.images);

  useSEO({
    title: listing?.title ?? undefined,
    description: listingMetaDescription,
    image: listingImages[0] ?? undefined,
    path: id ? `/listings/${id}` : undefined,
    type: "product",
    jsonLd: listing ? {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": listing.title,
      "description": listingDescRaw
        || `${listing.title} — available on FLEXA MARKET.`,
      "image": listingImages.length ? listingImages : undefined,
      "url": `https://flexamarket.com/listings/${listing.id}`,
      "sku": `FM-${listing.id}`,
      "itemCondition": schemaCondition[listing.condition] ?? "https://schema.org/UsedCondition",
      "offers": {
        "@type": "Offer",
        "priceCurrency": listingCurrency,
        "price": String(listing.price ?? 0),
        "availability": listing.status === "available"
          ? "https://schema.org/InStock"
          : "https://schema.org/SoldOut",
        "url": `https://flexamarket.com/listings/${listing.id}`,
        "seller": {
          "@type": "Organization",
          "name": listing.sellerName ?? "FLEXA MARKET seller",
        },
        // Only include areaServed when the listing has a real geography.
        ...((listing as any).country || listing.city || listing.location
          ? {
              areaServed: {
                "@type": "Country",
                name: (listing as any).country || listingPlace,
              },
            }
          : {}),
      },
      "brand": { "@type": "Brand", "name": "FLEXA MARKET" },
      ...((listing as any).categoryName
        ? { category: (listing as any).categoryName }
        : {}),
    } : null,
  });

  // Prefer seller's own verified MonCash number for direct P2P; fallback to platform number.
  const sellerMonCashNumber: string | null = (listing as any)?.sellerMonCashNumber ?? null;
  const MONCASH_NUMBER = sellerMonCashNumber ?? PLATFORM_MONCASH_NUMBER;
  const moncashIsDirectToSeller = !!sellerMonCashNumber;
  const addFav = useAddFavorite();
  const removeFav = useRemoveFavorite();

  // Track a deduplicated view after the user has been on the page for ≥2.5 s
  const trackView = useViewTracker(id, {
    onCounted: (vc) => setDisplayViewCount(vc),
  });
  useEffect(() => {
    if (!listing?.id) return;
    const timer = setTimeout(trackView, 2500);
    return () => clearTimeout(timer);
  }, [listing?.id, trackView]);

  const createConv = useCreateConversation();
  const createOffer = useCreateOffer();
  const deleteListing = useDeleteListing();

  // Resume Contact Seller after guest auth (?contact=1)
  useEffect(() => {
    if (!listing?.id || !user) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("contact") !== "1") return;
    window.history.replaceState(null, "", `/listings/${id}`);
    createConv.mutate({ data: { listingId: id, sellerId: listing.sellerId } }, {
      onSuccess: (conv: { id: number }) => setLocation(`/messages/${conv.id}`),
      onError: () => toast({ title: "Error", description: "Could not start conversation", variant: "destructive" }),
    });
  }, [listing?.id, user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open checkout panel when arriving from the video "Achte" CTA (?buy=1)
  useEffect(() => {
    if (!listing?.id) return;
    const sp = new URLSearchParams(window.location.search);
    if (contactOnly || sp.get("buy") !== "1") return;
    // Remove the flag from the URL without a full reload
    window.history.replaceState(null, "", `/listings/${id}`);
    if (!user) {
      if (!isLoading) {
        requireAuth({
          action: "buyNow",
          next: `/listings/${id}`,
          listingId: id,
          sellerId: listing.sellerId,
          title: listing.title,
          price: listing.price,
          currency: (listing as any).currency ?? "USD",
          image: (listing as any).images?.[0] ?? null,
          country: (listing as any).country ?? null,
        });
      }
      return;
    }
    setPayStep("promo");
    setPayDone(false);
    setBuyNowOpen(true);
  }, [listing?.id, user, isLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open checkout with agreed offer price when arriving from an accepted offer
  // URL shape: /listings/:id?offerPay=<offerId>&offerAmount=<agreedPrice>
  useEffect(() => {
    if (!listing?.id) return;
    const sp = new URLSearchParams(window.location.search);
    const opid = sp.get("offerPay");
    const oa   = sp.get("offerAmount");
    if (contactOnly || !opid || !oa) return;
    const parsedId  = parseInt(opid, 10);
    const parsedAmt = parseFloat(oa);
    if (isNaN(parsedId) || isNaN(parsedAmt) || parsedAmt <= 0) return;
    window.history.replaceState(null, "", `/listings/${id}`);
    if (!user) {
      if (!isLoading) {
        requireAuth({ action: "buyNow", next: `/listings/${id}`, listingId: id });
      }
      return;
    }
    setOfferIdForPurchase(parsedId);
    setOfferPriceOverride(parsedAmt);
    setPayStep("promo");
    setPayDone(false);
    setBuyNowOpen(true);
  }, [listing?.id, user, isLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch commission quote when the buy dialog opens — buyer sees the
  // "platform fee included" disclosure with the price breakdown. Declared
  // BEFORE any conditional return to satisfy the Rules of Hooks.
  const listingIdForQuote = (listing as any)?.id as number | undefined;
  const quoteMethod = ["moncash", "natcash", "usdt"].includes(payStep) ? payStep : (payStep === "select" || payStep === "delivery") ? "card" : undefined;
  // Effective delivery fee — 0 for pickup, calculated fee otherwise
  const isPickup = deliverySpeedTier === "pickup";
  const effectiveDeliveryFee = isPickup ? 0 : deliveryFeeUsd;
  // Effective listing price — uses negotiated offer price when buying via accepted offer
  const effectiveListingPrice = offerPriceOverride ?? (listing?.price ?? 0);
  // Exchange rate for HTG/DOP → USD conversion in payment calculations
  const { data: exchangeRateData } = useExchangeRate();
  const listingCurrencyCode = (listing as any)?.currency ?? "USD";
  // effectiveListingPriceUsd is always in USD — used for wallet checks, payment totals,
  // and all $ displays. effectiveListingPrice (native currency) is kept for formatPrice display.
  const effectiveListingPriceUsd = useMemo(() => {
    if (listingCurrencyCode === "HTG") return htgToUsd(effectiveListingPrice, exchangeRateData?.displayRate ?? 132);
    if (listingCurrencyCode === "DOP") return dopToUsd(effectiveListingPrice);
    return effectiveListingPrice;
  }, [effectiveListingPrice, listingCurrencyCode, exchangeRateData]);
  const checkoutBackdropItems = useMemo(() => ([
    {
      id: `current-${id}`,
      title: listing?.title,
      image: ((listing as any)?.images?.[0] as string | undefined) ?? null,
      price: listing ? effectiveListingPriceUsd : null,
    },
    ...relatedListingsAll.map((item: any) => ({
      id: item.id,
      title: item.title as string | undefined,
      image: (item.images?.[0] as string | undefined) ?? null,
      price: typeof item.price === "number" ? item.price : null,
    })),
  ].filter((i) => !!i.image)), [id, listing, relatedListingsAll, effectiveListingPriceUsd]);
  useEffect(() => {
    if (!buyNowOpen || !token || !listingIdForQuote) { setQuote(null); return; }
    let cancelled = false;
    const url = `/api/commission/quote?listingId=${listingIdForQuote}`
      + (quoteMethod ? `&method=${quoteMethod}` : "")
      + (effectiveDeliveryFee > 0 ? `&deliveryFeeUsd=${effectiveDeliveryFee}` : "")
      + (offerIdForPurchase !== null ? `&offerId=${offerIdForPurchase}` : "");
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (!cancelled && d) setQuote({ ...(d as Quote), deliveryFeeUsd: effectiveDeliveryFee > 0 ? effectiveDeliveryFee : undefined }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [buyNowOpen, token, listingIdForQuote, quoteMethod, effectiveDeliveryFee, offerIdForPurchase]);

  // Auto-calculate delivery fee when buyer enters their city (Haiti/DR only, debounced)
  const listingCity = (listing as any)?.city as string | undefined;
  const listingCountry = (listing as any)?.country as string | undefined;
  const viewerCountry = (user as any)?.country as string | null | undefined;
  // FM delivery is available only when both ends are in the FM service area.
  // Fail closed when the buyer has no country configured: foreign buyers must
  // use an international carrier, even for a listing located in Haiti or DR.
  const isDominicanSellerDelivery = (listing as any)?.deliveryMethod === "self_delivery";
  const isLocalDelivery = listingCountry === "Haiti" && viewerCountry === "Haiti" && !isDominicanSellerDelivery;
  const isDominicanDelivery = listingCountry === "Dominican Republic" || isDominicanSellerDelivery;
  const dominicanCarriers: string[] = ((listing as any)?.shippingCarriers ?? [])
    .filter((carrier: string) => listingCarriersForCountry("Dominican Republic").includes(carrier));
  const effectiveTip = (isLocalDelivery && deliverySpeedTier !== "pickup") ? tipUsd : 0;
  useEffect(() => {
    if (!isDominicanDelivery) {
      setSelectedCarrier(previous => previous === "self_delivery" ||
        listingCarriersForCountry("Dominican Republic").includes(previous ?? "") ? null : previous);
      return;
    }
    setDeliverySpeedTier(tier => tier === "pickup" ? tier : "regular");
    setSelectedCarrier(previous => isDominicanSellerDelivery ? "self_delivery"
      : dominicanCarriers.includes(previous ?? "") ? previous : dominicanCarriers[0] ?? null);
  }, [listing, isDominicanDelivery, isDominicanSellerDelivery]);

  // Sync delivery method from listing (seller's choice) whenever listing loads
  useEffect(() => {
    const method = (listing as any)?.deliveryMethod;
    if (method === "motorcycle" || method === "car") setDeliveryMethod(method);
  }, [listing]);

  // Persist checkout form to localStorage so a half-filled form survives navigation.
  // Cleared automatically after a successful purchase (see submitPurchase below).
  useEffect(() => {
    if (!id) return;
    try {
      localStorage.setItem(formKey, JSON.stringify({ shipName, shipPhone, shipEmail, shipStreet, shipCity, shipRegion, shipZip }));
    } catch {}
  }, [shipName, shipPhone, shipEmail, shipStreet, shipCity, shipRegion, shipZip, id, formKey]);

  // Auto-fill the shipping form from the buyer's registered profile.
  // Only fills fields the buyer hasn't already typed (or restored from a saved
  // draft) — never overwrites their input. Runs once the user object loads.
  useEffect(() => {
    if (!user) return;
    const u = user as { id?: number; name?: string; phone?: string | null; email?: string | null; location?: string | null; state?: string | null; neighborhood?: string | null };
    const address = readSavedCheckoutAddress(u.id);
    if (address.name) setShipName(v => v || address.name!);
    if (address.phone) setShipPhone(v => v || address.phone!);
    if (address.email) setShipEmail(v => v || address.email!);
    if (address.street) setShipStreet(v => v || address.street!);
    if (address.city) setShipCity(v => v || address.city!);
    if (address.region) setShipRegion(v => v || address.region!);
    if (address.zip) setShipZip(v => v || address.zip!);
    if (u.name)  setShipName(v => v || u.name!.trim());
    if (u.phone) setShipPhone(v => v || u.phone!.trim());
    if (u.email) setShipEmail(v => v || u.email!.trim());
    if (u.location || u.neighborhood) setShipCity(v => v || (u.location || u.neighborhood)!.trim());
    if (u.state) setShipRegion(v => v || u.state!.trim());
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const applySavedAddress = (address: SavedUserAddress) => {
    setSelectedAddressId(address.id);
    setShipName(address.fullName);
    setShipPhone(address.phone);
    setShipEmail(address.email || "");
    setShipStreet(address.street);
    setShipApartment(address.apartment || "");
    setShipCity(address.city);
    setShipRegion(address.region);
    setShipZip(address.postalCode || "");
    setShipCountry(address.country);
    setShowAddressForm(false);
    setAddressEditMode(false);
  };

  const rememberCheckoutAddress = () => {
    if (isPickup) return;
    // Never silently replace the buyer's country with the listing's country.
    const country = (shipCountry || user?.country || "").trim();
    saveCheckoutAddress((user as any)?.id, {
      name: shipName.trim(),
      phone: shipPhone.trim(),
      email: shipEmail.trim() || undefined,
      street: shipStreet.trim(),
      city: shipCity.trim(),
      region: shipRegion.trim(),
      zip: shipZip.trim() || undefined,
    });
    if (token && country && shipStreet.trim().length >= 3 && shipCity.trim().length >= 2) {
      void persistCheckoutAddress(token, (user as any)?.id, {
        name: shipName.trim(),
        phone: shipPhone.trim(),
        email: shipEmail.trim() || undefined,
        street: shipStreet.trim(),
        apartment: shipApartment.trim() || undefined,
        city: shipCity.trim(),
        region: shipRegion.trim() || "N/A",
        zip: shipZip.trim() || undefined,
        country,
      }, { existingId: selectedAddressId });
    }
  };

  const listingOffersInternationalShipping = (() => {
    const carriers = (listing as any)?.shippingCarriers;
    const cost = Number((listing as any)?.shippingCost ?? 0);
    return (Array.isArray(carriers) && carriers.length > 0) || cost > 0;
  })();

  const continueFromAddressStep = () => {
    const eligibility = evaluateDeliveryEligibility({
      listingCountry: (listing as any)?.country,
      destinationCountry: shipCountry || user?.country,
      listingOffersInternationalShipping,
    });
    if (!eligibility.ok) {
      toast({
        title: t("checkout.shippingUnavailableTitle", { defaultValue: "Shipping unavailable" }),
        description: eligibility.message,
        variant: "destructive",
      });
      return;
    }
    rememberCheckoutAddress();
    setPayStep("delivery");
  };

  useEffect(() => {
    if (!isLocalDelivery || !shipCity.trim() || !listingCity || !buyNowOpen || !token) {
      if (!isLocalDelivery) {
        // International: fee comes from selectedCarrier + listing.shippingCost
      } else {
        setBaseFeeUsd(0);
        setDeliveryFeeUsd(0);
      }
      return;
    }
    const timer = setTimeout(async () => {
      setDeliveryFeeLoading(true);
      try {
        const res = await fetch("/api/delivery/calculate-price", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ sellerCity: listingCity, buyerCity: shipCity.trim(), country: listingCountry, method: deliveryMethod, listingPriceUsd: effectiveListingPriceUsd }),
        });
        if (res.ok) {
          const data = await res.json();
          const base = typeof data.feeUsd === "number" && data.feeUsd > 0 ? parseFloat(data.feeUsd.toFixed(2)) : 0;
          setBaseFeeUsd(base);
          setDeliveryFeeIsEstimate(base > 0 && data.cityResolved === false);
        } else {
          setBaseFeeUsd(0);
          setDeliveryFeeIsEstimate(false);
        }
      } catch { setBaseFeeUsd(0); setDeliveryFeeIsEstimate(false); }
      finally { setDeliveryFeeLoading(false); }
    }, 600);
    return () => clearTimeout(timer);
  }, [shipCity, listingCity, deliveryMethod, buyNowOpen, token, isLocalDelivery]);

  // Recompute deliveryFeeUsd whenever speed tier changes — fixed $10/$15/$25 tiers
  const DELIVERY_TIER_FEES: Record<string, number> = { regular: 10, rapid: 15, express: 25 };
  useEffect(() => {
    if (!isLocalDelivery) return;
    if (deliverySpeedTier === "custom") return; // custom: buyer sets fee directly via input
    if (deliverySpeedTier === "pickup") { setDeliveryFeeUsd(0); return; }
    setDeliveryFeeUsd(DELIVERY_TIER_FEES[deliverySpeedTier] ?? 10);
  }, [deliverySpeedTier, isLocalDelivery]);

  // International: weight-based carrier rate (falls back to seller flat-rate if no weight set)
  useEffect(() => {
    if (isLocalDelivery) return;
    if (isDominicanDelivery) {
      const cost = (listing as any)?.shippingCost;
      setDeliveryFeeUsd(typeof cost === "number" && cost >= 0 ? Math.round(cost * 100) / 100 : 0);
      return;
    }
    if (!selectedCarrier) { setDeliveryFeeUsd(0); return; }
    const wLbs: number | null = (listing as any)?.weightLbs ?? null;
    const L: number | null = (listing as any)?.packageLengthIn ?? null;
    const W: number | null = (listing as any)?.packageWidthIn ?? null;
    const H: number | null = (listing as any)?.packageHeightIn ?? null;
    // DIM weight formula used by FedEx/UPS/DHL: L×W×H / 139 (inches, lbs)
    const dimWeight = (L && W && H && L > 0 && W > 0 && H > 0) ? (L * W * H) / 139 : 0;
    const billableWeight = wLbs ? Math.max(wLbs, dimWeight) : dimWeight;
    if (billableWeight > 0) {
      const rate = calcCarrierRate(selectedCarrier, billableWeight);
      setDeliveryFeeUsd(rate > 0 ? rate : 0);
    } else {
      // Fallback: seller-entered flat rate
      const cost = (listing as any)?.shippingCost;
      setDeliveryFeeUsd(typeof cost === "number" && cost > 0 ? parseFloat(cost.toFixed(2)) : 0);
    }
  }, [isLocalDelivery, isDominicanDelivery, selectedCarrier, listing]);

  // Smart tip prompt: 5 min after local purchase, poll if delivery still has no driver
  useEffect(() => {
    if (!localDeliveryPurchased || tipPromptSent) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/delivery/buyer/active", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        // Find the first waiting delivery without a tip (most likely the one just purchased)
        const waiting = Array.isArray(data)
          ? data.find((d: { id: number; status: string; tipUsd?: number | null }) =>
              d.status === "waiting" && !(d.tipUsd && d.tipUsd > 0)
            )
          : null;
        if (waiting) {
          setPurchasedDeliveryId(waiting.id);
          setShowTipPrompt(true);
        }
      } catch {
        // silently ignore
      }
    }, 5 * 60 * 1000); // 5 minutes
    return () => clearTimeout(timer);
  }, [localDeliveryPurchased, tipPromptSent, token]);

  // ── Zoom: reset whenever user navigates to a different image ───────────────
  useEffect(() => {
    zoomLive.current = 1; panLive.current = { x: 0, y: 0 };
    setZoom(1); setPanX(0); setPanY(0);
  }, [imgIndex]);

  // Keep the selected thumbnail visible in the vertical rail.
  useEffect(() => {
    const rail = thumbRailRef.current;
    if (!rail) return;
    const thumb = rail.querySelector<HTMLElement>(`[data-thumb-index="${imgIndex}"]`);
    thumb?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [imgIndex]);

  // Non-passive touchmove so we can call preventDefault during pinch/pan
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const onMove = (e: TouchEvent) => {
      if (zoomLive.current > 1 || e.touches.length === 2) e.preventDefault();
    };
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => el.removeEventListener("touchmove", onMove);
  }, []);

  // Keep quantity within live stock — null stock means single-item listing (max 1)
  useEffect(() => {
    const raw = (listing as any)?.stockQuantity;
    const max =
      raw == null || Number.isNaN(Number(raw))
        ? 1
        : Math.max(0, Math.min(99, Math.floor(Number(raw))));
    setBuyQty((q) => {
      if (max <= 0) return 1;
      return Math.min(Math.max(1, q), max);
    });
  }, [(listing as any)?.stockQuantity, listing?.id]);

  const pdpErr = listingError as
    | (Error & {
        status?: number;
        code?: string;
        listingCountry?: string;
        selectedCountry?: string;
      })
    | null
    | undefined;
  const pdpErrCode = pdpErr?.code;
  const pdpErrStatus = pdpErr?.status;
  const mismatchCountry = (pdpErr?.listingCountry || "").trim();

  if (!Number.isFinite(id) || id <= 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center space-y-3" data-testid="listing-invalid-id">
        <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
        <p className="font-semibold text-foreground">This product link is incomplete.</p>
        <Button variant="outline" onClick={() => setLocation("/")}>Back to home</Button>
      </div>
    );
  }

  if (waitingForCountry || (isLoading && !listing) || (isFetching && !listing && !isError)) {
    // Skeleton mirrors the compact product layout so the page doesn't reflow.
    return (
      <div className="max-w-4xl mx-auto" data-testid="listing-skeleton">
        <Skeleton className="w-full rounded-none" style={{ aspectRatio: "1 / 1", maxHeight: 360 }} />
        <div className="px-4 py-3 space-y-2">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-4 w-36" />
        </div>
        <div className="px-4 space-y-2 pb-4">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // No marketplace country yet — never claim the listing is missing.
  if (!pdpCountry) {
    if (user) {
      return (
        <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-4" data-testid="listing-profile-country-required">
          <Globe className="mx-auto h-9 w-9 text-primary" />
          <h1 className="text-xl font-bold">Add your country to continue</h1>
          <p className="text-sm text-muted-foreground">
            Your account needs a marketplace country before product pages can load.
          </p>
          <Button onClick={() => setLocation("/settings/country-region")}>Update country</Button>
        </div>
      );
    }
    const pickCountries = ["Haiti", "Dominican Republic", "USA", "Canada", "Mexico"];
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-4" data-testid="listing-country-required">
        <Globe className="mx-auto h-9 w-9 text-primary" />
        <h1 className="text-xl font-bold">Select a marketplace country</h1>
        <p className="text-sm text-muted-foreground">
          Choose where you want to shop to open this product. We could not safely auto-detect your country.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {pickCountries.map((c) => (
            <Button
              key={c}
              variant="outline"
              onClick={() => {
                setGuestCountry(c);
              }}
            >
              {c}
            </Button>
          ))}
        </div>
      </div>
    );
  }

  if (isError || !listing) {
    if (pdpErrCode === "LISTING_COUNTRY_MISMATCH" || (pdpErrStatus === 403 && mismatchCountry)) {
      return (
        <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-4" data-testid="listing-country-mismatch">
          <Globe className="mx-auto h-9 w-9 text-primary" />
          <h1 className="text-xl font-bold">Available in {mismatchCountry || "another country"}</h1>
          <p className="text-sm text-muted-foreground">
            This product is listed for {mismatchCountry || "a different marketplace country"}.
            You are browsing {pdpCountry || pdpErr?.selectedCountry || "another country"}.
          </p>
          {mismatchCountry && !user ? (
            <Button
              onClick={() => {
                setGuestCountry(mismatchCountry);
                void refetchListing();
              }}
            >
              View in {mismatchCountry}
            </Button>
          ) : null}
          {mismatchCountry && user ? (
            <p className="text-xs text-muted-foreground">
              Update your profile country in Settings to browse {mismatchCountry} products, or open a matching marketplace.
            </p>
          ) : null}
          <div className="flex justify-center gap-2">
            <Button variant="outline" onClick={() => setLocation("/")}>Back to home</Button>
            <Button variant="ghost" onClick={() => void refetchListing()}>
              <RefreshCw className="h-4 w-4 mr-1" /> Retry
            </Button>
          </div>
        </div>
      );
    }

    if (pdpErrCode === "COUNTRY_REQUIRED" || pdpErrStatus === 400) {
      return (
        <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-4" data-testid="listing-country-api-required">
          <Globe className="mx-auto h-9 w-9 text-primary" />
          <h1 className="text-xl font-bold">Marketplace country required</h1>
          <p className="text-sm text-muted-foreground">
            {pdpErr?.message || "Select a marketplace country to view this product."}
          </p>
          {!user ? (
            <div className="flex flex-wrap justify-center gap-2">
              {["Haiti", "Dominican Republic", "USA"].map((c) => (
                <Button key={c} variant="outline" onClick={() => setGuestCountry(c)}>
                  {c}
                </Button>
              ))}
            </div>
          ) : (
            <Button variant="outline" onClick={() => setLocation("/settings/country-region")}>
              Update country in Settings
            </Button>
          )}
        </div>
      );
    }

    if (!isError || pdpErrStatus === 404) {
      return (
        <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-3" data-testid="listing-genuine-404">
          <Search className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="font-semibold">{t("tr.listingNotFound")}</p>
          <p className="text-sm text-muted-foreground">
            This product is unavailable, was removed, or is not published for shoppers.
          </p>
          <Button variant="outline" onClick={() => setLocation("/")}>Back to home</Button>
        </div>
      );
    }

    const isNetwork = !pdpErrStatus;
    const isServer = (pdpErrStatus ?? 0) >= 500;
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-3" data-testid="listing-load-error">
        <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
        <p className="font-semibold">
          {isNetwork
            ? "Network error"
            : isServer
              ? "Something went wrong"
              : "Could not load this product"}
        </p>
        <p className="text-sm text-muted-foreground">
          {isNetwork
            ? "Check your connection and try again."
            : isServer
              ? "Please retry in a moment. This is not a missing product."
              : pdpErr?.message || "Please retry."}
        </p>
        <div className="flex justify-center gap-2">
          <Button onClick={() => void refetchListing()}>
            <RefreshCw className="h-4 w-4 mr-1" /> Retry
          </Button>
          <Button variant="outline" onClick={() => setLocation("/")}>Home</Button>
        </div>
      </div>
    );
  }

  // Only count URLs that can actually render as product photos.
  const images = cleanListingImageUrls((listing as any).images);
  const listingVideoUrlRaw = (listing as any).listingVideoUrl as string | null ?? null;
  // Range-capable stream URL — wasabi-image paths can show a Play UI without decoding.
  const listingVideoUrl = toPlayableProductVideoUrl(listingVideoUrlRaw);

  // Gallery: product photos first (cover), then optional product listing video.
  // Paid Boost promo videos stay on the Boost feed — not auto-inserted here.
  type MediaItem = { type: "image" | "video"; url: string; isPromo?: boolean };
  const mediaItems: MediaItem[] = [
    ...images.map((url: string) => ({ type: "image" as const, url })),
    ...(listingVideoUrl
      ? [{ type: "video" as const, url: listingVideoUrl, isPromo: false }]
      : []),
  ];
  const totalMedia = mediaItems.length;
  const currentMedia = mediaItems[imgIndex] ?? null;
  const canGoPrev = totalMedia > 1 && imgIndex > 0;
  const canGoNext = totalMedia > 1 && imgIndex < totalMedia - 1;

  const goToImage = (next: number) => {
    if (totalMedia <= 0) {
      setImgIndex(0);
      return;
    }
    setImgIndex(Math.max(0, Math.min(totalMedia - 1, next)));
  };

  const stepGallery = (delta: number) => {
    setImgIndex((i) => Math.max(0, Math.min(totalMedia - 1, i + delta)));
  };

  // Track all failed image URLs as a Set so navigating away and back doesn't
  // retry a broken URL from scratch (previously a single string, now a Set).
  const addFailedUrl = (url: string) =>
    setFailedMediaUrls(prev => { const s = new Set(prev); s.add(url); return s; });

  const _pinchDist = (t: React.TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const onHeroTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchRef.current = { dist: _pinchDist(e.touches), z0: zoomLive.current };
      swipeStartXRef.current = null;
      panStartRef.current = null;
    } else if (e.touches.length === 1) {
      pinchRef.current = null;
      const now = Date.now();
      // Double-tap toggles 1× ↔ 2.5×
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        const next = zoomLive.current > 1 ? 1 : 2.5;
        zoomLive.current = next; panLive.current = { x: 0, y: 0 };
        setZoom(next); setPanX(0); setPanY(0);
        return;
      }
      lastTapRef.current = now;
      if (zoomLive.current > 1) {
        // Pan mode: record origin offset
        panStartRef.current = {
          ox: e.touches[0].clientX - panLive.current.x,
          oy: e.touches[0].clientY - panLive.current.y,
        };
        swipeStartXRef.current = null;
      } else {
        // Swipe mode: record start X for navigation
        swipeStartXRef.current = e.touches[0].clientX;
        panStartRef.current = null;
      }
    }
  };

  const onHeroTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const scale = Math.min(
        Math.max(pinchRef.current.z0 * (_pinchDist(e.touches) / pinchRef.current.dist), 1),
        5,
      );
      zoomLive.current = scale;
      setZoom(scale);
    } else if (e.touches.length === 1 && panStartRef.current && zoomLive.current > 1) {
      const nx = e.touches[0].clientX - panStartRef.current.ox;
      const ny = e.touches[0].clientY - panStartRef.current.oy;
      panLive.current = { x: nx, y: ny };
      setPanX(nx); setPanY(ny);
    }
  };

  const onHeroTouchEnd = (e: React.TouchEvent) => {
    // Swipe navigation only when not zoomed — clamp at edges (no wrap).
    if (zoomLive.current <= 1 && swipeStartXRef.current !== null && totalMedia > 1 && e.changedTouches.length === 1) {
      const dx = e.changedTouches[0].clientX - swipeStartXRef.current;
      if (Math.abs(dx) > 45) {
        stepGallery(dx < 0 ? 1 : -1);
      }
    }
    swipeStartXRef.current = null;
    pinchRef.current = null;
    panStartRef.current = null;
    // Snap back to 1× if barely zoomed
    if (zoomLive.current < 1.08) {
      zoomLive.current = 1; panLive.current = { x: 0, y: 0 };
      setZoom(1); setPanX(0); setPanY(0);
    }
  };

  const country = (listing as any).country as string | null;
  const sellerPhone = (listing as any).sellerPhone as string | null;
  // The "Haiti" badge / payment hint on the listing card is driven by the
  // listing's country (a US listing should never advertise MonCash to a
  // browsing US user just because they happen to be in Haiti).
  const isHaitiListingCountry = isLocalDeliveryCountry(country);
  // MonCash + NatCash, however, are gated by the *viewer's* selected region:
  // anyone who chose Haiti as their country in their profile gets the
  // mobile-money options on every listing they buy, since those are the
  // payment rails their phone supports. Admins bypass for auditing.
  const canonicalRole = String(user?.role ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  const isModeratorViewer = canonicalRole === "moderator";
  const isSuperAdminViewer = !!(user as any)?.isSuperAdmin || canonicalRole === "super_admin";
  const isAdminViewer = !!(
    user?.isAdmin ||
    isSuperAdminViewer ||
    isModeratorViewer ||
    canonicalRole === "admin"
  );
  const canAdminBoost = !!(user?.isAdmin || isSuperAdminViewer) && !isModeratorViewer;
  const showMobileMoney = viewerCountry === "Haiti" || isAdminViewer;

  const searchFriendUsers = async () => {
    if (!friendQuery.trim()) return;
    setFriendSearching(true);
    try {
      const res = await fetch(`/api/wallet/p2p/search?q=${encodeURIComponent(friendQuery)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setFriendResults((await res.json()).users ?? []);
    } finally { setFriendSearching(false); }
  };

  const handleFriendPayRequest = async () => {
    if (!friendRecipient || !listing) return;
    setFriendSending(true);
    try {
      await fetch("/api/friend-pay-request", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ listingId: listing.id, toUserId: friendRecipient.id, amount: effectiveListingPriceUsd }),
      });
    } catch {}
    setFriendConfirmOpen(false);
    setFriendRequestSent(true);
    setFriendSending(false);
  };

  const handleFav = () => {
    if (!user) {
      if (!isLoading) {
        requireAuth({ action: "favorite", next: `/listings/${id}`, listingId: id });
      }
      return;
    }
    const isFav = (listing as any).isFavorited;
    if (isFav) {
      removeFav.mutate({ listingId: id }, {
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) }); queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() }); }
      });
    } else {
      addFav.mutate({ listingId: id }, {
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) }); queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() }); }
      });
    }
  };

  const handleChat = () => {
    if (!user) {
      if (!isLoading) {
        requireAuth({
          action: "contactSeller",
          next: `/listings/${id}`,
          listingId: id,
          sellerId: listing.sellerId,
          title: t("authGate.signInToContact", { defaultValue: "Sign in to contact this seller." }),
        });
      }
      return;
    }
    createConv.mutate({ data: { listingId: id, sellerId: listing.sellerId } }, {
      onSuccess: (conv: { id: number }) => setLocation(`/messages/${conv.id}`),
      onError: () => toast({ title: "Error", description: "Could not start conversation", variant: "destructive" }),
    });
  };

  const refreshListingAfterAdminAction = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) }),
      queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetFeaturedListingsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetUserListingsQueryKey(listing.sellerId) }),
      queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() }),
    ]);
  };

  const handleAdminListingAction = async (action: "approve" | "reject" | "delete", reason = "") => {
    if (action === "reject" && !reason.trim()) {
      toast({ title: t("listing.adminReasonRequired"), variant: "destructive" });
      return;
    }

    setAdminActioning(action);
    try {
      if (action === "approve") {
        await apiFetch(`/api/admin/moderation/${id}/approve`, { method: "POST" });
      } else if (action === "reject") {
        await apiFetch(`/api/admin/moderation/${id}/reject`, {
          method: "POST",
          body: JSON.stringify({ reason: reason.trim() }),
        });
      } else {
        await apiFetch(`/api/listings/${id}`, { method: "DELETE" });
      }
      await refreshListingAfterAdminAction();
      setAdminConfirmAction(null);
      setAdminReason("");
      toast({
        title: action === "approve"
          ? t("listing.adminApproved")
          : action === "reject"
            ? t("listing.adminRejected")
            : t("listing.adminDeleted"),
      });
      if (action === "delete") setLocation(`/profile/${listing.sellerId}`);
    } catch (error: any) {
      toast({
        title: t("listing.adminActionFailed"),
        description: error?.message ?? t("listing.tryAgain"),
        variant: "destructive",
      });
    } finally {
      setAdminActioning(null);
    }
  };

  const handleOffer = () => {
    if (!user) {
      if (!isLoading) {
        requireAuth({ action: "generic", next: `/listings/${id}`, listingId: id });
      }
      return;
    }
    const raw = offerAmount.trim();
    if (!raw) {
      toast({ title: t("offer.enterValidAmount"), variant: "destructive" });
      return;
    }
    const amount = parseFloat(raw);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: t("offer.priceTooLow"), variant: "destructive" });
      return;
    }
    createOffer.mutate({ data: { listingId: id, amount, message: offerMsg || undefined } }, {
      onSuccess: () => { setOfferSent(true); },
      onError: (e: Error) => toast({
        title: e.message || t("errors.serverError"),
        variant: "destructive",
      }),
    });
  };

  const handleDelete = () => {
    deleteListing.mutate({ id }, {
      onSuccess: () => {
        setDeleteConfirmOpen(false);
        toast({ title: t("listing.deleted", { defaultValue: "Listing deleted" }) });
        setLocation("/");
      },
      onError: (err: unknown) => {
        setDeleteConfirmOpen(false);
        const msg = err instanceof Error ? err.message : "Error deleting listing";
        toast({ title: msg, variant: "destructive" });
      },
    });
  };

  const handleRemoveVideo = async () => {
    setRemoveVideoLoading(true);
    try {
      await apiFetch(`/api/listings/${id}/video`, { method: "DELETE" });
      toast({ title: t("listing.videoRemoved", { defaultValue: "Video removed successfully" }) });
      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) });
      setRemoveVideoConfirmOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("common.error", { defaultValue: "Error" });
      toast({ title: msg, variant: "destructive" });
    } finally {
      setRemoveVideoLoading(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!user) { if (!isLoading) setLocation("/auth/login"); return; }
    // Pro Max: reviews are order-bound — leave them from a delivered purchase, not the PDP.
    toast({
      title: t("review.orderRequired", {
        defaultValue: "Reviews require a delivered purchase",
      }),
      description: t("review.leaveFromOrders", {
        defaultValue: "Open My Orders → delivered order → Leave a review.",
      }),
    });
    setReviewOpen(false);
    setLocation("/orders");
  };

  const handleCallSeller = () => {
    if (!sellerPhone) {
      toast({ title: "Phone not available", description: "Message the seller to get their contact info." });
      return;
    }
    window.open(`tel:${sellerPhone}`, "_self");
  };

  const handleWhatsApp = () => {
    const phone = sellerPhone?.replace(/\D/g, "");
    if (!phone) {
      toast({ title: "Phone not available", description: "Message the seller to get their WhatsApp." });
      return;
    }
    const ogUrl = `${window.location.origin}/api/og/${id}`;
    const priceDisplay = formatPrice(listing.price, country, (listing as any).currency);
    const locationStr = (listing as any).city ?? listing.location ?? "";
    const lines = [
      `Bonjou! Mwen enterese ak pwodwi sa sou FLEXA MARKET 👇`,
      ``,
      `🛍️ ${listing.title}`,
      `💵 ${priceDisplay}`,
      ...(locationStr ? [`📍 ${locationStr}`] : []),
      ``,
      `🔗 ${ogUrl}`,
      ``,
      `Èske pwodwi sa toujou disponib?`,
    ];
    const msg = encodeURIComponent(lines.join("\n"));
    window.open(`https://wa.me/${phone}?text=${msg}`, "_blank", "noopener,noreferrer");
  };

  /**
   * PDP Back — return to the real previous marketplace page (search filters,
   * category, seller profile, videos, home) with scroll restored when possible.
   * Falls back to Home and refuses same-listing loops.
   */
  const handlePdpBack = () => {
    try {
      const target = consumeMarketplaceBackPath(id);
      if (target?.path) {
        markBackNavigation();
        markScrollRestore(target.scroll ?? 0);
        setLocation(target.path);
        return;
      }
    } catch {
      /* ignore */
    }
    markBackNavigation();
    setLocation("/");
  };

  /**
   * Share-this-listing handler used by the bottom Share button. Tries
   * the native Web Share sheet first (mobile), then falls back to
   * copying the canonical listing URL to the clipboard. As a last
   * resort, opens a WhatsApp share window — never silently fails.
   */
  const handleShare = async () => {
    const ogUrl = `${window.location.origin}/api/og/${id}`;
    const priceDisplay = formatPrice(listing.price, country, (listing as any).currency);
    const shareText = `${listing.title} — ${priceDisplay}`;
    if (typeof navigator !== "undefined" && (navigator as any).share) {
      try {
        await (navigator as any).share({ title: listing.title, text: shareText, url: ogUrl });
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(ogUrl);
      toast({ title: "Lyen kopye!", description: "Ou ka kole l kote ou vle." });
    } catch {
      const locationStr = (listing as any).city ?? listing.location ?? "";
      const lines = [
        `Bonjou! Mwen wè pwodwi sa sou FLEXA MARKET 👇`,
        ``,
        `🛍️ ${listing.title}`,
        `💵 ${priceDisplay}`,
        ...(locationStr ? [`📍 ${locationStr}`] : []),
        ``,
        `🔗 ${ogUrl}`,
      ];
      window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
    }
  };

  const validatePromoCode = async () => {
    if (!promoCode.trim()) return;
    setPromoValidating(true);
    setPromoError(null);
    setPromoValidation(null);
    try {
      const res = await fetch("/api/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: promoCode.trim(), orderValue: effectiveListingPriceUsd }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPromoError(data?.error || "Kòd pa valab"); return; }
      setPromoValidation(data);
    } catch { setPromoError("Echèk rezo"); }
    finally { setPromoValidating(false); }
  };

  const clearPromo = () => { setPromoCode(""); setPromoValidation(null); setPromoError(null); };

  const submitPurchase = async (paymentMethod: string, paymentRef: string) => {
    setPayLoading(true);
    setPayStep("processing");
    try {
      const res = await fetch(`/api/listings/${id}/purchase`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          paymentMethod,
          paymentRef,
          promoCode: promoValidation?.code ?? undefined,
          // Offer price override — server validates ownership and uses agreed price
          ...(offerIdForPurchase !== null ? { offerId: offerIdForPurchase } : {}),
          // Delivery type + fee
          deliveryType: deliverySpeedTier === "pickup" ? "pickup" : "delivery",
          buyerProposedDeliveryFee: deliverySpeedTier === "custom" && deliveryFeeUsd > 0 ? deliveryFeeUsd : undefined,
          deliveryFeeUsd: deliverySpeedTier === "pickup" ? undefined : (deliveryFeeUsd > 0 ? deliveryFeeUsd : undefined),
          ...(!isPickup && isDominicanSellerDelivery ? {doorstep,unit,instructions} : {}),
          deliveryMethod: deliverySpeedTier === "pickup" ? "pickup" : isDominicanDelivery ? selectedCarrier ?? undefined : deliveryFeeUsd > 0 ? (isLocalDelivery ? deliveryMethod : (selectedCarrier ?? undefined)) : undefined,
          deliveryPickupCity: deliverySpeedTier !== "pickup" && deliveryFeeUsd > 0 && isLocalDelivery ? listingCity : undefined,
          // Driver tip (100% to driver, optional)
          deliveryTipUsd: isLocalDelivery && deliverySpeedTier !== "pickup" && tipUsd > 0 ? tipUsd : undefined,
          shipping: {
            name: shipName.trim(),
            phone: shipPhone.trim(),
            email: shipEmail.trim() || undefined,
            street: isPickup ? "" : shipStreet.trim(),
            city: shipCity.trim(),
            region: isPickup ? "" : shipRegion.trim(),
            zip: isPickup ? "" : shipZip.trim() || undefined,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: "Payment failed", description: data?.error || "Please try again", variant: "destructive" });
        setPayStep("review");
        return;
      }
      if (data?.awaitingPaymentVerification || data?.paymentStatus === "pending_review") {
        toast({
          title: t("checkout.paymentPendingReview", { defaultValue: "Payment submitted for verification" }),
          description: t("checkout.paymentPendingReviewHint", {
            defaultValue: "We will confirm after reviewing your payment reference. The seller should wait before shipping.",
          }),
        });
      }
      const methodLabels: Record<string, string> = {
        wallet: "FM Card",
        card: "Stripe",
        stripe: "Stripe",
        usdt: "USDT",
        moncash: "MonCash",
        natcash: "NatCash",
      };
      setLastPaidMethod(methodLabels[paymentMethod] ?? paymentMethod);
      const txId = data?.transactionId ?? data?.id ?? null;
      setLastTransactionId(txId ? `FM-${txId}` : `FM-${String(Date.now()).slice(-7)}`);
      setPurchaseResult({
        bonusEarned: data?.bonusEarned ?? 0,
        discountAmount: data?.discountAmount ?? 0,
        promoCodeApplied: data?.promoCodeApplied ?? null,
        transactionId: typeof txId === "number" ? txId : null,
      });
      // Flag for smart tip prompt (fires after 5 min if still no driver)
      if (isLocalDelivery && deliveryFeeUsd > 0) {
        setLocalDeliveryPurchased(true);
      }
      setPayDone(true);
      rememberCheckoutAddress();
      // Clear persisted checkout form — purchase succeeded, slate is clean
      try { localStorage.removeItem(formKey); } catch {}
      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) });
    } catch {
      toast({ title: "Network error", description: "Please try again", variant: "destructive" });
      setPayStep("review");
    } finally {
      setPayLoading(false);
    }
  };

  const handleStripeCheckout = async () => {
    if (!token) { setLocation("/auth/login"); return; }
    setStripeLoading(true);
    setPayStep("processing");
    setLastPaidMethod("Stripe");
    setStripeEmbed(null);
    try {
      // Prefer embedded Checkout (Apple Pay / Google Pay / card + optional save).
      // Native WebViews may fall back to hosted Checkout URL.
      const preferEmbedded = !(window as any).ReactNativeWebView;
      stripeAttempt.current ??= newCheckoutAttempt();
      const checkoutBody = {
        listingId: id,
        checkoutAttemptId: stripeAttempt.current,
        uiMode: preferEmbedded ? "embedded" : "hosted",
        // Offer price override — server validates ownership and uses agreed price
        ...(offerIdForPurchase !== null ? { offerId: offerIdForPurchase } : {}),
        shippingName: shipName.trim(),
        shippingPhone: shipPhone.trim(),
        shippingEmail: shipEmail.trim() || undefined,
        shippingStreet: isPickup ? "" : shipStreet.trim(),
        shippingCity: shipCity.trim(),
        shippingRegion: isPickup ? "" : shipRegion.trim(),
        shippingZip: isPickup ? "" : shipZip.trim() || undefined,
        shippingCountry: (shipCountry || user?.country || undefined),
        deliveryType: deliverySpeedTier === "pickup" ? "pickup" : "delivery",
        buyerProposedDeliveryFee: deliverySpeedTier === "custom" && deliveryFeeUsd > 0 ? deliveryFeeUsd : undefined,
        deliveryFeeUsd: deliverySpeedTier === "pickup" ? undefined : (deliveryFeeUsd > 0 ? deliveryFeeUsd : undefined),
        ...(!isPickup && isDominicanSellerDelivery ? {doorstep,unit,instructions} : {}),
          deliveryMethod: deliverySpeedTier === "pickup" ? "pickup" : isDominicanDelivery ? selectedCarrier ?? undefined : deliveryFeeUsd > 0 ? (isLocalDelivery ? deliveryMethod : (selectedCarrier ?? undefined)) : undefined,
        deliveryPickupCity: deliverySpeedTier !== "pickup" && deliveryFeeUsd > 0 && isLocalDelivery ? listingCity : undefined,
        deliveryTipUsd: isLocalDelivery && deliverySpeedTier !== "pickup" && tipUsd > 0 ? tipUsd : undefined,
      };

      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(checkoutBody),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: "Payment error", description: data?.error || "Could not start checkout", variant: "destructive" });
        setPayStep("review");
        return;
      }
      rememberCheckoutAddress();
      if (data.clientSecret) {
        let publishableKey = data.publishableKey as string | undefined;
        let capabilities = data.capabilities ?? null;
        if (!publishableKey) {
          const cfg = await fetch("/api/stripe/config").then((r) => r.json()).catch(() => ({}));
          publishableKey = cfg.publishableKey;
          capabilities = capabilities ?? cfg.capabilities ?? null;
        }
        if (!publishableKey) {
          toast({ title: "Payment error", description: "Stripe publishable key unavailable", variant: "destructive" });
          setPayStep("review");
          return;
        }
        setStripeEmbed({ clientSecret: data.clientSecret, publishableKey, capabilities });
        setPayStep("stripe_embed");
        return;
      }
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast({ title: "Payment error", description: "No checkout URL received", variant: "destructive" });
        setPayStep("review");
      }
    } catch {
      toast({ title: "Network error", description: "Please try again", variant: "destructive" });
      setPayStep("review");
    } finally {
      setStripeLoading(false);
    }
  };

  const handleBnplCheckout = async (provider: "klarna" | "affirm" | "afterpay_clearpay") => {
    if (!token) { setLocation("/auth/login"); return; }
    setBnplLoading(provider);
    try {
      const res = await fetch("/api/bnpl/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          listingId: id,
          bnplMethod: provider,
          shippingName: shipName.trim(),
          shippingPhone: shipPhone.trim(),
          shippingEmail: shipEmail.trim() || undefined,
          shippingStreet: isPickup ? "" : shipStreet.trim(),
          shippingCity: shipCity.trim(),
          shippingRegion: isPickup ? "" : shipRegion.trim(),
          shippingZip: isPickup ? "" : shipZip.trim() || undefined,
          deliveryType: deliverySpeedTier === "pickup" ? "pickup" : "delivery",
          buyerProposedDeliveryFee: deliverySpeedTier === "custom" && deliveryFeeUsd > 0 ? deliveryFeeUsd : undefined,
          deliveryFeeUsd: deliverySpeedTier === "pickup" ? undefined : (deliveryFeeUsd > 0 ? deliveryFeeUsd : undefined),
          ...(!isPickup && isDominicanSellerDelivery ? {doorstep,unit,instructions} : {}),
          deliveryMethod: deliverySpeedTier === "pickup" ? "pickup" : isDominicanDelivery ? selectedCarrier ?? undefined : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("checkout.bnplError"), description: data?.error || t("checkout.bnplStart"), variant: "destructive" });
        return;
      }
      if (data.sessionUrl) {
        rememberCheckoutAddress();
        window.location.href = data.sessionUrl;
      } else {
        toast({ title: t("checkout.bnplError"), description: t("checkout.bnplNoUrl"), variant: "destructive" });
      }
    } catch {
      toast({ title: t("checkout.networkError"), description: t("checkout.tryAgain"), variant: "destructive" });
    } finally {
      setBnplLoading(null);
    }
  };

  const handleStreetChange = (val: string) => {
    setShipStreet(val);
    setShowSuggestions(false);
    if (streetDebounceRef.current) clearTimeout(streetDebounceRef.current);
    if (val.trim().length < 4) { setStreetSuggestions([]); return; }
    streetDebounceRef.current = setTimeout(async () => {
      setSuggestLoading(true);
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(val)}&format=json&addressdetails=1&limit=5`, { headers: { "Accept-Language": "fr,en" } });
        const data = await r.json();
        setStreetSuggestions(Array.isArray(data) ? data : []);
        setShowSuggestions(true);
      } catch { setStreetSuggestions([]); }
      finally { setSuggestLoading(false); }
    }, 420);
  };

  const applySuggestion = (s: typeof streetSuggestions[0]) => {
    const a = s.address;
    const road = [a.road, a.suburb].filter(Boolean).join(", ");
    setShipStreet(road || s.display_name.split(",")[0]);
    setShipCity(a.city ?? a.town ?? a.village ?? "");
    setShipRegion(a.state ?? "");
    setShipZip(a.postcode ?? "");
    setStreetSuggestions([]);
    setShowSuggestions(false);
  };

  const handleConfirmUsdt = () => {
    const hash = usdtTxHash.trim();
    if (hash.length < 10) {
      toast({ title: "Enter a valid USDT transaction hash" });
      return;
    }
    submitPurchase("usdt", hash);
  };

  const handleWalletPayment = async () => {
    if (!token) { setLocation("/auth/login"); return; }
    const effectivePrice = listing ? effectiveListingPriceUsd - (promoValidation?.discountAmount ?? 0) : 0;
    const referralFeeForWallet = (quote as any)?.referralFee ?? 0;
    const walletRequired = effectivePrice + effectiveDeliveryFee + effectiveTip + referralFeeForWallet;
    if (walletTotal < walletRequired - 0.001) {
      const desc = effectiveDeliveryFee > 0
        ? `Ou bezwen $${walletRequired.toFixed(2)} (atik + livrezon${effectiveTip > 0 ? ` + $${effectiveTip.toFixed(2)} tip` : ""}${referralFeeForWallet > 0 ? ` + $${referralFeeForWallet.toFixed(2)} referans` : ""}) men ou gen $${walletTotal.toFixed(2)}.`
        : `Ou bezwen $${walletRequired.toFixed(2)} men ou gen $${walletTotal.toFixed(2)} nan wallet ou.`;
      toast({ title: "Balans pa ase", description: desc, variant: "destructive" });
      return;
    }
    setWalletPayLoading(true);
    setLastPaidMethod("FM Card");
    await submitPurchase("wallet", `WALLET-${Date.now()}`);
    setWalletPayLoading(false);
  };

  const checkoutGrandTotal =
    effectiveListingPriceUsd - (promoValidation?.discountAmount ?? 0) + effectiveDeliveryFee + effectiveTip + ((quote as any)?.referralFee ?? 0);

  const confirmSelectedPayment = () => {
    if (selectedPayMethod === "stripe") { void handleStripeCheckout(); return; }
    if (selectedPayMethod === "wallet") { void handleWalletPayment(); return; }
    if (selectedPayMethod === "usdt") { setPayStep("usdt"); return; }
    if (selectedPayMethod === "friend") {
      setFriendQuery(""); setFriendResults([]); setFriendRequestSent(false); setPayStep("friend");
      return;
    }
    if (selectedPayMethod === "klarna" || selectedPayMethod === "afterpay_clearpay" || selectedPayMethod === "affirm") {
      void handleBnplCheckout(selectedPayMethod);
    }
  };

  const addressIsComplete =
    shipName.trim().length >= 2 &&
    shipPhone.replace(/\D/g, "").length >= 6 &&
    shipCity.trim().length >= 2 &&
    (isPickup || (shipStreet.trim().length >= 3 && shipRegion.trim().length >= 2));

  // MonCash / NatCash buyers send the funds outside the app and confirm
  // here. We accept an optional transaction id; when blank we synthesise
  // a server-side reference so the seller still has something to track.
  const handleConfirmMobileMoney = (method: "moncash" | "natcash") => {
    const trimmed = mobileMoneyTxId.trim();
    const ref = trimmed.length > 0
      ? `${method.toUpperCase()}-${trimmed}`
      : `${method.toUpperCase()}-${Date.now()}`;
    submitPurchase(method, ref);
  };

  const isFav = (listing as any).isFavorited;
  const isOwner = (listing as any).isOwner;

  // null stock = single-item listing (purchase marks sold); otherwise cap at stock
  const rawStock = (listing as any).stockQuantity;
  const maxBuyQty =
    rawStock == null || Number.isNaN(Number(rawStock))
      ? 1
      : Math.max(0, Math.min(99, Math.floor(Number(rawStock))));
  const canPurchaseQty = maxBuyQty > 0 && listing.status === "available";

  const conditionLabels: Record<string, string> = {
    new: t("search.conditionNew"),
    like_new: t("search.conditionLikeNew"),
    good: t("search.conditionGood"),
    fair: t("search.conditionFair"),
    poor: t("search.conditionPoor"),
  };
  const conditionLabel = conditionLabels[listing.condition] ?? listing.condition.replace("_", " ");

  const inStock =
    listing.status === "available"
    && (rawStock == null || maxBuyQty > 0);

  const adjustBuyQty = (delta: number) => {
    if (!canPurchaseQty) return;
    setBuyQty((q) => Math.min(Math.max(1, q + delta), Math.max(1, maxBuyQty)));
  };

  const handleSearchSimilar = () => {
    const params = new URLSearchParams();
    const category = listing.categorySlug || listing.category;
    if (category) params.set("category", category);
    if (listing.subcategorySlug || listing.subcategory) {
      params.set("subcategory", String(listing.subcategorySlug || listing.subcategory));
    }
    if (!category && listing.title) params.set("q", listing.title);
    const qs = params.toString();
    setLocation(qs ? `/search?${qs}` : "/search");
  };

  const handleAddToCartClick = () => {
    if (contactOnly) {
      toast({
        title: t("buttons.messageSeller", { defaultValue: "Message seller" }),
        description: t("listing.contactOnlyNoCart", {
          defaultValue: "This listing is contact-only — use Message instead of cart.",
        }),
      });
      return;
    }
    if (!canPurchaseQty) {
      toast({ title: t("checkout.soldBadge"), variant: "destructive" });
      return;
    }
    const qty = Math.min(Math.max(1, buyQty), Math.max(1, maxBuyQty));
    // Guests may add eligible items; login is required only at checkout.
    const inCart = isInCart(id);
    if (inCart) {
      const existingQty = cartItems.find((i) => i.listingId === id)?.quantity ?? 1;
      if (existingQty === qty) {
        removeItem(id);
        toast({ title: t("listing.removeFromCart") });
      } else {
        updateQuantity(id, qty);
        toast({ title: t("listing.inCart"), description: `×${qty}` });
      }
    } else {
      addItem({
        listingId: id,
        title: listing.title,
        price: listing.price,
        currency: (listing as any).currency ?? "USD",
        image: (listing as any).images?.[0] ?? null,
        country: (listing as any).country ?? null,
        sellerId: listing.sellerId,
        quantity: qty,
      });
      toast({ title: `✅ ${t("listing.addedToCart")}`, description: `${listing.title} ×${qty}` });
      if (listing.isBoosted || (listing as any).boostVideoUrl) {
        const source =
          new URLSearchParams(window.location.search).get("ref") ||
          (document.referrer.includes("/videos") ? "promo_feed" : "product_page");
        fetch("/api/boost-analytics/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            listingId: id,
            type: "add_to_cart",
            source,
            device: /Mobi|Android/i.test(navigator.userAgent) ? "mobile" : "desktop",
          }),
        }).catch(() => {});
      }
    }
  };

  const handleBuyNowClick = () => {
    if (!canPurchaseQty) {
      toast({ title: t("checkout.soldBadge"), variant: "destructive" });
      return;
    }
    if (!user) {
      if (!isLoading) {
        requireAuth({
          action: "buyNow",
          next: `/listings/${id}`,
          listingId: id,
          sellerId: listing.sellerId,
          title: listing.title,
          price: listing.price,
          currency: (listing as any).currency ?? "USD",
          image: (listing as any).images?.[0] ?? null,
          country: (listing as any).country ?? null,
          quantity: Math.min(Math.max(1, buyQty), Math.max(1, maxBuyQty)),
        });
      }
      return;
    }
    setPayStep("promo"); setPayDone(false); setBuyNowOpen(true);
  };

  const renderThumb = (item: (typeof mediaItems)[number], i: number, sizeClass: string) => (
    <button
      key={i}
      type="button"
      data-thumb-index={i}
      onClick={() => goToImage(i)}
      className={cn(
        "relative flex-shrink-0 overflow-hidden border-2 bg-muted transition-all rounded-md",
        sizeClass,
        i === imgIndex ? "border-[#F97316] ring-1 ring-[#F97316]/30" : "border-transparent opacity-75 hover:opacity-100",
      )}
      aria-label={item.type === "video" ? `Video ${i + 1}` : `Image ${i + 1}`}
      aria-current={i === imgIndex}
    >
      {item.type === "video" ? (
        <>
          <video src={item.url} preload="metadata" playsInline muted className="w-full h-full object-cover pointer-events-none" />
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <Play className="h-3 w-3 text-white fill-white" />
          </div>
          {item.isPromo && (
            <div className="absolute bottom-0 inset-x-0 bg-orange-500 text-white text-[7px] font-bold text-center py-0.5">{t("tr.promoBadge")}</div>
          )}
        </>
      ) : failedMediaUrls.has(item.url) ? (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/15 via-muted to-primary/5">
          <ImageIcon className="h-3.5 w-3.5 text-primary/40" aria-hidden="true" />
        </div>
      ) : (
        <img
          src={item.url}
          alt=""
          className="w-full h-full object-cover"
          onError={() => addFailedUrl(item.url)}
          {...listingImageProps({ variant: "detail" })}
        />
      )}
    </button>
  );

  return (
    <div className="min-h-screen bg-white text-foreground fm-pdp-amazon">

      {/* ═══ MOBILE: Amazon-style search + deliver strip (continues green header) ═══ */}
      <div className="md:hidden bg-[hsl(152,65%,18%)] text-white px-3 pb-2.5 pt-1 space-y-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = pdpSearchQ.trim();
            setLocation(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
          }}
          className="flex gap-2 items-stretch"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={pdpSearchQ}
              onChange={(e) => setPdpSearchQ(e.target.value)}
              placeholder={t("home.searchPlaceholder", { defaultValue: "Search for anything..." })}
              className="pl-9 pr-3 h-10 rounded-lg bg-white border-0 text-sm text-foreground shadow-sm focus-visible:ring-2 focus-visible:ring-[#F97316]"
              data-testid="input-search-pdp-mobile"
            />
          </div>
          <Button
            type="submit"
            size="icon"
            className="h-10 w-10 rounded-lg bg-[#F97316] hover:bg-[#ea6a0c] text-white shrink-0"
            data-testid="button-search-pdp-mobile"
            aria-label={t("buttons.search")}
          >
            <Search className="h-4 w-4" />
          </Button>
        </form>
        <button
          type="button"
          onClick={() => setLocation("/?setDelivery=1")}
          className="flex items-center gap-1.5 text-[12px] text-white/95 w-full text-left"
          data-testid="pdp-deliver-to"
        >
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {t("home.deliverTo", { defaultValue: "Deliver to" })}{" "}
            <strong>
              {deliveryDestination
                || t("home.chooseDeliveryDestination", { defaultValue: "Choose delivery destination" })}
            </strong>
          </span>
          <ChevronRight className="h-3.5 w-3.5 ml-auto shrink-0 opacity-80" />
        </button>
        {productLocation && (
          <p className="text-[11px] text-white/70 truncate" data-testid="pdp-product-location">
            {t("listing.productLocation", { defaultValue: "Product location" })}:{" "}
            <span className="font-semibold text-white/90">{productLocation}</span>
          </p>
        )}
      </div>

      {/* Breadcrumbs — Back + Home always; middle crumbs hide on narrow; title keeps readable min width */}
      <nav
        className="px-3 py-1.5 text-[12px] text-[#0066c0] bg-white border-b border-border/40 flex items-center gap-0 min-w-0"
        aria-label="Breadcrumb"
        data-testid="pdp-breadcrumbs"
      >
        <button
          type="button"
          onClick={handlePdpBack}
          aria-label={t("common.back", { defaultValue: "Back" })}
          data-testid="button-pdp-back"
          className="inline-flex items-center gap-0.5 shrink-0 font-semibold text-[#0066c0] hover:underline mr-1.5 pr-1.5 border-r border-border/50"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
          <span>{t("common.back", { defaultValue: "Back" })}</span>
        </button>
        <Link href="/" className="hover:underline text-[#0066c0] shrink-0">{t("nav.home")}</Link>
        <span className="mx-1.5 text-muted-foreground shrink-0 hidden sm:inline">›</span>
        <Link
          href={`/categories/${encodeURIComponent(listing.categorySlug || listing.category)}`}
          className="hover:underline text-[#0066c0] shrink-0 hidden sm:inline max-w-[28vw] truncate"
          title={listing.category}
        >
          {listing.category}
        </Link>
        {listing.subcategory && (
          <>
            <span className="mx-1.5 text-muted-foreground shrink-0 hidden md:inline">›</span>
            <Link
              href={`/search?category=${encodeURIComponent(listing.categorySlug || listing.category)}&subcategory=${encodeURIComponent(listing.subcategorySlug || listing.subcategory)}`}
              className="hover:underline text-[#0066c0] shrink-0 hidden md:inline max-w-[22vw] truncate"
              title={listing.subcategory}
            >
              {listing.subcategory}
            </Link>
          </>
        )}
        <span className="mx-1.5 text-muted-foreground shrink-0">›</span>
        <span
          className="text-foreground/80 truncate min-w-0 flex-1 font-medium"
          title={listing.title}
        >
          {listing.title}
        </span>
      </nav>

      {/* Desktop three-column product stage — gallery-dominant, calm buy box */}
      <div
        className="lg:max-w-[1440px] lg:mx-auto lg:px-4 lg:pt-5 lg:pb-2 lg:grid lg:grid-cols-[minmax(360px,1.35fr)_minmax(260px,0.95fr)_minmax(280px,340px)] lg:gap-5 lg:items-start"
        data-testid="pdp-desktop-stage"
      >

      {/* ══════════ HERO GALLERY — vertical thumbs + main stage ══════════ */}
      <div className="relative bg-white lg:sticky lg:top-24 lg:self-start" data-testid="pdp-gallery">
        <div className="flex gap-2 px-2 pt-3 pb-1 md:px-4 md:pt-4 lg:px-0 lg:pt-0">
          {/* Vertical thumbnail rail */}
          {totalMedia > 1 && (
            <div
              ref={thumbRailRef}
              className="flex flex-col gap-1.5 overflow-y-auto max-h-[min(52vh,380px)] md:max-h-[420px] lg:max-h-[min(72vh,560px)] pr-0.5 scrollbar-none shrink-0"
              aria-label="Image thumbnails"
            >
              {mediaItems.map((item, i) => renderThumb(item, i, "w-11 h-11 md:w-14 md:h-14 lg:w-16 lg:h-16"))}
            </div>
          )}

          {/* Main media stage */}
          <div
            ref={heroRef}
            className="relative flex-1 min-w-0 bg-muted/20 overflow-hidden aspect-square sm:aspect-[5/4] md:aspect-[4/3] lg:aspect-square max-h-[min(52vh,380px)] md:max-h-[420px] lg:max-h-[480px] rounded-sm"
            style={{ touchAction: zoom > 1 ? "none" : "pan-y" }}
            onTouchStart={onHeroTouchStart}
            onTouchMove={onHeroTouchMove}
            onTouchEnd={onHeroTouchEnd}
          >
            {currentMedia?.type === "video" ? (
              <div className="relative w-full h-full" data-testid="listing-video">
                <AdaptiveVideoPlayer
                  key={currentMedia.url}
                  src={currentMedia.url}
                  poster={images[0] || null}
                  muted={videoMuted}
                  autoPlay
                  loop
                  controls
                  showMuteToggle
                  maxHeight={480}
                  className="h-full w-full"
                  data-testid="listing-video-player"
                />
                <button
                  type="button"
                  onClick={() => setVideoMuted(m => !m)}
                  className="absolute bottom-12 left-3 bg-black/60 backdrop-blur-sm text-white rounded-full p-2 z-10"
                  aria-label={videoMuted ? "Unmute video" : "Mute video"}
                  data-testid="button-listing-video-mute"
                >
                  {videoMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setRemoveVideoConfirmOpen(true)}
                    className="absolute top-2 right-12 bg-black/70 hover:bg-red-600 text-white rounded-full p-1.5 transition-colors z-10"
                    title={t("listing.removeVideo", { defaultValue: "Remove Video" })}
                    data-testid="button-remove-video"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : currentMedia && !failedMediaUrls.has(currentMedia.url) ? (
              <img
                src={currentMedia.url}
                alt={listing.title}
                className="w-full h-full object-contain"
                draggable={false}
                onError={() => addFailedUrl(currentMedia.url)}
                {...listingImageProps({ priority: true, variant: "detail" })}
                style={{
                  transform: `scale(${zoom}) translate(${panX / zoom}px, ${panY / zoom}px)`,
                  transformOrigin: "center center",
                  transition: pinchRef.current || panStartRef.current ? "none" : "transform 0.22s ease",
                  willChange: "transform",
                  userSelect: "none",
                }}
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-muted to-primary/5"
                role="img"
                aria-label={t("sell.images")}
              >
                <ImageIcon className="h-14 w-14 text-primary/45" aria-hidden="true" />
              </div>
            )}

            {/* Share + Favorite — mobile overlay only; desktop uses buy-box actions */}
            <div className="absolute top-2 right-2 z-20 flex flex-col gap-1.5 lg:hidden">
              <button
                type="button"
                onClick={handleShare}
                aria-label={t("buttons.share")}
                data-testid="button-share-listing"
                className="w-8 h-8 rounded-full bg-white/95 border border-border/60 shadow-sm flex items-center justify-center active:scale-90 transition-transform"
              >
                <Share2 className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleFav}
                aria-label={isFav ? t("listing.inWishlist", { defaultValue: "In Wishlist" }) : t("listing.addToWishlist", { defaultValue: "Add to Wishlist" })}
                data-testid="button-favorite"
                className={cn(
                  "w-8 h-8 rounded-full border shadow-sm flex items-center justify-center active:scale-90 transition-all",
                  isFav ? "bg-red-500 border-red-500" : "bg-white/95 border-border/60",
                )}
              >
                <Heart className={cn("h-3.5 w-3.5", isFav ? "text-white fill-white" : "text-foreground")} aria-hidden="true" />
              </button>
            </div>

            {/* Gallery nav arrows — above zoom overlay (z-30); disabled at edges; hidden when only one image */}
            {totalMedia > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepGallery(-1);
                  }}
                  onTouchEnd={(e) => e.stopPropagation()}
                  disabled={!canGoPrev}
                  aria-label={t("search.previous", { defaultValue: "Previous" })}
                  aria-disabled={!canGoPrev}
                  className={cn(
                    "flex absolute left-2 top-1/2 -translate-y-1/2 bg-white/95 hover:bg-white border border-border shadow-sm text-foreground rounded-full p-2.5 z-30 transition-colors min-w-11 min-h-11 items-center justify-center",
                    !canGoPrev && "opacity-35 pointer-events-none",
                  )}
                  data-testid="button-img-prev"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepGallery(1);
                  }}
                  onTouchEnd={(e) => e.stopPropagation()}
                  disabled={!canGoNext}
                  aria-label={t("search.next", { defaultValue: "Next" })}
                  aria-disabled={!canGoNext}
                  className={cn(
                    "flex absolute right-2 top-1/2 -translate-y-1/2 bg-white/95 hover:bg-white border border-border shadow-sm text-foreground rounded-full p-2.5 z-30 transition-colors min-w-11 min-h-11 items-center justify-center",
                    !canGoNext && "opacity-35 pointer-events-none",
                  )}
                  data-testid="button-img-next"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </>
            )}

            {listing.isBoosted && (
              <div
                className="absolute top-2 left-2 z-10 bg-amber-500 text-white text-[10px] uppercase tracking-wider font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-sm"
                data-testid="pdp-boost-sponsored-badge"
              >
                <Zap className="h-3 w-3" aria-hidden="true" /> {t("listing.sponsored", { defaultValue: "Sponsored" })}
              </div>
            )}

            {currentMedia?.isPromo && (
              <div className="absolute bottom-12 left-2 z-10 bg-orange-500 text-white text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-sm flex items-center gap-1 shadow-sm">
                <Film className="h-3 w-3" aria-hidden="true" /> {t("tr.promoVideo")}
              </div>
            )}

            {/* Search similar — keep on mobile; desktop link lives under gallery chrome */}
            <button
              type="button"
              onClick={handleSearchSimilar}
              data-testid="button-search-similar"
              className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 max-w-[min(92%,280px)] px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-sm border border-border/50 shadow-sm text-[11px] font-semibold text-foreground hover:bg-white active:scale-[0.98] transition-all lg:hidden"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{t("listing.searchSimilar")}</span>
            </button>

            {/* Desktop hover-to-zoom — below arrows (z-5); does not intercept nav button clicks */}
            {currentMedia?.type !== "video" && (
              <div
                className="hidden lg:block absolute inset-0 z-[5] cursor-zoom-in"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = ((e.clientX - rect.left) / rect.width - 0.5) * -80;
                  const y = ((e.clientY - rect.top) / rect.height - 0.5) * -80;
                  setZoom(2.2);
                  setPanX(x);
                  setPanY(y);
                }}
                onMouseLeave={() => { setZoom(1); setPanX(0); setPanY(0); }}
                onDoubleClick={() => setGalleryFullscreen(true)}
                aria-hidden
              />
            )}
          </div>
        </div>

        {/* Dots + counter + zoom/expand hints */}
        <div className="flex items-center justify-between gap-3 px-3 py-2 lg:px-0">
          {totalMedia > 1 ? (
            <div className="flex items-center gap-3" aria-hidden="true">
              <div className="flex gap-1.5 items-center">
                {mediaItems.map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => goToImage(i)}
                    className={cn(
                      "rounded-full transition-all",
                      i === imgIndex
                        ? item.type === "video" ? "bg-[#F97316] w-2 h-2" : "bg-foreground w-2 h-2"
                        : "bg-muted-foreground/35 w-1.5 h-1.5",
                    )}
                    aria-label={`Go to media ${i + 1}`}
                  />
                ))}
              </div>
              <span className="text-[12px] text-muted-foreground tabular-nums font-medium" data-testid="gallery-counter">
                {imgIndex + 1}/{totalMedia}
              </span>
            </div>
          ) : <span />}
          <div className="hidden lg:flex items-center gap-3 text-[12px] text-muted-foreground">
            <button
              type="button"
              onClick={handleSearchSimilar}
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
              data-testid="button-search-similar-desktop"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="truncate max-w-[160px]">{t("listing.searchSimilar")}</span>
            </button>
            <span className="inline-flex items-center gap-1">
              <Search className="h-3.5 w-3.5" />
              {t("listing.hoverToZoom", { defaultValue: "Hover to zoom" })}
            </span>
            <button
              type="button"
              onClick={() => setGalleryFullscreen(true)}
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
              data-testid="button-gallery-fullscreen"
              aria-label={t("listing.fullscreen", { defaultValue: "Fullscreen" })}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Compact emerald strip — short labels so mobile never truncates mid-word */}
        <div
          className="flex items-stretch bg-[#065F46] text-white lg:rounded-b-md"
          data-testid="pdp-emerald-benefits-strip"
        >
          <div className="flex flex-1 items-center justify-center gap-1.5 px-1.5 py-2 min-w-0 border-r border-white/25">
            <Shield className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
            <p className="text-[10px] sm:text-[11px] font-extrabold leading-tight">{t("listing.trustSecure", { defaultValue: "Secure" })}</p>
          </div>
          <div className="flex flex-1 items-center justify-center gap-1.5 px-1.5 py-2 min-w-0 border-r border-white/25">
            <Truck className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
            <p className="text-[10px] sm:text-[11px] font-extrabold leading-tight">{t("listing.trustShip", { defaultValue: "Shipping" })}</p>
          </div>
          <div className="flex flex-1 items-center justify-center gap-1.5 px-1.5 py-2 min-w-0">
            <BadgeCheck className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
            <p className="text-[10px] sm:text-[11px] font-extrabold leading-tight">{t("listing.trustProtect", { defaultValue: "Protected" })}</p>
          </div>
        </div>
      </div>

      {/* ══════════ CENTER: PRODUCT INFO ══════════ */}
      <div className="min-w-0">

        {/* ── TITLE + RATING + PRICE ── */}
        <div className="px-4 py-2.5 space-y-1.5 border-b border-border/60 lg:border-0 lg:px-0 lg:pt-0">
          <h1 className="text-[16px] md:text-[22px] lg:text-[24px] font-bold text-foreground leading-snug tracking-tight" data-testid="pdp-title">
            {listing.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            <button
              type="button"
              onClick={() => setLocation(`/profile/${listing.sellerId}`)}
              className="text-[#0066c0] hover:underline font-medium"
              data-testid="button-view-seller"
            >
              {t("listing.soldBy")} {listing.sellerName}
              {listing.sellerIsVerified && <BadgeCheck className="inline h-3.5 w-3.5 ml-1 fill-blue-500 text-white align-text-bottom" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handlePdpTabClick("reviews")}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
            data-testid="pdp-rating-link"
          >
            <span className="flex items-center gap-0.5" aria-hidden>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={cn(
                    "h-3.5 w-3.5",
                    n <= Math.round(listing.sellerRating)
                      ? "fill-amber-400 text-amber-400"
                      : "fill-transparent text-muted-foreground/45",
                  )}
                />
              ))}
            </span>
            <span className="tabular-nums text-[13px] text-muted-foreground">
              {listing.sellerRating.toFixed(1)}
              {typeof (listing as any).sellerReviewCount === "number" && (
                <span>
                  {" "}({t("profile.reviewCount", {
                    count: (listing as any).sellerReviewCount,
                    defaultValue: "{{count}} reviews",
                  })})
                </span>
              )}
            </span>
          </button>

          {/* Price — real promo savings only */}
          <div className="flex items-baseline gap-2.5 flex-wrap pt-1">
            <span
              className={cn(
                "text-[26px] md:text-[28px] font-bold tabular-nums leading-none",
                promoValidation?.valid ? "text-[hsl(152,65%,22%)]" : "text-foreground",
              )}
              data-testid="pdp-price"
            >
              {promoValidation?.valid
                ? `$${promoValidation.finalPrice.toFixed(2)}`
                : formatPrice(listing.price, country, (listing as any).currency)}
            </span>
            {promoValidation?.valid && promoValidation.discountAmount > 0 && (
              <>
                <span className="text-sm line-through text-muted-foreground tabular-nums">
                  ${effectiveListingPriceUsd.toFixed(2)}
                </span>
                <span className="text-[11px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-full">
                  −${promoValidation.discountAmount.toFixed(2)} {t("checkout.discount")}
                </span>
              </>
            )}
          </div>

          {/* Compact availability — backend fields only; no duplicate escrow card */}
          <div className="space-y-1 pt-0.5" data-testid="pdp-price-meta">
            {listing.status === "sold" ? (
              <p className="text-[13px] font-bold text-red-600">{t("checkout.soldBadge")}</p>
            ) : ((listing as any).stockQuantity != null && (listing as any).stockQuantity <= 0) ? (
              <p className="text-[13px] font-bold text-red-600" data-testid="pdp-out-of-stock">
                {t("listing.outOfStock", { defaultValue: "Out of stock" })}
              </p>
            ) : (listing as any).stockQuantity != null && (listing as any).stockQuantity <= 5 ? (
              <p className="text-[13px] font-bold text-red-600" data-testid="pdp-in-stock">
                {t("checkout.almostGoneWithCount", { count: (listing as any).stockQuantity })}
                <span className="font-semibold text-foreground/70"> · {conditionLabel}</span>
              </p>
            ) : inStock ? (
              <p className="text-[13px] font-bold text-[hsl(152,65%,28%)]" data-testid="pdp-in-stock">
                {t("listing.inStock", { defaultValue: "In Stock" })}
                <span className="font-semibold text-foreground/70"> · {conditionLabel}</span>
                {rawStock != null ? (
                  <span className="font-medium text-muted-foreground"> · {t("listing.stockCurrent", { count: maxBuyQty })}</span>
                ) : null}
              </p>
            ) : null}

            {(((listing as any).shippingCarriers?.length > 0) ||
              (listing as any).shippingCost != null ||
              isLocalDeliveryCountry(listing.country)) && (
              <p className="text-[12px] text-[#065F46] font-semibold flex items-center gap-1.5" data-testid="pdp-shipping-meta">
                <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t("listing.shippingAtCheckout", { defaultValue: "Shipping & delivery confirmed at checkout" })}
              </p>
            )}

            {/* Pickup only when seller explicitly marks pickup-capable */}
            {String((listing as any).deliveryMethod || "").toLowerCase().includes("pickup") && (
              <p className="text-[12px] text-foreground/80 font-medium" data-testid="pdp-pickup-meta">
                {t("listing.pickupAvailable", { defaultValue: "Pickup available (confirm at checkout)" })}
              </p>
            )}

            {(localizedReturnPolicy || returnWindowDays != null) && (
              <p className="text-[12px] text-muted-foreground leading-snug" data-testid="pdp-return-meta">
                {localizedReturnPolicy || t("tr.returnDays", { count: returnWindowDays })}
              </p>
            )}

            {(listing as any).itemSize ? (
              <div className="flex flex-wrap gap-2 pt-0.5">
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg border-2 border-[#F97316] text-[12px] font-semibold bg-orange-50/50">
                  {t("listing.size", { defaultValue: "Size" })}: {(listing as any).itemSize}
                </span>
              </div>
            ) : null}
          </div>

          {/* BNPL teaser */}
          {!contactOnly && bnplSettings && (bnplSettings.affirmEnabled || bnplSettings.klarnaEnabled) && (
            <button
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={handleBuyNowClick}
            >
              <span>{t("tr.payToday")} <strong className="text-foreground">${(effectiveListingPriceUsd / 3).toFixed(2)}</strong> {t("tr.payTodayWith")}</span>
              {bnplSettings.affirmEnabled && <span className="font-black text-[#00d647]">Affirm</span>}
              {bnplSettings.klarnaEnabled && <><span>&</span><span className="font-black text-[#ff69a2]">Klarna</span></>}
              <ChevronRight className="h-3 w-3" />
            </button>
          )}

          {/* Promo code */}
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-dashed border-border bg-muted/30 text-xs">
            <Gift className="h-3.5 w-3.5 text-[#F97316] flex-shrink-0" />
            <input
              value={promoCode}
              onChange={e => setPromoCode(e.target.value.toUpperCase())}
              placeholder={t("cart.promoPlaceholder")}
              className="flex-1 bg-transparent outline-none text-foreground min-w-0 placeholder:text-muted-foreground"
            />
            {promoCode.length >= 3 && (
              <button onClick={validatePromoCode} disabled={promoValidating} className="text-[#F97316] font-black flex-shrink-0 disabled:opacity-50">
                {promoValidating ? "…" : "Aplike"}
              </button>
            )}
          </div>
          {promoValidation?.valid && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs font-bold text-green-700">
              <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
              ${promoValidation.discountAmount.toFixed(2)} reduksyon aplike · Total: ${promoValidation.finalPrice.toFixed(2)}
            </div>
          )}
          {promoError && <p className="text-xs text-red-500">{promoError}</p>}
        </div>

        {/* Stock hint on mobile — quantity lives in the sticky purchase bar */}
        {!isOwner && listing.status === "available" && rawStock != null && (
          <div className="px-4 py-2 border-b border-border/60 lg:hidden">
            <p className="text-[12px] text-muted-foreground tabular-nums">
              {t("listing.stockCurrent", { count: maxBuyQty })} · {conditionLabel}
              {(listing as any).weightLbs != null && <> · {(listing as any).weightLbs} lbs</>}
            </p>
          </div>
        )}
      </div>{/* end center column */}

      {/* ══════════ RIGHT: DESKTOP PURCHASE PANEL ══════════ */}
      <aside
        className="hidden lg:block sticky top-24 self-start"
        data-testid="pdp-purchase-panel"
      >
        <div className="border border-border/80 bg-white p-5 space-y-3.5 rounded-md">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-[30px] font-bold tabular-nums tracking-tight leading-none">
              {promoValidation?.valid
                ? `$${promoValidation.finalPrice.toFixed(2)}`
                : formatPrice(listing.price, country, (listing as any).currency)}
            </span>
            {promoValidation?.valid && promoValidation.discountAmount > 0 && (
              <>
                <span className="text-sm line-through text-muted-foreground tabular-nums">
                  ${effectiveListingPriceUsd.toFixed(2)}
                </span>
                <span className="text-[11px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-sm">
                  −${promoValidation.discountAmount.toFixed(2)}
                </span>
              </>
            )}
          </div>

          <div className="flex items-start gap-2 text-[13px]">
            <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-[#065F46]" />
            <div>
              {(((listing as any).shippingCarriers?.length > 0) ||
                (listing as any).shippingCost != null ||
                isLocalDeliveryCountry(listing.country)) && (
                <p className="leading-snug font-semibold text-[#065F46]">
                  {t("listing.shippingAtCheckout", { defaultValue: "Shipping & delivery confirmed at checkout" })}
                </p>
              )}
              <p className="text-[12px] text-[#0066c0] mt-1 flex items-center gap-1">
                {t("home.deliverTo", { defaultValue: "Deliver to" })}{" "}
                {deliveryDestination
                  || t("home.chooseDeliveryDestination", { defaultValue: "Choose delivery destination" })}
              </p>
              {productLocation && (
                <p className="text-[12px] text-muted-foreground mt-1" data-testid="pdp-product-location-desktop">
                  {t("listing.productLocation", { defaultValue: "Product location" })}: {productLocation}
                </p>
              )}
            </div>
          </div>

          {inStock ? (
            <p className="text-[14px] font-bold text-[hsl(152,65%,28%)]">
              {t("listing.inStock", { defaultValue: "In Stock" })}
            </p>
          ) : (
            <p className="text-[14px] font-bold text-red-600">{t("checkout.soldBadge")}</p>
          )}

          {!contactOnly && !isOwner && listing.status === "available" && !inStock && (
            <div
              className="w-full h-12 rounded-md border border-red-200 bg-red-50 text-red-700 font-bold text-[14px] flex items-center justify-center gap-2"
              data-testid="pdp-out-of-stock-desktop"
            >
              {t("listing.outOfStock", { defaultValue: "Out of stock" })}
            </div>
          )}

          {!contactOnly && !isOwner && listing.status === "available" && inStock && (
            <>
              <div
                className="flex items-center justify-between h-11 rounded-md border border-border bg-muted/30 px-1.5"
                data-testid="pdp-quantity-select-desktop"
              >
                <span className="sr-only">{t("listing.quantity", { defaultValue: "Quantity" })}</span>
                <button
                  type="button"
                  onClick={() => adjustBuyQty(-1)}
                  disabled={!canPurchaseQty || buyQty <= 1}
                  aria-label={t("listing.decreaseQty")}
                  className="h-9 w-9 rounded-md flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-40"
                  data-testid="button-qty-decrease-desktop"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[2ch] text-center text-[15px] font-bold tabular-nums" aria-live="polite">
                  {buyQty}
                </span>
                <button
                  type="button"
                  onClick={() => adjustBuyQty(1)}
                  disabled={!canPurchaseQty || buyQty >= maxBuyQty}
                  aria-label={t("listing.increaseQty")}
                  className="h-9 w-9 rounded-md flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-40"
                  data-testid="button-qty-increase-desktop"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Primary CTA — Add to Cart */}
              <button
                type="button"
                onClick={handleAddToCartClick}
                disabled={!canPurchaseQty}
                data-testid="button-add-to-cart-desktop"
                className={cn(
                  "w-full h-12 rounded-md font-bold text-[15px] flex items-center justify-center gap-2 transition-all disabled:opacity-50",
                  isInCart(id)
                    ? "bg-[hsl(152,65%,22%)] text-white"
                    : "bg-[#FFD814] hover:bg-[#F7CA00] text-foreground",
                )}
              >
                <ShoppingCart className="h-4 w-4" />
                {isInCart(id) ? t("listing.inCart") : t("listing.addToCart")}
              </button>
              {/* Secondary — Buy Now (quieter than primary) */}
              <button
                type="button"
                onClick={handleBuyNowClick}
                disabled={!canPurchaseQty}
                data-testid="button-buy-now-desktop"
                className="w-full h-11 rounded-md font-bold text-[14px] text-[#F97316] bg-white border border-[#F97316]/70 hover:bg-orange-50 flex flex-col items-center justify-center leading-tight transition-all disabled:opacity-50"
              >
                <span>{t("buttons.buyNow")}</span>
                <span className="text-[11px] font-semibold opacity-90">
                  {promoValidation?.valid
                    ? `$${promoValidation.finalPrice.toFixed(2)}`
                    : formatPrice(listing.price, country, (listing as any).currency)}
                  {buyQty > 1 ? ` ×${buyQty}` : ""}
                </span>
              </button>
            </>
          )}

          {!isOwner && (
            <button
              type="button"
              onClick={handleChat}
              disabled={createConv.isPending}
              data-testid="button-chat-seller-desktop"
              className="w-full h-10 rounded-md border border-border text-foreground/80 text-[13px] font-semibold flex items-center justify-center gap-2 hover:bg-muted/40 transition-colors disabled:opacity-50"
            >
              <MessageCircle className="h-4 w-4" />
              {createConv.isPending ? t("buttons.openingChat") : t("buttons.messageSeller")}
            </button>
          )}

          <div className="pt-1 space-y-1.5 text-[12px] text-muted-foreground border-t border-border/60">
            <p>
              {t("listing.soldBy")}{" "}
              <button type="button" onClick={() => setLocation(`/profile/${listing.sellerId}`)} className="text-[#0066c0] font-semibold hover:underline">
                {listing.sellerName}
              </button>
            </p>
            {(localizedReturnPolicy || returnWindowDays != null) && (
              <p className="flex items-start gap-1.5 text-foreground/80 leading-snug" data-testid="pdp-buybox-return">
                <CheckCircle2 className="h-3.5 w-3.5 text-[hsl(152,65%,28%)] shrink-0 mt-0.5" />
                <span>{localizedReturnPolicy || t("tr.returnDays", { count: returnWindowDays })}</span>
              </p>
            )}
            <p className="flex items-center gap-1.5 text-foreground/80">
              <Shield className="h-3.5 w-3.5 text-[hsl(152,65%,28%)] shrink-0" />
              {t("tr.escrow")}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleFav}
              className="flex-1 h-10 rounded-md border border-border text-[13px] font-semibold flex items-center justify-center gap-2 hover:bg-muted/40 transition-colors"
              data-testid="button-favorite-desktop"
            >
              <Heart className={cn("h-4 w-4", isFav && "fill-red-500 text-red-500")} />
              {isFav ? t("listing.inWishlist", { defaultValue: "Saved" }) : t("listing.addToWishlist", { defaultValue: "Save" })}
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="h-10 w-10 rounded-md border border-border flex items-center justify-center hover:bg-muted/40 transition-colors"
              aria-label={t("buttons.share")}
              data-testid="button-share-listing-desktop"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      </div>{/* end desktop three-column stage */}

      {/* Desktop trust bar removed — emerald strip + buy-box escrow already cover policies (dedupe) */}

      {/* Safety actions */}
      {user && user.id !== listing.sellerId && (
        <div className="flex items-center justify-end gap-3 px-4 py-1.5 text-[11px] border-b border-border/50 bg-muted/20 lg:max-w-[1440px] lg:mx-auto">
          <button
            type="button"
            className="text-muted-foreground hover:text-destructive transition-colors"
            disabled={blockLoading}
            onClick={async () => {
              setBlockLoading(true);
              try {
                const r = await fetch(`/api/users/${listing.sellerId}/block`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
                if (!r.ok) throw new Error();
                queryClient.getQueryCache().getAll().forEach((q) => queryClient.setQueryData(q.queryKey, (d: any) => {
                  if (Array.isArray(d)) return d.filter((x: any) => x?.sellerId !== listing.sellerId);
                  if (d?.listings && Array.isArray(d.listings)) return { ...d, listings: d.listings.filter((x: any) => x?.sellerId !== listing.sellerId) };
                  return d;
                }));
                setLocation("/");
                await queryClient.invalidateQueries({ predicate: (q) => q.queryKey.some((x) => typeof x === "string" && x.toLowerCase().includes("listing")) });
              } finally { setBlockLoading(false); }
            }}
          >
            {blockLoading
              ? t("listing.blocking", { defaultValue: "Blocking…" })
              : t("listing.blockUser", { defaultValue: "Block user" })}
          </button>
          <span className="text-border" aria-hidden>·</span>
          <button
            type="button"
            className="text-muted-foreground hover:text-destructive transition-colors"
            onClick={() => fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ targetType: "listing", targetId: listing.id, reason: "Inappropriate or abusive content" }) })}
          >
            {t("listing.reportListing", { defaultValue: "Report listing" })}
          </button>
          <span className="text-border" aria-hidden>·</span>
          <button
            type="button"
            className="text-muted-foreground hover:text-destructive transition-colors"
            data-testid="button-report-seller"
            onClick={() => fetch("/api/reports", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                targetType: "user",
                targetId: listing.sellerId,
                reason: "Seller reported for policy or safety concerns",
              }),
            })}
          >
            {t("listing.reportSeller", { defaultValue: "Report seller" })}
          </button>
        </div>
      )}

      {/* Product video plays inside the media carousel above (not a Boost promo). */}

      {/* ══════════ BELOW-FOLD SECTIONS ══════════ */}
      <div className="pb-8 lg:max-w-[1440px] lg:mx-auto lg:px-4">

        {/* Sticky scope ends before Related Products so the tab bar unsticks
            and never floats over the related grid. */}
        <div data-testid="pdp-details-sticky-scope">

        {/* ── PDP TABS ──
            Sticky under the green header while inside Product Details.
            --pdp-tabs-sticky-top is measured (0 on mobile scroller; header height on desktop). */}
        <div
          ref={pdpTabsRef}
          className="sticky z-30 bg-white border-b border-border"
          style={{ top: "var(--pdp-tabs-sticky-top, 0px)" }}
          data-testid="pdp-tabs"
        >
          <div className="flex overflow-x-auto scrollbar-none" role="tablist">
            {([
              { id: "details" as const, label: t("listing.description", { defaultValue: "Product Details" }) },
              { id: "specs" as const, label: t("listing.specifications", { defaultValue: "Specifications" }) },
              { id: "reviews" as const, label: t("listing.reviews", { defaultValue: "Reviews" }) },
              { id: "qa" as const, label: t("listing.qa", { defaultValue: "Q&A" }) },
            ]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={pdpTab === tab.id}
                onClick={() => handlePdpTabClick(tab.id)}
                className={cn(
                  "flex-shrink-0 px-4 py-3 text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap",
                  pdpTab === tab.id
                    ? "border-[#F97316] text-[#F97316]"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
                data-testid={`pdp-tab-${tab.id}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── SELLER CONTACT (always visible) ── */}
        <div className="px-4 py-3 space-y-2.5 border-b border-border/60" data-testid="pdp-seller-card">
          <button
            onClick={() => setLocation(`/profile/${listing.sellerId}`)}
            className="flex items-center gap-2.5 w-full text-left"
            data-testid="pdp-view-seller"
          >
            <Avatar className="h-11 w-11 flex-shrink-0">
              <AvatarImage src={listing.sellerAvatar ?? undefined} />
              <AvatarFallback className="bg-[#065F46] text-white font-bold text-sm">{listing.sellerName[0]}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#065F46] mb-0.5">
                {t("listing.officialStore", { defaultValue: "Official store" })}
              </p>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-[14px] text-foreground">{listing.sellerName}</span>
                {listing.sellerIsVerified && <BadgeCheck className="h-3.5 w-3.5 fill-blue-500 text-white" />}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                <span>{listing.sellerRating.toFixed(1)}</span>
                <span>· {t("listing.viewProfile")}</span>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          </button>

          {!isOwner && <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={handleChat} disabled={createConv.isPending} data-testid="button-chat-seller">
              <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
              {createConv.isPending ? t("buttons.openingChat") : t("buttons.messageSeller")}
            </Button>
            {!contactOnly && isHaitiListingCountry && sellerPhone && (
              <Button variant="outline" size="sm" className="flex-1" onClick={handleCallSeller} data-testid="button-call-seller">
                <Phone className="h-3.5 w-3.5 mr-1.5" /> {t("buttons.callSeller")}
              </Button>
            )}
          </div>}

          {/* WhatsApp CTA removed from PDP — Flexa messaging is the supported channel. */}
        </div>

        {/* Social engagement — always visible (not buried only in Q&A). Soft-fails if API 404. */}
        {id ? (
          <div className="px-4 py-2 border-b border-border/60" data-testid="pdp-engagement-slot">
            <ProductEngagementBar listingId={Number(id)} />
          </div>
        ) : null}

        {/* ── TAB PANELS ── */}
        <div
          ref={pdpTabPanelRef}
          className="scroll-mt-[3.25rem] md:scroll-mt-[7.5rem]"
          data-testid="pdp-tab-panel"
        >

        {/* ── TAB: DETAILS ── */}
        {pdpTab === "details" && (
          <>
            <div className="px-4 py-3 space-y-2">
              <h2 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{t("listing.description")}</h2>
              {(() => {
                const raw = (listing.description ?? "").trim();
                const needsToggle = raw.length > 280;
                const shown = !needsToggle || descExpanded ? raw : `${raw.slice(0, 280).trimEnd()}…`;
                return (
                  <div>
                    <p className="text-[13px] text-foreground/85 leading-relaxed whitespace-pre-wrap">{shown || "—"}</p>
                    {needsToggle ? (
                      <button
                        type="button"
                        onClick={() => setDescExpanded((v) => !v)}
                        className="mt-1.5 text-[13px] font-extrabold text-[#065F46] hover:underline"
                        data-testid="pdp-description-toggle"
                      >
                        {descExpanded
                          ? t("listing.seeLess", { defaultValue: "See less" })
                          : t("listing.seeMore", { defaultValue: "See more" })}
                      </button>
                    ) : null}
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge variant="outline" className="text-xs">{listing.category}</Badge>
                <Badge variant="secondary" className="text-xs">{conditionLabel}</Badge>
                {(listing as any).weightLbs != null && (
                  <Badge variant="outline" className="text-xs gap-1">{(listing as any).weightLbs} lbs</Badge>
                )}
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="h-3 w-3" /> {(listing as any).city ?? listing.location}
                </div>
                {country && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Globe className="h-3 w-3" /> {country}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border">
                <span>{formatViewCount(displayViewCount ?? listing.viewCount ?? 0)} {t("listing.views")}</span>
                <span>{listing.favoriteCount} {t("listing.saves")}</span>
                <span>{t("listing.postedOn")} {new Date(listing.createdAt).toLocaleDateString()}</span>
              </div>
            </div>

            {(returnPolicyText || returnWindowDays != null || isLocalDeliveryCountry(listing.country)) && (
              <div className="px-4 py-3">
                <h2 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">{t("tr.deliveryReturns")}</h2>
                <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
                  {(localizedReturnPolicy || returnWindowDays != null) && (
                    <div className="flex items-start gap-2.5 px-3 py-2.5 bg-green-50/70" data-testid="pdp-returns-block">
                      <span className="text-base leading-none mt-0.5" aria-hidden>↩️</span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-green-800 leading-tight">
                          {localizedReturnPolicy || t("tr.returnDays", { count: returnWindowDays })}
                        </p>
                        {returnWindowDays != null && returnPolicyText ? (
                          <p className="text-[11px] text-green-700/80 mt-0.5 leading-snug">
                            {t("tr.returnDays", { count: returnWindowDays })}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {isLocalDeliveryCountry(listing.country) && (
                    <div className="flex items-start gap-2.5 px-3 py-2.5 bg-blue-50/70">
                      <span className="text-base leading-none mt-0.5" aria-hidden>🚗</span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-blue-800 leading-tight">
                          {isHaitiListingCountry ? t("tr.deliveryDriver") : t("tr.localDelivery")}
                        </p>
                        <p className="text-[11px] text-blue-700/80 mt-0.5 leading-snug">
                          {isHaitiListingCountry ? t("tr.deliveryDriverDesc") : t("tr.localDeliveryDesc")}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* ── TAB: SPECS ── */}
        {pdpTab === "specs" && (
          <div className="px-4 py-3">
            <h2 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3">
              {t("listing.specifications", { defaultValue: "Specifications" })}
            </h2>
            <dl className="rounded-xl border border-border divide-y divide-border overflow-hidden text-[13px]">
              {[
                { label: t("search.condition"), value: conditionLabel },
                { label: t("sell.category", { defaultValue: "Category" }), value: listing.category },
                listing.subcategory ? { label: t("sell.subcategory", { defaultValue: "Subcategory" }), value: listing.subcategory } : null,
                country ? { label: t("listing.location", { defaultValue: "Location" }), value: [(listing as any).city, country].filter(Boolean).join(", ") } : null,
                (listing as any).weightLbs != null ? { label: t("listing.weight", { defaultValue: "Weight" }), value: `${(listing as any).weightLbs} lbs` } : null,
                rawStock != null ? { label: t("listing.stock", { defaultValue: "Stock" }), value: String(maxBuyQty) } : null,
              ].filter(Boolean).map((row) => (
                <div key={row!.label} className="grid grid-cols-2 gap-2 px-3 py-2.5">
                  <dt className="text-muted-foreground font-medium">{row!.label}</dt>
                  <dd className="text-foreground font-semibold text-right">{row!.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {/* ── TAB: REVIEWS ── */}
        {pdpTab === "reviews" && (
          <div className="px-4 py-3 space-y-3">
            <div className="flex items-center gap-2">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
              <span className="text-lg font-bold tabular-nums">{listing.sellerRating.toFixed(1)}</span>
              <span className="text-sm text-muted-foreground">{t("listing.sellerRating", { defaultValue: "Seller rating" })}</span>
            </div>
            {user && !isOwner && (
              <button
                onClick={() => setLocation("/orders")}
                className="flex items-center gap-2 text-sm text-[#F97316] font-semibold hover:underline"
                data-testid="button-leave-review"
              >
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {t("review.rateAfterDelivery", {
                  defaultValue: "Rate from a delivered order",
                })}
              </button>
            )}
            <p className="text-[12px] text-muted-foreground">
              {t("listing.reviewsHint", {
                defaultValue:
                  "Reviews are only accepted after a completed delivery for this listing. Open your orders to leave a verified rating.",
              })}
            </p>
          </div>
        )}

        {/* ── TAB: Q&A (comments) ── */}
        {pdpTab === "qa" && (
          <div className="px-4 pt-2 pb-2">
            <CommentsSection listingId={id} />
          </div>
        )}

        {/* ── OWNER ACTIONS — compact emerald toolbar ── */}
        {isOwner && (
          <div
            className="mx-4 my-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-2 space-y-2"
            data-testid="listing-owner-panel"
          >
            <div className="flex items-center gap-1.5 px-0.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#065F46]" aria-hidden="true" />
              <p className="text-[13px] font-extrabold text-[#064E3B]">
                {t("listing.yourProduct", { defaultValue: "Your Product" })}
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setLocation(`/sell?edit=${id}`)}
                className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] border border-black/10 bg-white text-[#064E3B] text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
                data-testid="button-edit-listing"
              >
                <Pencil className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{t("buttons.edit")}</span>
              </button>
              <button
                type="button"
                onClick={() => setLocation(`/boost/${id}`)}
                className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] bg-[#F97316] text-white text-[13px] font-extrabold inline-flex items-center justify-center gap-1.5"
                data-testid="button-boost-listing"
              >
                <Zap className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{t("buttons.boostListing", { defaultValue: "Boost" })}</span>
              </button>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const makeVisible = listing.status === "removed";
                  try {
                    await apiFetch(`/api/listings/${id}`, {
                      method: "PUT",
                      body: JSON.stringify({ status: makeVisible ? "available" : "removed" }),
                    });
                    toast({
                      title: makeVisible
                        ? t("listing.productRestored", { defaultValue: "Product restored" })
                        : t("listing.productHidden", { defaultValue: "Product hidden" }),
                    });
                    queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
                    queryClient.invalidateQueries({ queryKey: getGetFeaturedListingsQueryKey() });
                    queryClient.invalidateQueries({ queryKey: getGetUserListingsQueryKey(listing.sellerId) });
                    queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() });
                  } catch {
                    toast({ title: t("common.error", { defaultValue: "Error" }), variant: "destructive" });
                  }
                }}
                className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] border border-black/10 bg-white text-[#064E3B] text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
                data-testid="button-hide-listing"
              >
                {listing.status === "removed" ? (
                  <Eye className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {listing.status === "removed"
                    ? t("buttons.unhide", { defaultValue: "Unhide" })
                    : t("buttons.hide", { defaultValue: "Hide" })}
                </span>
              </button>
              {listing.status === "available" ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/listings/${id}`, { method: "PUT", body: JSON.stringify({ status: "sold" }) });
                      toast({ title: t("listing.markedSold", { defaultValue: "Marked as sold" }) });
                      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) });
                      queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
                      queryClient.invalidateQueries({ queryKey: getGetFeaturedListingsQueryKey() });
                      queryClient.invalidateQueries({ queryKey: getGetUserListingsQueryKey(listing.sellerId) });
                      queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() });
                    } catch { toast({ title: t("common.error", { defaultValue: "Error" }), variant: "destructive" }); }
                  }}
                  className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] border border-black/10 bg-white text-[#064E3B] text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
                  data-testid="button-mark-sold"
                >
                  <CheckCircle2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="truncate">{t("buttons.markAsSold", { defaultValue: "Sold" })}</span>
                </button>
              ) : listing.status === "sold" ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/listings/${id}`, { method: "PUT", body: JSON.stringify({ status: "available" }) });
                      toast({ title: t("listing.relisted", { defaultValue: "Re-listed as available" }) });
                      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) });
                      queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
                      queryClient.invalidateQueries({ queryKey: getGetFeaturedListingsQueryKey() });
                      queryClient.invalidateQueries({ queryKey: getGetUserListingsQueryKey(listing.sellerId) });
                    } catch { toast({ title: t("common.error", { defaultValue: "Error" }), variant: "destructive" }); }
                  }}
                  className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] border border-black/10 bg-white text-[#064E3B] text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
                  data-testid="button-relist"
                >
                  <span className="truncate">{t("buttons.relist", { defaultValue: "Relist" })}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] border border-red-300/70 bg-white text-[#B91C1C] text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
                data-testid="button-delete-listing"
              >
                <Trash2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{t("buttons.delete", { defaultValue: "Delete" })}</span>
              </button>
              <button
                type="button"
                onClick={() => setLocation("/settings/analytics")}
                className="flex-1 min-w-0 h-11 min-h-[44px] max-h-12 rounded-[10px] border border-black/10 bg-white text-[#064E3B] text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
                data-testid="button-owner-stats"
              >
                <BarChart2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{t("listing.statistics", { defaultValue: "Stats" })}</span>
              </button>
            </div>
            {(listing as any).stockQuantity != null && (
              <button
                onClick={() => { setRestockQty("10"); setRestockOpen(true); }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-[10px] border border-dashed border-orange-400/60 bg-white text-sm hover:bg-orange-50 transition-colors"
                data-testid="button-restock"
              >
                <span className="text-orange-700 font-semibold text-[13px]">
                  {t("listing.stockCurrent", { count: (listing as any).stockQuantity })}
                </span>
                <span className="text-[11px] bg-orange-500 text-white px-2 py-0.5 rounded-full font-bold">{t("buttons.addStock")}</span>
              </button>
            )}
          </div>
        )}

        {isAdminViewer && !isOwner && (
          <div className="px-4 py-2.5 border-y bg-amber-50/40 dark:bg-amber-950/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300 min-w-0">
              <Shield className="h-3.5 w-3.5 flex-shrink-0" />
              <span className="truncate">{t("listing.adminControls")}</span>
              {isModeratorViewer && !canAdminBoost && (
                <span className="font-semibold normal-case tracking-normal text-amber-700/80 dark:text-amber-400/80">· Moderator</span>
              )}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs gap-1.5 border-amber-300/80 text-amber-900 dark:text-amber-200"
                  disabled={adminActioning !== null}
                  data-testid="button-admin-menu"
                >
                  <MoreHorizontal className="h-4 w-4" />
                  {adminActioning ? "..." : t("nav.more")}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => setLocation(`/sell?edit=${id}`)}
                  data-testid="button-admin-edit-listing"
                >
                  <Pencil className="h-3.5 w-3.5 mr-2" />
                  {t("listing.adminEdit")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={adminActioning !== null}
                  onClick={() => void handleAdminListingAction("approve")}
                  data-testid="button-admin-approve-listing"
                  className="text-green-700 focus:text-green-700 dark:text-green-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 mr-2" />
                  {t("listing.adminApprove")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={adminActioning !== null}
                  onClick={() => { setAdminReason(""); setAdminConfirmAction("reject"); }}
                  data-testid="button-admin-reject-listing"
                  className="text-amber-700 focus:text-amber-700 dark:text-amber-400"
                >
                  <AlertTriangle className="h-3.5 w-3.5 mr-2" />
                  {t("listing.adminReject")}
                </DropdownMenuItem>
                {canAdminBoost && (
                  <DropdownMenuItem
                    onClick={() => setLocation(`/boost/${id}`)}
                    data-testid="button-admin-boost-listing"
                  >
                    <Zap className="h-3.5 w-3.5 mr-2" />
                    {t("listing.adminBoost")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={adminActioning !== null}
                  onClick={() => setAdminConfirmAction("delete")}
                  data-testid="button-admin-delete-listing"
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5 mr-2" />
                  {t("listing.adminDelete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        {(listing.status !== "available" || isOwner) && (
          <div className="px-4 py-2.5">
            <Button variant="outline" className="w-full h-10" onClick={handleShare} data-testid="button-share-listing-secondary">
              <Share2 className="h-4 w-4 mr-2" /> {t("buttons.share")}
            </Button>
          </div>
        )}

        {!contactOnly && !isOwner && listing.status === "available" && (
          <div className="px-4 py-2.5">
            <Button variant="ghost" className="w-full h-10" onClick={() => setOfferOpen(true)} data-testid="button-make-offer">
              <Tag className="h-4 w-4 mr-2" /> {t("buttons.makeOffer")}
            </Button>
          </div>
        )}

        </div>{/* end pdp-tab-panel */}
        </div>{/* end pdp-details-sticky-scope — sticky tabs stop here */}

        {/* ── RELATED PRODUCTS (same category, real listings only) ──
            Outside sticky scope so the tab bar cannot cover this grid. */}
        {relatedListings.length > 0 && (
          <div className="px-4 pt-4 pb-2" data-testid="pdp-related">
            <h2 className="text-[15px] font-bold mb-3">
              {t("listing.relatedProducts", { defaultValue: "Related products" })}
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
              {relatedListings.map((item: any) => (
                <ListingCard key={item.id} listing={item} showAddToCart />
              ))}
            </div>
          </div>
        )}

        {/* Spacer so scroll content clears the always-fixed mobile purchase bar. */}
        {!isOwner && listing.status === "available" && (
          <div className="h-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:hidden" aria-hidden="true" />
        )}

      </div>

      {/* Compact sticky purchase bar: Message | Qty | Add to Cart | Buy Now */}
      {!isOwner && listing.status === "available" && !buyNowOpen && createPortal(
        <div
          data-testid="listing-purchase-bar"
          className="fm-pdp-purchase-bar fixed bottom-0 left-0 right-0 z-[60] bg-white/95 backdrop-blur-sm border-t border-border/60 shadow-[0_-4px_16px_rgba(0,0,0,0.07)] flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] lg:hidden"
        >
          {contactOnly ? (
            <Button className="w-full h-11 min-h-[44px]" onClick={handleChat} disabled={createConv.isPending} data-testid="button-contact-only-chat">
              <MessageCircle className="mr-2 h-4 w-4" />
              {createConv.isPending ? t("buttons.openingChat") : t("buttons.messageSeller")}
            </Button>
          ) : !inStock ? (
            <div
              className="w-full h-11 min-h-[44px] rounded-md border border-red-200 bg-red-50 text-red-700 font-bold text-[14px] flex items-center justify-center"
              data-testid="pdp-out-of-stock-mobile-bar"
            >
              {t("listing.outOfStock", { defaultValue: "Out of stock" })}
            </div>
          ) : <>
          <button
            type="button"
            onClick={handleChat}
            disabled={createConv.isPending}
            aria-label={t("buttons.messageSeller")}
            data-testid="button-chat-seller-mobile-bar"
            className="h-11 w-11 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full border-2 border-[#065F46] bg-[#ECFDF5] text-[#065F46] shrink-0 disabled:opacity-50"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
          </button>
          {/* Quantity stepper */}
          <div
            className="flex items-center h-11 min-h-[44px] max-h-[46px] rounded-full border border-border bg-muted/50 shrink-0"
            data-testid="pdp-quantity-stepper"
          >
            <button
              type="button"
              onClick={() => adjustBuyQty(-1)}
              disabled={!canPurchaseQty || buyQty <= 1}
              aria-label={t("listing.decreaseQty")}
              data-testid="button-qty-decrease"
              className="h-11 w-9 sm:w-10 flex items-center justify-center rounded-l-full text-foreground disabled:opacity-40 active:bg-muted"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
            </button>
            <span
              className="min-w-[1.5rem] sm:min-w-[1.75rem] text-center text-[14px] font-bold tabular-nums text-foreground"
              aria-live="polite"
              aria-label={t("listing.quantity", { defaultValue: "Quantity" })}
            >
              {buyQty}
            </span>
            <button
              type="button"
              onClick={() => adjustBuyQty(1)}
              disabled={!canPurchaseQty || buyQty >= maxBuyQty}
              aria-label={t("listing.increaseQty")}
              data-testid="button-qty-increase"
              className="h-11 w-9 sm:w-10 flex items-center justify-center rounded-r-full text-foreground disabled:opacity-40 active:bg-muted"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>

          {/* Add to Cart — compact yellow */}
          <button
            type="button"
            onClick={handleAddToCartClick}
            data-testid="button-add-to-cart"
            disabled={!canPurchaseQty}
            className={cn(
              "flex-[1.05] min-w-0 h-11 min-h-[44px] max-h-[46px] flex items-center justify-center gap-1 sm:gap-1.5 px-2 rounded-full font-bold transition-all active:scale-[0.98] disabled:opacity-50",
              isInCart(id)
                ? "bg-[hsl(152,65%,22%)] text-white"
                : "bg-[#FFD814] hover:bg-[#F7CA00] text-foreground shadow-sm",
            )}
          >
            <ShoppingCart className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
            <span className="text-[12px] sm:text-[13px] truncate">
              {isInCart(id) ? t("listing.inCart") : t("listing.addToCart")}
            </span>
          </button>

          {/* Buy Now — compact orange with live price */}
          <button
            type="button"
            onClick={handleBuyNowClick}
            data-testid="button-buy-now"
            disabled={!canPurchaseQty}
            className="flex-[1.15] min-w-0 h-11 min-h-[44px] max-h-[46px] px-2 flex flex-col items-center justify-center rounded-full font-bold text-white bg-[#F97316] hover:bg-[#ea6a0c] shadow-sm active:scale-[0.98] transition-all disabled:opacity-50 leading-tight"
          >
            <span className="text-[12px] sm:text-[13px] font-bold truncate max-w-full">{t("buttons.buyNow")}</span>
            <span className="text-[10px] font-semibold opacity-95 tabular-nums truncate max-w-full">
              {promoValidation?.valid
                ? `$${promoValidation.finalPrice.toFixed(2)}`
                : formatPrice(listing.price, country, (listing as any).currency)}
              {buyQty > 1 ? ` ×${buyQty}` : ""}
            </span>
          </button>
          </>}
        </div>,
        document.body
      )}

      {/* Gallery fullscreen */}
      <Dialog open={galleryFullscreen} onOpenChange={setGalleryFullscreen}>
        <DialogContent className="max-w-5xl w-[95vw] p-2 bg-black border-0">
          <DialogHeader className="sr-only">
            <DialogTitle>{listing.title}</DialogTitle>
          </DialogHeader>
          <div className="relative w-full aspect-[4/3] max-h-[85vh] flex items-center justify-center">
            {currentMedia?.type === "video" ? (
              <AdaptiveVideoPlayer
                src={currentMedia.url}
                poster={images[0] || null}
                muted={false}
                autoPlay
                controls
                showMuteToggle
                maxHeight="90vh"
                className="max-w-full max-h-full"
                data-testid="listing-video-fullscreen"
              />
            ) : currentMedia ? (
              <img src={currentMedia.url} alt={listing.title} className="max-w-full max-h-full object-contain" {...listingImageProps({ variant: "detail" })} />
            ) : null}
            {totalMedia > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepGallery(-1)}
                  disabled={!canGoPrev}
                  className={cn(
                    "absolute left-2 top-1/2 -translate-y-1/2 bg-white/95 rounded-full p-2.5 min-w-11 min-h-11 z-30",
                    !canGoPrev && "opacity-35 pointer-events-none",
                  )}
                  aria-label="Previous"
                  data-testid="button-img-prev-fullscreen"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={() => stepGallery(1)}
                  disabled={!canGoNext}
                  className={cn(
                    "absolute right-2 top-1/2 -translate-y-1/2 bg-white/95 rounded-full p-2.5 min-w-11 min-h-11 z-30",
                    !canGoNext && "opacity-35 pointer-events-none",
                  )}
                  aria-label="Next"
                  data-testid="button-img-next-fullscreen"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Offer Dialog */}
      {/* ── DELETE CONFIRM DIALOG ── */}
      {/* ── Restock Dialog ── */}
      <Dialog open={restockOpen} onOpenChange={setRestockOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {t("listing.restockTitle")}
            </DialogTitle>
          </DialogHeader>
          <div className="py-3 space-y-4">
            <p className="text-sm text-muted-foreground">
              {t("listing.stockCurrent", { count: (listing as any)?.stockQuantity ?? 0 })}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setRestockQty(q => String(Math.max(1, parseInt(q || "0") - 1)))}
                className="h-9 w-9 rounded-lg border border-border flex items-center justify-center text-lg font-bold hover:bg-muted transition-colors"
              >−</button>
              <Input
                type="number"
                min="1"
                max="9999"
                value={restockQty}
                onChange={e => setRestockQty(e.target.value)}
                className="text-center font-bold text-lg h-9"
              />
              <button
                onClick={() => setRestockQty(q => String(Math.min(9999, parseInt(q || "0") + 1)))}
                className="h-9 w-9 rounded-lg border border-border flex items-center justify-center text-lg font-bold hover:bg-muted transition-colors"
              >+</button>
            </div>
            <div className="flex gap-2">
              {[5, 10, 20, 50].map(n => (
                <button
                  key={n}
                  onClick={() => setRestockQty(String(n))}
                  className="flex-1 text-xs py-1.5 rounded-lg border border-border hover:bg-muted font-semibold transition-colors"
                >+{n}</button>
              ))}
            </div>
          </div>
          <DialogFooter className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={() => setRestockOpen(false)} disabled={restocking}>
              {t("buttons.cancel")}
            </Button>
            <Button
              className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-bold"
              disabled={restocking || !restockQty || parseInt(restockQty) < 1}
              onClick={async () => {
                const add = parseInt(restockQty);
                if (!add || add < 1) return;
                setRestocking(true);
                try {
                  const res = await fetch(`/api/listings/${id}/restock`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ add }),
                  });
                  if (!res.ok) throw new Error();
                  const data = await res.json();
                  toast({ title: t("listing.stockUpdated", { count: data.stockQuantity }) });
                  queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id) });
                  queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
                  queryClient.invalidateQueries({ queryKey: getGetUserListingsQueryKey((listing as any).sellerId) });
                  setRestockOpen(false);
                } catch {
                  toast({ title: t("errors.restock"), variant: "destructive" });
                } finally {
                  setRestocking(false);
                }
              }}
              data-testid="button-restock-confirm"
            >
              {restocking ? t("buttons.saving") : t("listing.addToStock", { count: restockQty })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={adminConfirmAction !== null}
        onOpenChange={(open) => {
          if (!open && adminActioning === null) {
            setAdminConfirmAction(null);
            setAdminReason("");
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className={cn("flex items-center gap-2", adminConfirmAction === "delete" && "text-destructive")}>
              {adminConfirmAction === "delete"
                ? <Trash2 className="h-5 w-5" />
                : <AlertTriangle className="h-5 w-5" />}
              {adminConfirmAction === "delete"
                ? t("listing.adminDeleteTitle")
                : t("listing.adminRejectTitle")}
            </DialogTitle>
          </DialogHeader>

          {adminConfirmAction === "reject" ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("listing.adminRejectPrompt")}</p>
              <Textarea
                value={adminReason}
                onChange={(event) => setAdminReason(event.target.value)}
                placeholder={t("listing.adminReasonPlaceholder")}
                rows={3}
                autoFocus
                data-testid="input-admin-reject-reason"
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-2">
              {t("listing.adminDeleteMessage")}
            </p>
          )}

          <DialogFooter className="flex gap-2 pt-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => { setAdminConfirmAction(null); setAdminReason(""); }}
              disabled={adminActioning !== null}
            >
              {t("buttons.cancel")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="flex-1"
              onClick={() => {
                if (adminConfirmAction === "reject") {
                  void handleAdminListingAction("reject", adminReason);
                } else if (adminConfirmAction === "delete") {
                  void handleAdminListingAction("delete");
                }
              }}
              disabled={adminActioning !== null || (adminConfirmAction === "reject" && !adminReason.trim())}
              data-testid="button-admin-confirm-action"
            >
              {adminActioning
                ? "..."
                : adminConfirmAction === "delete"
                  ? t("listing.adminConfirmDelete")
                  : t("listing.adminConfirmReject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              {t("listing.confirmDelete", { defaultValue: "Delete listing?" })}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            {t("listing.confirmDeleteMsg", { defaultValue: "This action cannot be undone. Your listing will be permanently removed." })}
          </p>
          <DialogFooter className="flex gap-2 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setDeleteConfirmOpen(false)} disabled={deleteListing.isPending}>
              {t("buttons.cancel", { defaultValue: "Cancel" })}
            </Button>
            <Button variant="destructive" className="flex-1" onClick={handleDelete} disabled={deleteListing.isPending} data-testid="button-delete-confirm">
              {deleteListing.isPending ? "..." : t("buttons.delete", { defaultValue: "Delete" })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removeVideoConfirmOpen} onOpenChange={setRemoveVideoConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Film className="h-5 w-5" />
              {t("listing.confirmRemoveVideo", { defaultValue: "Remove video?" })}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            {t("listing.confirmRemoveVideoMsg", { defaultValue: "The promo video will be permanently removed from this listing." })}
          </p>
          <DialogFooter className="flex gap-2 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setRemoveVideoConfirmOpen(false)} disabled={removeVideoLoading}>
              {t("buttons.cancel", { defaultValue: "Cancel" })}
            </Button>
            <Button variant="destructive" className="flex-1" onClick={handleRemoveVideo} disabled={removeVideoLoading} data-testid="button-remove-video-confirm">
              {removeVideoLoading ? "..." : t("listing.removeVideo", { defaultValue: "Remove Video" })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={offerOpen} onOpenChange={v => { setOfferOpen(v); if (!v) { setOfferSent(false); setOfferAmount(""); setOfferMsg(""); } }}>
        <DialogContent>
          {offerSent ? (
            <>
              <DialogHeader><DialogTitle>{t("offer.offerSent")}</DialogTitle></DialogHeader>
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <CheckCircle2 className="h-14 w-14 text-green-500" />
                <p className="text-lg font-bold text-foreground">{t("offer.offerSent")}</p>
                <p className="text-sm text-muted-foreground">{t("offer.sellerWillRespond")}</p>
              </div>
              <DialogFooter className="flex gap-2">
                <Button variant="outline" onClick={() => { setOfferOpen(false); setOfferSent(false); setOfferAmount(""); setOfferMsg(""); }}>
                  {t("buttons.close")}
                </Button>
                <Link href="/offers">
                  <Button onClick={() => setOfferOpen(false)}>
                    {t("offer.viewOffers")}
                  </Button>
                </Link>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader><DialogTitle>{t("offer.makeOffer")}</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm text-muted-foreground">{t("offer.listedPrice")}: <strong>{formatPrice(listing.price, country, (listing as any).currency)}</strong></p>
                    <p className="text-xs text-muted-foreground">{t("offer.minimumOffer")}</p>
                  </div>
                  <Input
                    type="number"
                    min="1"
                    step="any"
                    placeholder={t("offer.yourOffer")}
                    value={offerAmount}
                    onChange={e => setOfferAmount(e.target.value)}
                    data-testid="input-offer-amount"
                  />
                </div>
                <Textarea
                  placeholder={t("offer.messageOptional")}
                  value={offerMsg}
                  onChange={e => setOfferMsg(e.target.value)}
                  rows={3}
                  data-testid="input-offer-message"
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOfferOpen(false)}>{t("buttons.cancel")}</Button>
                <Button onClick={handleOffer} disabled={createOffer.isPending} data-testid="button-send-offer">
                  {createOffer.isPending ? t("buttons.sending") : t("buttons.sendOffer")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Smart Tip Prompt — shown 5 min after purchase if still waiting for driver */}
      {showTipPrompt && purchasedDeliveryId && !tipPromptSent && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowTipPrompt(false)} />
          <div className="relative w-full max-w-sm bg-card rounded-3xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-300">
            <div className="h-1.5 bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500 animate-pulse" />
            <div className="p-5 space-y-4">
              <div className="text-center">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-100 dark:from-emerald-900/40 dark:to-teal-900/30 flex items-center justify-center mx-auto mb-3">
                  <span className="text-3xl">⚡</span>
                </div>
                <h3 className="text-lg font-black">Chofè yo poko aksepte</h3>
                <p className="text-sm text-muted-foreground mt-1">Ajoute yon tip pou ankouraje plis chofè pran livrezon an pi vit.</p>
              </div>
              <div className="flex gap-2">
                {[1, 2, 3, 5].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={async () => {
                      try {
                        await fetch(`/api/delivery/${purchasedDeliveryId}/tip`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                          body: JSON.stringify({ tipUsd: amt }),
                        });
                        setTipPromptSent(true);
                        setShowTipPrompt(false);
                        toast({ title: `💰 +$${amt} tip ajoute!`, description: "Chofè yo wè tip ou a epi ap reponn pi vit." });
                      } catch {
                        toast({ title: t("checkout.networkError"), variant: "destructive" });
                      }
                    }}
                    className="flex-1 py-3 rounded-2xl border-2 border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 font-black text-sm transition-all active:scale-95"
                  >
                    +${amt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowTipPrompt(false)}
                className="w-full text-xs text-muted-foreground hover:text-foreground py-1"
              >
                Pa ajoute tip pou kounya
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Buy Now Dialog — dark glass checkout redesign */}
      <Dialog open={!contactOnly && buyNowOpen} onOpenChange={v => { setBuyNowOpen(v); if (!v) { setPayDone(false); setPayStep("promo"); clearPromo(); setPurchaseResult(null); setTipUsd(0); setDeliverySpeedTier("rapid"); setSelectedPayMethod(null); setAddressEditMode(false); setStripeEmbed(null); setStripeCaps(null); } }}>
        <DialogContent
          overlayClassName="bg-black/35 overflow-hidden"
          overlayContent={<CheckoutProductBackdrop items={checkoutBackdropItems} />}
          className={cn(
          "fm-checkout-dark max-w-md w-[calc(100%-1.25rem)] max-h-[90vh] overflow-y-auto p-4 rounded-[1.35rem] gap-3 text-[#F4F7FF] z-[51]",
          "[&>button]:text-[#8B9BB8] [&>button]:hover:text-white [&>button]:hover:bg-white/10",
        )}>
          {payDone ? (
            <PaymentSuccessPanel
              amount={checkoutGrandTotal.toFixed(2)}
              methodLabel={lastPaidMethod}
              transactionId={lastTransactionId || (purchaseResult?.transactionId ? `FM-${purchaseResult.transactionId}` : `FM-${String(Date.now()).slice(-7)}`)}
              discountAmount={purchaseResult?.discountAmount}
              bonusEarned={purchaseResult?.bonusEarned}
              promoCode={purchaseResult?.promoCodeApplied}
              onViewOrder={() => { setBuyNowOpen(false); setPayDone(false); setPayStep("promo"); clearPromo(); setPurchaseResult(null); setLocation(purchaseResult?.transactionId ? `/orders/${purchaseResult.transactionId}` : "/orders"); }}
              onContinue={() => { setBuyNowOpen(false); setPayDone(false); setPayStep("promo"); clearPromo(); setPurchaseResult(null); }}
            />
          ) : payStep === "stripe_embed" && stripeEmbed ? (
            <div className="space-y-3">
              <StripeEmbeddedCheckout
                clientSecret={stripeEmbed.clientSecret}
                publishableKey={stripeEmbed.publishableKey}
                capabilities={stripeEmbed.capabilities}
                onClose={() => {
                  setStripeEmbed(null);
                  setPayStep("review");
                }}
              />
            </div>
          ) : payStep === "processing" || walletPayLoading || stripeLoading || payLoading ? (
            <ProcessingPaymentPanel verifyingDone={payLoading || walletPayLoading || stripeLoading} confirmingActive={payLoading || walletPayLoading} />
          ) : (
            <>
              {(["promo","address","delivery","select","review"] as const).includes(payStep as any) && (
                <CheckoutStepper
                  current={payStep === "review" ? "select" : payStep}
                  steps={[
                    { key: "promo", num: 1, label: t("listing.checkoutStepPromo") },
                    { key: "address", num: 2, label: t("listing.checkoutStepAddress") },
                    { key: "delivery", num: 3, label: t("listing.checkoutStepDelivery") },
                    { key: "select", num: 4, label: t("listing.checkoutStepPayment") },
                  ]}
                />
              )}

              {/* ══ STEP 1: PROMO ══ */}
              {payStep === "promo" && (
                <div className="space-y-3">
                  <PromoHero />
                  <GlassCard className="p-3 space-y-2">
                    <p className="text-sm font-bold text-white">{t("listing.promoQuestion")}</p>
                    {promoValidation ? (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2.5">
                        <Ticket className="h-4 w-4 text-emerald-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-emerald-300">{promoValidation.code} — {t("listing.promoSaved", { amount: promoValidation.discountAmount.toFixed(2) })}</p>
                        </div>
                        <button type="button" onClick={clearPromo} className="text-xs text-[#8B9BB8] hover:text-white shrink-0 p-1">✕</button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex gap-2">
                          <div className="relative flex-1 min-w-0">
                            <Ticket className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8B9BB8] pointer-events-none" />
                            <Input
                              placeholder="e.g. FLEXA10"
                              value={promoCode}
                              onChange={e => { setPromoCode(e.target.value.toUpperCase()); setPromoError(null); }}
                              onKeyDown={e => e.key === "Enter" && validatePromoCode()}
                              className="pl-8 text-sm font-mono h-10 rounded-xl bg-white/5 border-white/15 text-white placeholder:text-[#6B7C99]"
                              data-testid="input-promo-code"
                            />
                          </div>
                          <Button
                            size="sm"
                            onClick={validatePromoCode}
                            disabled={!promoCode.trim() || promoValidating}
                            className="shrink-0 h-10 px-4 rounded-xl bg-[#2F6BFF] hover:bg-[#4C8DFF] text-white font-bold"
                            data-testid="button-apply-promo"
                          >
                            {promoValidating ? <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : t("listing.promoApply")}
                          </Button>
                        </div>
                        {promoError && <p className="text-xs text-red-400">{promoError}</p>}
                      </div>
                    )}
                  </GlassCard>

                  {!promoValidation && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8B9BB8]">{t("listing.promoAvailableTitle")}</p>
                      {[
                        { code: "FLEXA10", badge: t("listing.promoFlexa10Badge"), desc: t("listing.promoFlexa10Desc"), color: "gold" as const, popular: true },
                        { code: "LIVRES",  badge: t("listing.promoLivresBadge"),  desc: t("listing.promoLivresDesc"),  color: "green" as const, popular: false },
                        { code: "NEWUSER", badge: t("listing.promoNewuserBadge"), desc: t("listing.promoNewuserDesc"), color: "purple" as const, popular: false },
                      ].map(p => (
                        <GlassCard
                          key={p.code}
                          onClick={() => { setPromoCode(p.code); setPromoError(null); }}
                          className={cn("px-3 py-3 relative overflow-hidden", p.popular && "border-[#F5B942]/35")}
                        >
                          {p.popular && (
                            <span className="absolute top-2 right-2 text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-[#F5B942]/20 text-[#F5B942]">Popular</span>
                          )}
                          <div className="flex items-center gap-3">
                            <div className={cn(
                              "px-2 py-1 rounded-lg text-[10px] font-black shrink-0 whitespace-nowrap border",
                              p.color === "gold" && "bg-amber-500/15 text-amber-300 border-amber-400/25",
                              p.color === "green" && "bg-emerald-500/15 text-emerald-300 border-emerald-400/25",
                              p.color === "purple" && "bg-violet-500/15 text-violet-300 border-violet-400/25",
                            )}>{p.badge}</div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-white">{p.code}</p>
                              <p className="text-[11px] text-[#8B9BB8] truncate">{p.desc}</p>
                            </div>
                            <ChevronRight className="h-4 w-4 text-[#8B9BB8] shrink-0" />
                          </div>
                        </GlassCard>
                      ))}
                      <p className="text-[10px] text-[#8B9BB8] px-0.5">{t("listing.promoOnceWarning")}</p>
                    </div>
                  )}

                  <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2.5 flex items-center gap-2">
                    <Truck className="h-4 w-4 text-amber-300 shrink-0" />
                    <p className="text-[11px] text-amber-200/90 flex-1 leading-snug">{t("tr.shippingFeePre")} <strong className="text-amber-100">{t("tr.shippingFeeBold")}</strong> {t("tr.shippingFeePost")}</p>
                  </div>

                  <div className="pt-1 space-y-2">
                    <div className="flex items-end justify-between px-0.5">
                      <div>
                        <p className="text-[10px] text-[#8B9BB8]">{t("listing.productPriceLabel")}</p>
                        <p className="text-xl font-black text-white tabular-nums">
                          ${(effectiveListingPriceUsd - (promoValidation?.discountAmount ?? 0)).toFixed(2)}
                          {promoValidation && <span className="text-sm font-normal text-emerald-400 ml-1.5">(-${promoValidation.discountAmount.toFixed(2)})</span>}
                        </p>
                      </div>
                    </div>
                    <CheckoutPrimaryButton onClick={() => { setPayStep("address"); if (!addressIsComplete) setAddressEditMode(true); }} testId="button-promo-continue">
                      {t("listing.continueBtn")}
                    </CheckoutPrimaryButton>
                    <button type="button" onClick={() => setBuyNowOpen(false)} className="w-full text-center text-xs text-[#8B9BB8] hover:text-white py-1">{t("buttons.cancel")}</button>
                  </div>
                </div>
              )}

              {/* ══ STEP 2: ADDRESS ══ */}
              {payStep === "address" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setPayStep("promo")} className="p-1.5 rounded-xl hover:bg-white/10 shrink-0 transition-colors"><ChevronLeft className="h-5 w-5" /></button>
                    <DialogTitle className="text-base font-bold text-white">{t("listing.checkoutStepAddress")}</DialogTitle>
                  </div>

                  <button type="button" aria-pressed={isPickup} data-testid="pickup-before-address"
                    className="w-full rounded-xl border border-white/20 p-3 text-left text-white"
                    onClick={() => setDeliverySpeedTier(isPickup ? "regular" : "pickup")}>
                    {isPickup ? "✓ " : ""}{t("listing.deliveryPickup")} · {listingCity}
                  </button>
                  {token && !isPickup ? (
                    <div className="space-y-3">
                      <SavedAddressPicker
                        token={token}
                        listingCountry={(listing as any)?.country}
                        accountCountry={user?.country}
                        listingOffersInternationalShipping={listingOffersInternationalShipping}
                        selectedId={selectedAddressId}
                        onSelect={applySavedAddress}
                        onNeedForm={() => {
                          setShowAddressForm(true);
                          setAddressEditMode(true);
                          if (!shipCountry) setShipCountry((user?.country || "") as string);
                        }}
                        onCancelForm={() => { setShowAddressForm(false); setAddressEditMode(false); }}
                        showForm={showAddressForm || (!selectedAddressId && !addressIsComplete)}
                        draft={{
                          fullName: shipName,
                          phone: shipPhone,
                          email: shipEmail,
                          street: shipStreet,
                          apartment: shipApartment,
                          city: shipCity,
                          region: shipRegion,
                          postalCode: shipZip,
                          country: shipCountry || user?.country || "",
                          label: "Home",
                        }}
                        onDraftChange={(patch) => {
                          if (patch.fullName !== undefined) setShipName(patch.fullName);
                          if (patch.phone !== undefined) setShipPhone(patch.phone);
                          if (patch.email !== undefined) setShipEmail(patch.email);
                          if (patch.street !== undefined) setShipStreet(patch.street);
                          if (patch.apartment !== undefined) setShipApartment(patch.apartment);
                          if (patch.city !== undefined) setShipCity(patch.city);
                          if (patch.region !== undefined) setShipRegion(patch.region);
                          if (patch.postalCode !== undefined) setShipZip(patch.postalCode);
                          if (patch.country !== undefined) setShipCountry(patch.country);
                        }}
                        onSaved={(addr) => {
                          applySavedAddress(addr);
                          const eligibility = evaluateDeliveryEligibility({
                            listingCountry: (listing as any)?.country,
                            destinationCountry: addr.country,
                            listingOffersInternationalShipping,
                          });
                          if (!eligibility.ok) {
                            toast({
                              title: t("checkout.shippingUnavailableTitle", { defaultValue: "Shipping unavailable" }),
                              description: eligibility.message,
                              variant: "destructive",
                            });
                            return;
                          }
                          rememberCheckoutAddress();
                          setPayStep("delivery");
                        }}
                        requirePostal={!isLocalDelivery}
                      />
                      {!showAddressForm && selectedAddressId && addressIsComplete && (
                        <CheckoutPrimaryButton
                          testId="button-shipping-continue"
                          onClick={continueFromAddressStep}
                        >
                          {t("listing.continueBtn")}
                        </CheckoutPrimaryButton>
                      )}
                      <button type="button" onClick={() => setBuyNowOpen(false)} className="w-full text-center text-sm text-[#8B9BB8] hover:text-white py-1">{t("buttons.cancel")}</button>
                    </div>
                  ) : !isPickup && addressIsComplete && !addressEditMode ? (
                    <div className="space-y-2.5">
                      <GlassCard selected className="p-3.5">
                        <div className="flex items-start gap-3">
                          <RadioDot selected />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-bold text-white">Home</p>
                              <button type="button" onClick={() => setAddressEditMode(true)} className="text-xs font-semibold text-[#4C8DFF] hover:underline">{t("buttons.edit", { defaultValue: "Edit" })}</button>
                            </div>
                            <p className="text-sm text-white/90 mt-0.5">{shipName}</p>
                            <p className="text-xs text-[#8B9BB8] mt-0.5">{shipStreet}, {shipCity}, {shipRegion}</p>
                            <p className="text-xs text-[#8B9BB8]">{shipPhone}</p>
                          </div>
                        </div>
                      </GlassCard>
                      <CheckoutPrimaryButton onClick={() => setPayStep("delivery")} testId="button-shipping-continue">
                        {t("listing.continueBtn")}
                      </CheckoutPrimaryButton>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <GlassCard className="overflow-hidden divide-y divide-white/10 !p-0">
                        <div className="px-4 py-3">
                          <label className="text-[11px] font-semibold text-[#8B9BB8] uppercase tracking-wide block mb-1">{t("listing.fullName")} <span className="text-red-400">*</span></label>
                          <input type="text" value={shipName} onChange={e => setShipName(e.target.value)} placeholder="ex: Jean Pierre" data-testid="input-ship-name" className="w-full text-sm bg-transparent border-0 outline-none placeholder:text-[#6B7C99] text-white" />
                        </div>
                        <div className="px-4 py-3">
                          <label className="text-[11px] font-semibold text-[#8B9BB8] uppercase tracking-wide block mb-1">{t("listing.phoneLabel")} <span className="text-red-400">*</span></label>
                          <input type="tel" value={shipPhone} onChange={e => setShipPhone(e.target.value)} placeholder="ex: +509 1234-5678" data-testid="input-ship-phone" className="w-full text-sm bg-transparent border-0 outline-none placeholder:text-[#6B7C99] text-white" />
                        </div>
                        {!isPickup && (<div className="px-4 py-3">
                          <label className="text-[11px] font-semibold text-[#8B9BB8] uppercase tracking-wide block mb-1">{t("listing.streetAddress")} <span className="text-red-400">*</span></label>
                          <input type="text" value={shipStreet} onChange={e => setShipStreet(e.target.value)} placeholder="ex: 12 Rue des Miracles" data-testid="input-ship-street" className="w-full text-sm bg-transparent border-0 outline-none placeholder:text-[#6B7C99] text-white" />
                        </div>)}
                        <div className="grid grid-cols-2 divide-x divide-white/10">
                          <div className="px-4 py-3">
                            <label className="text-[11px] font-semibold text-[#8B9BB8] uppercase tracking-wide block mb-1">{t("listing.cityLabel")} <span className="text-red-400">*</span></label>
                            <input type="text" value={shipCity} onChange={e => setShipCity(e.target.value)} data-testid="input-ship-city" className="w-full text-sm bg-transparent border-0 outline-none placeholder:text-[#6B7C99] text-white" />
                          </div>
                          {!isPickup && (<div className="px-4 py-3">
                            <label className="text-[11px] font-semibold text-[#8B9BB8] uppercase tracking-wide block mb-1">{t("listing.regionLabel")} <span className="text-red-400">*</span></label>
                            <input type="text" value={shipRegion} onChange={e => setShipRegion(e.target.value)} data-testid="input-ship-region" className="w-full text-sm bg-transparent border-0 outline-none placeholder:text-[#6B7C99] text-white" />
                          </div>)}
                        </div>
                      </GlassCard>
                      <CheckoutPrimaryButton
                        testId="button-shipping-continue"
                        onClick={() => {
                          if (shipName.trim().length < 2) { toast({ title: t("checkout.enterFullName") }); return; }
                          if (shipPhone.replace(/\D/g, "").length < 6) { toast({ title: t("checkout.enterPhone") }); return; }
                          if (!isPickup && shipStreet.trim().length < 3) { toast({ title: t("checkout.enterStreet") }); return; }
                          if (shipCity.trim().length < 2) { toast({ title: t("checkout.enterCity"), description: t("checkout.deliveryRequired") }); return; }
                          if (!isPickup && shipRegion.trim().length < 2) { toast({ title: t("checkout.enterRegion") }); return; }
                          setAddressEditMode(false);
                          setPayStep("delivery");
                        }}
                      >
                        {t("listing.continueBtn")}
                      </CheckoutPrimaryButton>
                    </div>
                  )}
                </div>
              )}

              {/* ══ STEP 3: DELIVERY ══ */}
              {payStep === "delivery" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setPayStep("address")} className="p-1.5 rounded-xl hover:bg-white/10 shrink-0"><ChevronLeft className="h-5 w-5" /></button>
                    <DialogTitle className="text-base font-bold text-white">{t("listing.deliveryHeader")}</DialogTitle>
                  </div>

                  {isLocalDelivery ? (
                    <div className="space-y-2">
                      {([
                        { key: "regular" as const, labelKey: "listing.deliveryStandard", subKey: "listing.deliveryStandardSub", emoji: "🚛", fixedFee: 10 },
                        { key: "rapid"   as const, labelKey: "listing.deliveryRapid",    subKey: "listing.deliveryRapidSub",    emoji: "⚡", fixedFee: 15, popular: true },
                        { key: "express" as const, labelKey: "listing.deliveryExpress",  subKey: "listing.deliveryExpressSub",  emoji: "🚀", fixedFee: 25 },
                        { key: "pickup"  as const, labelKey: "listing.deliveryPickup",   subKey: "listing.deliveryPickupSub",   emoji: "🏪", fixedFee: 0,  free: true },
                        { key: "custom"  as const, labelKey: "listing.deliveryCustom",   subKey: "listing.deliveryCustomSub",   emoji: "✏️", fixedFee: 0 },
                      ]).map((opt) => {
                        const finalFee = (opt.key === "pickup" || opt.key === "custom") ? 0 : opt.fixedFee;
                        const selected = deliverySpeedTier === opt.key;
                        return (
                          <GlassCard key={opt.key} selected={selected} onClick={() => setDeliverySpeedTier(opt.key)} className="px-3.5 py-3">
                            <div className="flex items-center gap-3">
                              <RadioDot selected={selected} />
                              <span className="text-base shrink-0">{opt.emoji}</span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className={cn("text-sm font-semibold", selected ? "text-white" : "text-white/90")}>
                                    {opt.key === "custom" ? t("listing.deliveryCustomLabel") : t(opt.labelKey)}
                                  </span>
                                  {(opt as any).popular && <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md bg-[#2F6BFF] text-white">Popular</span>}
                                </div>
                                <p className="text-xs text-[#8B9BB8]">{opt.key === "custom" ? t("listing.deliveryCustomHint") : t(opt.subKey)}</p>
                              </div>
                              <div className="text-right shrink-0">
                                {(opt as any).free ? (
                                  <span className="text-sm font-bold text-emerald-400">{t("listing.deliveryFree")}</span>
                                ) : opt.key === "custom" ? (
                                  <span className="text-xs text-[#8B9BB8]">✏️</span>
                                ) : (
                                  <span className={cn("text-sm font-bold", selected ? "text-[#4C8DFF]" : "text-white")}>${finalFee.toFixed(2)}</span>
                                )}
                              </div>
                            </div>
                          </GlassCard>
                        );
                      })}
                    </div>
                  ) : (
                    <GlassCard className="p-3 space-y-2">
                      <button type="button" onClick={() => setDeliverySpeedTier(deliverySpeedTier === "pickup" ? "regular" : "pickup")} className="w-full rounded-xl border border-white/15 px-3 py-2 text-left text-sm text-white">
                        {deliverySpeedTier === "pickup" ? "✓ Pickup — ou wè vil machann nan sèlman" : "Mwen vle pickup. M ap wè vil la, epi adrès la nan chat."}
                      </button>
                      {deliverySpeedTier !== "pickup" && isDominicanSellerDelivery ? (
                        <div className="space-y-3 my-3">
                          <label className="flex gap-2"><input type="checkbox" checked={doorstep} onChange={e=>setDoorstep(e.target.checked)} />Mwen otorize machann nan kite pakè a devan pòt mwen.</label>
                          <input className="w-full rounded-lg border p-3 text-black" aria-label="Apatman" placeholder="Nimewo apatman oswa pòt" maxLength={40} value={unit} onChange={e=>setUnit(e.target.value)}/>
                          <input className="w-full rounded-lg border p-3 text-black" aria-label="Enstriksyon" placeholder="Etaj, aksè oswa enstriksyon" maxLength={320} value={instructions} onChange={e=>setInstructions(e.target.value)}/>
                          {!doorstep && <p>Resevwa pakè a an men avèk kòd ou.</p>}
                        </div>
                      ) : null}
                      {deliverySpeedTier !== "pickup" ? (
                        <>
                          <p className="text-xs font-semibold text-[#8B9BB8] uppercase tracking-wide">{t(isDominicanSellerDelivery ? "sell.deliverySelf" : "listing.shippingCarrier")}</p>
                          <div className="flex flex-wrap gap-2">
                            {(isDominicanSellerDelivery ? ["self_delivery"] : isDominicanDelivery ? dominicanCarriers : (listing as any)?.shippingCarriers?.length ? (listing as any).shippingCarriers : ["UPS", "FedEx", "DHL", "USPS", "Other"]).map((c: string) => (
                              <button key={c} type="button" onClick={() => setSelectedCarrier(c)}
                                className={cn("px-3 py-1.5 rounded-xl border-2 text-sm font-medium transition-all",
                                  selectedCarrier === c ? "border-[#2F6BFF] bg-[#2F6BFF]/15 text-[#4C8DFF]" : "border-white/15 hover:border-white/30 text-white/80"
                                )} data-testid={`button-carrier-${c.toLowerCase()}`}>{c === "self_delivery" ? t("sell.deliverySelf") : c}</button>
                            ))}
                          </div>
                        </>
                      ) : null}
                    </GlassCard>
                  )}

                  {isLocalDelivery && deliverySpeedTier === "custom" && (
                    <GlassCard className="p-3 space-y-2 border-[#2F6BFF]/40">
                      <p className="text-xs font-bold text-[#4C8DFF]">✏️ {t("listing.customDeliveryTitle")}</p>
                      <p className="text-[11px] text-[#8B9BB8]">{t("listing.customDeliveryDesc")}</p>
                      <div className="flex gap-2">
                        {[10, 15, 25].map(amt => (
                          <button key={amt} type="button" onClick={() => { setCustomDeliveryInput(String(amt)); setDeliveryFeeUsd(amt); }}
                            className={cn("flex-1 h-9 rounded-xl border-2 text-sm font-bold transition-all",
                              deliveryFeeUsd === amt ? "border-[#2F6BFF] bg-[#2F6BFF] text-white" : "border-[#2F6BFF]/30 text-[#4C8DFF] hover:bg-[#2F6BFF]/10")}>${amt}</button>
                        ))}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[#8B9BB8]">$</span>
                        <input type="number" inputMode="decimal" min="0" step="1" value={customDeliveryInput}
                          onChange={e => { setCustomDeliveryInput(e.target.value); const v = parseFloat(e.target.value); setDeliveryFeeUsd(!isNaN(v) && v >= 0 ? parseFloat(v.toFixed(2)) : 0); }}
                          className="w-full h-10 pl-7 pr-3 rounded-xl border-2 border-[#2F6BFF]/30 focus:border-[#2F6BFF] bg-white/5 text-sm font-mono focus:outline-none text-white"
                          placeholder={t("listing.customDeliveryPlaceholder")} />
                      </div>
                    </GlassCard>
                  )}

                  {deliveryFeeIsEstimate && effectiveDeliveryFee > 0 && (
                    <p className="text-[11px] text-amber-300 px-1">{t("listing.deliveryEstimate")}</p>
                  )}

                  {isLocalDelivery && deliverySpeedTier !== "pickup" && deliverySpeedTier !== "custom" && baseFeeUsd > 0 && (
                    <GlassCard className="p-3 space-y-2 border-rose-400/25 bg-rose-500/5">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold flex items-center gap-1">💝 Ankouraje chofè a ak yon tip <span className="text-[10px] font-normal text-[#8B9BB8]">(opsyonèl)</span></p>
                          <p className="text-[10px] text-[#8B9BB8]">100% ale jwenn chofè ou dirèkteman</p>
                        </div>
                        {tipUsd > 0 && <span className="text-sm font-black text-rose-300">+${tipUsd.toFixed(2)}</span>}
                      </div>
                      <div className="flex gap-1.5">
                        {[1, 2, 5, 10].map(amt => (
                          <button key={amt} type="button" onClick={() => { setTipUsd(amt); setShowCustomTip(false); setCustomTipInput(""); }}
                            className={cn("flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all",
                              tipUsd === amt && !showCustomTip ? "border-rose-400 bg-rose-400/15 text-rose-200" : "border-white/15 bg-white/5 hover:border-rose-300/50")}>${amt}</button>
                        ))}
                        <button type="button" onClick={() => { setShowCustomTip(true); setTipUsd(0); }}
                          className={cn("flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all",
                            showCustomTip ? "border-rose-400 bg-rose-400/15 text-rose-200" : "border-white/15 bg-white/5")}>{t("listing.tipOther")}</button>
                      </div>
                      {showCustomTip && (
                        <div className="flex gap-2 items-center">
                          <div className="relative flex-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[#8B9BB8]">$</span>
                            <input type="number" inputMode="decimal" min="0.5" max="50" step="0.5" placeholder="0.00" value={customTipInput} onChange={e => setCustomTipInput(e.target.value)}
                              className="w-full border-2 border-rose-400/40 focus:border-rose-400 rounded-xl pl-7 pr-3 py-2 text-sm font-bold bg-white/5 focus:outline-none text-white" autoFocus />
                          </div>
                          <button type="button" onClick={() => { const v = parseFloat(customTipInput); if (!isNaN(v) && v >= 0.5 && v <= 50) setTipUsd(parseFloat(v.toFixed(2))); }}
                            className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-500 text-white">OK</button>
                        </div>
                      )}
                    </GlassCard>
                  )}

                  <GlassCard className="p-3.5 space-y-2">
                    <p className="text-[11px] font-black uppercase tracking-wide text-[#8B9BB8]">{t("listing.priceSummary")}</p>
                    <div className="space-y-1.5 text-sm">
                      <div className="flex items-center justify-between"><span className="text-[#8B9BB8]">🛍 {t("listing.productPrice")}</span><span className="font-semibold text-white">${effectiveListingPriceUsd.toFixed(2)}</span></div>
                      {(promoValidation?.discountAmount ?? 0) > 0 && (
                        <div className="flex items-center justify-between"><span className="text-[#8B9BB8]">🎟 {t("listing.deliveryDiscountLabel")} ({promoValidation!.code})</span><span className="font-semibold text-emerald-400">−${promoValidation!.discountAmount.toFixed(2)}</span></div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-[#8B9BB8]">🚚 {t("listing.checkoutDelivery")}</span>
                        {deliverySpeedTier === "pickup" ? <span className="font-semibold text-emerald-400">{t("listing.deliveryFree")}</span>
                          : deliveryFeeLoading ? <span className="text-[#8B9BB8] text-xs italic">{t("listing.calculating")}</span>
                          : effectiveDeliveryFee > 0 ? <span className="font-semibold text-[#4C8DFF]">+${effectiveDeliveryFee.toFixed(2)}</span>
                          : <span className="text-amber-300 text-xs">⚠️ {t("listing.checkoutCityUnknown")}</span>}
                      </div>
                      {effectiveTip > 0 && <div className="flex items-center justify-between"><span className="text-[#8B9BB8]">{t("listing.tipLabel")}</span><span className="font-semibold text-rose-300">+${effectiveTip.toFixed(2)}</span></div>}
                      {((quote as any)?.referralFee ?? 0) > 0 && <div className="flex items-center justify-between"><span className="text-[#8B9BB8]">🔗 {t("listing.referralFeeLabel", "Frè referans")}</span><span className="font-semibold text-orange-300">+${((quote as any).referralFee as number).toFixed(2)}</span></div>}
                    </div>
                    <div className="border-t border-white/10 pt-2 flex items-center justify-between">
                      <span className="font-black text-sm text-white">💰 {t("listing.checkoutCurrentTotal")}</span>
                      <span className="text-xl font-black text-[#4C8DFF]">${checkoutGrandTotal.toFixed(2)}</span>
                    </div>
                  </GlassCard>

                  <CheckoutPrimaryButton
                    disabled={deliveryFeeLoading || (isLocalDelivery && deliverySpeedTier !== "pickup" && deliverySpeedTier !== "custom" && deliveryFeeUsd === 0) || (isLocalDelivery && deliverySpeedTier === "custom" && deliveryFeeUsd === 0) || (!isPickup && !isLocalDelivery && !selectedCarrier)}
                    onClick={() => setPayStep(addressIsComplete ? "select" : "address")}
                  >
                    {deliveryFeeLoading ? t("listing.calcDeliveryFee") : t("listing.continueBtn")}
                  </CheckoutPrimaryButton>
                  <button type="button" onClick={() => setBuyNowOpen(false)} className="w-full text-center text-sm text-[#8B9BB8] hover:text-white">{t("buttons.cancel")}</button>
                </div>
              )}

              {/* ══ STEP 4: PAYMENT METHOD ══ */}
              {payStep === "select" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setPayStep("delivery")} className="p-1.5 rounded-xl hover:bg-white/10" data-testid="button-back-shipping"><ChevronLeft className="h-4 w-4" /></button>
                    <DialogTitle className="text-base font-bold text-white">{t("payment.title")}</DialogTitle>
                  </div>
                  <p className="text-sm text-[#8B9BB8]">{listing.title}</p>

                  <div className="space-y-2.5">
                    {(stripeCaps?.card !== false) && (
                    <GlassCard selected={selectedPayMethod === "stripe"} onClick={() => setSelectedPayMethod("stripe")} className="p-4" testId="button-pay-card">
                      <div className="flex items-center gap-3">
                        <RadioDot selected={selectedPayMethod === "stripe"} />
                        <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center shrink-0">
                          <CreditCard className="h-5 w-5 text-[#4C8DFF]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-white">{t("payment.cardPayment")}</p>
                          <p className="text-xs text-[#8B9BB8]">
                            {t("payment.cardSubtitleWithWallets", {
                              defaultValue: "Apple Pay, Google Pay, Link, or card — only methods available on your device are shown",
                            })}
                          </p>
                        </div>
                      </div>
                    </GlassCard>
                    )}

                    {user && (
                      <GlassCard
                        selected={selectedPayMethod === "wallet"}
                        onClick={() => setSelectedPayMethod("wallet")}
                        className="p-4"
                        testId="button-pay-wallet"
                      >
                        <div className="flex items-center gap-3">
                          <RadioDot selected={selectedPayMethod === "wallet"} />
                          <div className="w-10 h-10 rounded-xl bg-violet-500/20 flex items-center justify-center shrink-0"><span className="text-lg">💳</span></div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-white">{t("listing.fmCard")}</p>
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
                                Balance: ${walletTotal.toFixed(2)}
                              </span>
                            </div>
                            <p className="text-xs text-[#8B9BB8]">
                              {walletData ? `${t("listing.checkoutBalance")}: $${walletReal.toFixed(2)}${walletPromo > 0 ? ` + $${walletPromo.toFixed(2)} ${t("listing.checkoutPromo")}` : ""}` : t("listing.loadingBalance")}
                            </p>
                            {walletTotal < checkoutGrandTotal - 0.001 && walletData && (
                              <p className="text-xs text-red-400 mt-0.5">{t("listing.insufficientBalance", { amount: checkoutGrandTotal.toFixed(2) })}</p>
                            )}
                          </div>
                        </div>
                      </GlassCard>
                    )}

                    {(() => {
                      const totalAmt = quote?.buyerTotal ?? effectiveListingPriceUsd;
                      const inst4 = (totalAmt / 4).toFixed(2);
                      const anyBnplEnabled = bnplSettings && (bnplSettings.klarnaEnabled || bnplSettings.affirmEnabled || bnplSettings.afterpayEnabled);
                      if (!anyBnplEnabled) return null;
                      return (
                        <div className="space-y-2 pt-1">
                          <div className="flex items-center gap-2"><div className="flex-1 h-px bg-white/10" /><span className="text-[10px] font-black text-[#8B9BB8] uppercase tracking-widest px-1">{t("listing.checkoutInstallments")}</span><div className="flex-1 h-px bg-white/10" /></div>
                          {bnplSettings?.klarnaEnabled && (
                            <GlassCard selected={selectedPayMethod === "klarna"} onClick={() => setSelectedPayMethod("klarna")} className="p-3.5" testId="button-pay-klarna">
                              <div className="flex items-center gap-3">
                                <RadioDot selected={selectedPayMethod === "klarna"} />
                                <div className="w-9 h-9 rounded-lg bg-pink-500/20 flex items-center justify-center font-black text-pink-300">K</div>
                                <div className="flex-1"><p className="font-semibold text-pink-200">Klarna</p><p className="text-xs text-[#8B9BB8]">{t("tr.payInFourPlan", { amount: `$${inst4}` })}</p></div>
                              </div>
                            </GlassCard>
                          )}
                          {bnplSettings?.afterpayEnabled && (
                            <GlassCard selected={selectedPayMethod === "afterpay_clearpay"} onClick={() => setSelectedPayMethod("afterpay_clearpay")} className="p-3.5" testId="button-pay-afterpay">
                              <div className="flex items-center gap-3">
                                <RadioDot selected={selectedPayMethod === "afterpay_clearpay"} />
                                <div className="w-9 h-9 rounded-lg bg-teal-500/20 flex items-center justify-center font-black text-teal-300">A</div>
                                <div className="flex-1"><p className="font-semibold text-teal-200">Afterpay</p><p className="text-xs text-[#8B9BB8]">{t("tr.payInFourPlan", { amount: `$${inst4}` })}</p></div>
                              </div>
                            </GlassCard>
                          )}
                          {bnplSettings?.affirmEnabled && (
                            <GlassCard selected={selectedPayMethod === "affirm"} onClick={() => setSelectedPayMethod("affirm")} className="p-3.5" testId="button-pay-affirm">
                              <div className="flex items-center gap-3">
                                <RadioDot selected={selectedPayMethod === "affirm"} />
                                <div className="w-9 h-9 rounded-lg bg-indigo-500/20 flex items-center justify-center font-black text-indigo-300 text-xs">Aff</div>
                                <div className="flex-1"><p className="font-semibold text-indigo-200">Affirm</p><p className="text-xs text-[#8B9BB8]">{t("listing.checkoutAffirmDescription", { total: totalAmt.toFixed(2) })}</p></div>
                              </div>
                            </GlassCard>
                          )}
                        </div>
                      );
                    })()}

                    <GlassCard
                      selected={selectedPayMethod === "usdt"}
                      onClick={() => usdtWalletAddress.trim() && setSelectedPayMethod("usdt")}
                      className={cn("p-4", !usdtWalletAddress.trim() && "opacity-45 pointer-events-none")}
                      testId="button-pay-usdt"
                    >
                      <div className="flex items-center gap-3">
                        <RadioDot selected={selectedPayMethod === "usdt"} />
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0"><span className="text-emerald-400 font-black text-sm">₮</span></div>
                        <div><p className="font-semibold text-white">{t("payment.usdtPayment")}</p><p className="text-xs text-[#8B9BB8]">{usdtWalletAddress.trim() ? t("payment.usdtSubtitle") : t("listing.checkoutUnavailableMethod")}</p></div>
                      </div>
                    </GlassCard>

                    {user && (
                      <GlassCard selected={selectedPayMethod === "friend"} onClick={() => setSelectedPayMethod("friend")} className="p-4" testId="button-pay-friend">
                        <div className="flex items-center gap-3">
                          <RadioDot selected={selectedPayMethod === "friend"} />
                          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0"><Users className="h-5 w-5 text-emerald-400" /></div>
                          <div><p className="font-semibold text-white">{t("friendPay.title")}</p><p className="text-xs text-[#8B9BB8]">{t("friendPay.subtitle")}</p></div>
                        </div>
                      </GlassCard>
                    )}
                  </div>

                  <div className="pt-1 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-sm text-[#8B9BB8]">Total to Pay</span>
                      <span className="text-lg font-black text-white tabular-nums">${checkoutGrandTotal.toFixed(2)}</span>
                    </div>
                    <CheckoutPrimaryButton
                      disabled={!selectedPayMethod || (selectedPayMethod === "wallet" && walletTotal < checkoutGrandTotal - 0.001)}
                      onClick={() => setPayStep("review")}
                      testId="button-continue-review"
                    >
                      Continue to Review
                    </CheckoutPrimaryButton>
                    <button type="button" onClick={() => setBuyNowOpen(false)} className="w-full text-center text-sm text-[#8B9BB8] hover:text-white mt-1">{t("buttons.cancel")}</button>
                  </div>
                </div>
              )}

              {/* ══ REVIEW & CONFIRM ══ */}
              {payStep === "review" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setPayStep("select")} className="p-1.5 rounded-xl hover:bg-white/10"><ChevronLeft className="h-5 w-5" /></button>
                    <DialogTitle className="text-base font-bold text-white">Review & Confirm</DialogTitle>
                  </div>

                  <GlassCard className="p-3 flex items-center gap-3">
                    {((listing as any).images?.[0]) ? (
                      <img src={(listing as any).images[0]} alt="" className="w-14 h-14 rounded-xl object-cover bg-white/5" />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-white/10 flex items-center justify-center"><ImageIcon className="h-5 w-5 text-[#8B9BB8]" /></div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-white text-sm truncate">{listing.title}</p>
                      <p className="text-xs text-[#8B9BB8] mt-0.5">Qty: 1</p>
                    </div>
                    <p className="font-bold text-white tabular-nums">${effectiveListingPriceUsd.toFixed(2)}</p>
                  </GlassCard>

                  {[
                    { label: "Address", value: isPickup ? `${shipName} · ${shipCity}` : `${shipName} · ${shipStreet}, ${shipCity}`, edit: () => setPayStep("address") },
                    { label: "Delivery", value: isPickup ? t("listing.deliveryPickup") : isLocalDelivery ? t(`listing.delivery${deliverySpeedTier === "rapid" ? "Rapid" : deliverySpeedTier === "express" ? "Express" : deliverySpeedTier === "custom" ? "Custom" : "Standard"}`) : (selectedCarrier ?? "—"), edit: () => setPayStep("delivery") },
                    { label: "Payment", value: selectedPayMethod === "wallet" ? t("listing.fmCard") : selectedPayMethod === "stripe" ? "Stripe" : selectedPayMethod === "usdt" ? "USDT" : selectedPayMethod === "friend" ? t("friendPay.title") : selectedPayMethod ?? "—", edit: () => setPayStep("select") },
                  ].map(row => (
                    <GlassCard key={row.label} className="px-3.5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wide text-[#8B9BB8]">{row.label}</p>
                        <p className="text-sm text-white truncate mt-0.5">{row.value}</p>
                      </div>
                      <button type="button" onClick={row.edit} className="text-xs font-bold text-[#4C8DFF] shrink-0">Edit</button>
                    </GlassCard>
                  ))}

                  <GlassCard className="p-3.5 space-y-2">
                    <div className="flex justify-between text-sm"><span className="text-[#8B9BB8]">Subtotal</span><span className="text-white">${(effectiveListingPriceUsd - (promoValidation?.discountAmount ?? 0)).toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-[#8B9BB8]">Delivery</span><span className="text-white">${effectiveDeliveryFee.toFixed(2)}</span></div>
                    {effectiveTip > 0 && <div className="flex justify-between text-sm"><span className="text-[#8B9BB8]">Tip</span><span className="text-white">${effectiveTip.toFixed(2)}</span></div>}
                    <div className="border-t border-white/10 pt-2 flex justify-between"><span className="font-bold text-white">Total to Pay</span><span className="text-xl font-black text-[#4C8DFF]">${checkoutGrandTotal.toFixed(2)}</span></div>
                  </GlassCard>

                  <CheckoutPrimaryButton lock onClick={confirmSelectedPayment} testId="button-pay-confirm" disabled={!selectedPayMethod}>
                    Pay ${checkoutGrandTotal.toFixed(2)}
                  </CheckoutPrimaryButton>
                </div>
              )}

              {/* ══ USDT ══ */}
              {payStep === "usdt" && (
                <>
                  <DialogHeader>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setPayStep("review")} className="p-1 rounded hover:bg-white/10"><ChevronLeft className="h-4 w-4" /></button>
                      <DialogTitle className="text-white">{t("payment.usdtPayment")}</DialogTitle>
                    </div>
                  </DialogHeader>
                  <div className="space-y-4 mt-1">
                    <div className="text-center">
                      <p className="text-3xl font-black text-[#4C8DFF]">{effectiveListingPriceUsd.toFixed(2)} USDT</p>
                      <p className="text-xs text-[#8B9BB8] mt-1">TRC-20 Network (TRON)</p>
                    </div>
                    {quote && <CommissionBreakdown quote={quote} audience="buyer" />}
                    {usdtWalletAddress.trim() ? (
                      <GlassCard className="p-4 space-y-2">
                        <p className="text-xs text-[#8B9BB8] font-medium uppercase tracking-wide">{t("payment.walletAddress")}</p>
                        <p className="font-mono text-xs break-all select-all bg-white/5 border border-white/10 rounded-lg px-3 py-2">{usdtWalletAddress}</p>
                        <button type="button" onClick={() => { navigator.clipboard.writeText(usdtWalletAddress); toast({ title: t("payment.walletCopied") }); }} className="text-xs text-[#4C8DFF] hover:underline" data-testid="button-copy-wallet">{t("payment.copyAddress")}</button>
                      </GlassCard>
                    ) : (
                      <div className="bg-red-500/10 border border-red-400/30 rounded-xl p-3 flex items-center gap-2">
                        <span className="text-red-400 text-lg">⚠</span>
                        <p className="text-sm text-red-300">USDT payments are currently unavailable. Please choose another payment method.</p>
                      </div>
                    )}
                    <div className="bg-amber-500/10 border border-amber-400/25 rounded-xl p-3">
                      <p className="text-xs text-amber-200">⚠️ {t("payment.usdtWarning", { amount: effectiveListingPriceUsd.toFixed(2) })}</p>
                    </div>
                    <Input placeholder="Paste your USDT transaction hash (TRC-20)" value={usdtTxHash} onChange={e => setUsdtTxHash(e.target.value)} data-testid="input-usdt-hash" className="bg-white/5 border-white/15 text-white" />
                    <CheckoutPrimaryButton onClick={handleConfirmUsdt} disabled={payLoading || !usdtWalletAddress.trim()} testId="button-confirm-usdt">
                      {payLoading ? "Verifying…" : t("payment.iSentPayment")}
                    </CheckoutPrimaryButton>
                  </div>
                </>
              )}

              {/* ══ MONCASH / NATCASH ══ */}
              {(payStep === "moncash" || payStep === "natcash") && (
                <>
                  <DialogHeader>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setPayStep("select")} className="p-1 rounded hover:bg-white/10" data-testid="button-back-mobile-money"><ChevronLeft className="h-4 w-4" /></button>
                      <DialogTitle className="text-white">{payStep === "moncash" ? t("payment.moncashPayment") : t("payment.natcashPayment")}</DialogTitle>
                    </div>
                  </DialogHeader>
                  <div className="space-y-4 mt-1">
                    <div className="text-center">
                      <p className="text-3xl font-black text-[#4C8DFF]">{formatPrice(effectiveListingPrice, country, (listing as any).currency)}</p>
                      <p className="text-xs text-[#8B9BB8] mt-1">{payStep === "moncash" ? t("payment.moncashSubtitle") : t("payment.natcashSubtitle")}</p>
                    </div>
                    {quote && <CommissionBreakdown quote={quote} audience="buyer" />}
                    <GlassCard className="p-4 space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-1">
                        <p className="text-xs text-[#8B9BB8] font-medium uppercase tracking-wide">{t("payment.sendToNumber")}</p>
                        {payStep === "moncash" && moncashIsDirectToSeller && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                            <BadgeCheck className="h-3 w-3" /> Dirèk nan men vendè
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-base font-bold text-white select-all bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-center">
                        {payStep === "moncash" ? MONCASH_NUMBER : NATCASH_NUMBER}
                      </p>
                      {payStep === "moncash" && moncashIsDirectToSeller && (
                        <p className="text-[11px] text-emerald-300 text-center">📱 Nimewo MonCash vendè a verifye — voye lajan dirèkteman ba li</p>
                      )}
                      <button type="button" onClick={() => { const num = payStep === "moncash" ? MONCASH_NUMBER : NATCASH_NUMBER; navigator.clipboard.writeText(num); toast({ title: t("payment.numberCopied") }); }}
                        className="text-xs text-[#4C8DFF] hover:underline inline-flex items-center gap-1" data-testid="button-copy-mobile-number">
                        <Copy className="h-3 w-3" /> {t("payment.copyNumber")}
                      </button>
                    </GlassCard>
                    <div className="bg-amber-500/10 border border-amber-400/25 rounded-xl p-3">
                      <p className="text-xs text-amber-200">💡 {t("payment.mobileMoneyHint")}</p>
                    </div>
                    <Input placeholder={t("payment.transactionId")} value={mobileMoneyTxId} onChange={e => setMobileMoneyTxId(e.target.value)} data-testid="input-mobile-money-txid" className="bg-white/5 border-white/15 text-white" />
                    <CheckoutPrimaryButton
                      onClick={() => handleConfirmMobileMoney(payStep === "moncash" ? "moncash" : "natcash")}
                      disabled={payLoading}
                      testId={payStep === "moncash" ? "button-confirm-moncash" : "button-confirm-natcash"}
                    >
                      {payLoading ? t("payment.processing") : t("payment.iSentMobileMoney")}
                    </CheckoutPrimaryButton>
                  </div>
                </>
              )}

              {/* ══ ZANMI PEYE ══ */}
              {payStep === "friend" && (
                <>
                  <DialogHeader>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setPayStep("review")} className="p-1 rounded hover:bg-white/10">
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <DialogTitle className="text-white">{t("friendPay.title")}</DialogTitle>
                    </div>
                  </DialogHeader>
                  <div className="space-y-4 mt-2">
                    {!friendRequestSent ? (
                      <>
                        <p className="text-sm text-[#8B9BB8]">{t("friendPay.subtitle")}</p>
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8B9BB8]" />
                            <Input
                              value={friendQuery}
                              onChange={e => setFriendQuery(e.target.value)}
                              onKeyDown={e => e.key === "Enter" && searchFriendUsers()}
                              placeholder={t("friendPay.searchPlaceholder")}
                              className="pl-9 rounded-xl bg-white/5 border-white/15 text-white"
                            />
                          </div>
                          <Button onClick={searchFriendUsers} disabled={friendSearching} className="rounded-xl bg-[#2F6BFF]">
                            {friendSearching ? <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : t("walletTransfer.search")}
                          </Button>
                        </div>
                        {friendResults.length > 0 && (
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {friendResults.map(u => (
                              <GlassCard
                                key={u.id}
                                onClick={() => { setFriendRecipient(u); setFriendConfirmOpen(true); }}
                                className="p-3"
                              >
                                <div className="flex items-center gap-3">
                                  <Avatar className="h-10 w-10">
                                    <AvatarImage src={u.avatar ?? undefined} />
                                    <AvatarFallback className="bg-[#2F6BFF]/20 text-[#4C8DFF] font-bold">{u.name?.[0]}</AvatarFallback>
                                  </Avatar>
                                  <div className="flex-1">
                                    <p className="font-semibold text-sm text-white">{u.name}</p>
                                    {u.country && <p className="text-xs text-[#8B9BB8]">{u.country}</p>}
                                  </div>
                                  <ChevronRight className="h-4 w-4 text-[#8B9BB8]" />
                                </div>
                              </GlassCard>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-center py-6">
                        <div className="w-16 h-16 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                          <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                        </div>
                        <h3 className="font-black text-lg mb-1 text-white">{t("friendPay.requestSent")}</h3>
                        <p className="text-sm text-[#8B9BB8]">{friendRecipient?.name}</p>
                        <CheckoutOutlineButton className="mt-4" onClick={() => setBuyNowOpen(false)}>
                          {t("buttons.close", { defaultValue: "Fèmen" })}
                        </CheckoutOutlineButton>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Friend Pay Confirmation Dialog ── */}
      <Dialog open={friendConfirmOpen} onOpenChange={v => { if (!friendSending) setFriendConfirmOpen(v); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              {t("friendPay.warningTitle")}
            </DialogTitle>
          </DialogHeader>
          {friendRecipient && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-muted/40 rounded-2xl">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={friendRecipient.avatar ?? undefined} />
                  <AvatarFallback className="bg-primary/10 text-primary font-bold text-lg">{friendRecipient.name?.[0]}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-bold">{friendRecipient.name}</p>
                </div>
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
                <p className="text-sm text-amber-800 dark:text-amber-300">⚠️ {t("friendPay.warningText")}</p>
              </div>
            </div>
          )}
          <DialogFooter className="flex gap-2 flex-col sm:flex-row pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setFriendConfirmOpen(false)} disabled={friendSending}>
              {t("friendPay.cancelBtn")}
            </Button>
            <Button className="flex-1" onClick={handleFriendPayRequest} disabled={friendSending}>
              {friendSending ? <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : (
                <><Send className="h-4 w-4 mr-1.5" /> {t("friendPay.confirmBtn")}</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Leave a Review dialog ── */}
      <Dialog open={reviewOpen} onOpenChange={v => { setReviewOpen(v); if (!v) { setReviewRating(0); setReviewComment(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("review.title", { defaultValue: "Rate this Seller" })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {t("review.subtitle", { defaultValue: "Share your experience with this seller" })}
            </p>
            {/* Star picker */}
            <div className="flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  onMouseEnter={() => setReviewHover(star)}
                  onMouseLeave={() => setReviewHover(0)}
                  className="transition-transform hover:scale-110"
                  data-testid={`star-${star}`}
                  aria-label={`${star} star`}
                >
                  <Star
                    className={`h-9 w-9 transition-colors ${
                      star <= (reviewHover || reviewRating)
                        ? "fill-amber-400 text-amber-400"
                        : "text-muted-foreground"
                    }`}
                  />
                </button>
              ))}
            </div>
            {reviewRating > 0 && (
              <p className="text-center text-sm font-semibold text-amber-600 dark:text-amber-400">
                {["", "⭐ Très mauvais", "⭐⭐ Mauvais", "⭐⭐⭐ Moyen", "⭐⭐⭐⭐ Bien", "⭐⭐⭐⭐⭐ Excellent"][reviewRating]}
              </p>
            )}
            <Textarea
              placeholder={t("review.commentPlaceholder", { defaultValue: "Share your experience (optional)…" })}
              value={reviewComment}
              onChange={e => setReviewComment(e.target.value)}
              rows={3}
              data-testid="input-review-comment"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewOpen(false)} disabled={reviewLoading}>
              {t("buttons.cancel")}
            </Button>
            <Button onClick={handleSubmitReview} disabled={reviewLoading || reviewRating === 0} data-testid="button-submit-review">
              {reviewLoading ? t("review.submitting", { defaultValue: "Sending…" }) : t("review.submit", { defaultValue: "Submit Review" })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
