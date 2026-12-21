import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ZoomPhoto } from "@/components/wholesale/ZoomPhoto";
import { catalogText, discountBands } from "../../../../../lib/wholesale/catalog";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { ResizeMode, Video } from "expo-av";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProductSocial } from "@/components/wholesale/ProductSocial";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { wholesaleDeliveryLocationExample } from "@/lib/wholesaleDeliveryExamples";
import {
  addCompare,
  addFavorite,
  clampWholesaleQty,
  fetchWholesaleProduct,
  fetchWholesaleProducts,
  formatMoney,
  patchWholesaleProduct,
  priceForQty,
  publishWholesaleProduct,
  removeFavorite,
  requestWholesaleQuote,
  startWholesaleChat,
  totalItemsForQty,
  unpublishWholesaleProduct,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { pushRecentProduct } from "@/lib/wholesaleDraft";
import { formatWholesaleMoney, wholesaleUnitLabel } from "@/lib/wholesaleHomeLayout";
import { WHOLESALE_COLORS as C, wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);
  const { token, user, isLoading: authLoading } = useAuth();
  const { t, lang } = useLanguage();
  // t() returns the key when missing — never show raw wholesale_* underscores in UI.
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { country } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [product, setProduct] = useState<WholesaleProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState(1);
  const [chatting, setChatting] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [managingOwner, setManagingOwner] = useState(false);
  /** True when this product id appears in the viewer’s Seller Center mine list. */
  const [mineOwned, setMineOwned] = useState(false);
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [preferredDeliveryDate, setPreferredDeliveryDate] = useState("");
  const [additionalRequirements, setAdditionalRequirements] = useState("");
  const [favorited, setFavorited] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const galleryRef = React.useRef<ScrollView>(null);
  const [zoomed, setZoomed] = useState(false);
  const strip = React.useRef<ScrollView>(null);
  const selectedSlide = React.useRef(0);
  selectedSlide.current = photoIndex;
  const previewRef = React.useRef<ScrollView>(null);

  // Match Accueil country filter (staff market switcher). Omitting country =
  // staff "All Countries" so verified depots open worldwide.
  const buyerCountry = browse.allCountries ? undefined : browse.country;

  useEffect(() => {
    setPreviewOpen(false);
    setPhotoIndex(0);
    setProduct(null);
    if (!Number.isSafeInteger(productId) || productId <= 0) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    fetchWholesaleProduct(productId, { token, country: buyerCountry })
      .then((p) => {
        if (!alive) return;
        setProduct(p);
        setFavorited(!!p.favorited);
        const moq = Math.max(2, p.minOrderQty || 2);
        const inc = Math.max(1, p.quantityIncrement || 1);
        setQty(
          clampWholesaleQty(moq, {
            minOrderQty: moq,
            quantityIncrement: inc,
            stockQuantity: p.stockQuantity,
          }),
        );
        void pushRecentProduct(p.id);
      })
      .catch(() => {
        if (alive) setProduct(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token, productId, buyerCountry, attempt]);

  // Belt-and-suspenders: if Seller Center “mine” includes this id, treat as owner
  // even when sellerId on the PDP payload is missing/stale.
  useEffect(() => {
    if (!token || !product || product.id !== productId || product.viewerIsOwner != null) {
      setMineOwned(false);
      return;
    }
    let alive = true;
    fetchWholesaleProducts({ mine: true, limit: 100 }, { token })
      .then((rows) => {
        if (!alive) return;
        setMineOwned(rows.some((row) => Number(row.id) === productId));
      })
      .catch(() => {
        if (alive) setMineOwned(false);
      });
    return () => {
      alive = false;
    };
  }, [token, productId, product]);

  const moq = Math.max(2, product?.minOrderQty || 2);
  const inc = Math.max(1, product?.quantityIncrement || 1);
  const itemsPer = Math.max(1, product?.itemsPerPackage || 1);
  const packLabel =
    (product
      ? wholesaleUnitLabel(product.wholesaleUnitType, t, 1) || product.wholesaleUnitType
      : "") || "package";
  const moqLabel =
    (product
      ? wholesaleUnitLabel(product.wholesaleUnitType, t, moq) || product.wholesaleUnitType
      : "") || packLabel;

  const unit = useMemo(() => (product ? priceForQty(product, qty) : 0), [product, qty]);
  const copy = catalogText(lang);
  const [expanded,setExpanded] = useState(false);
  const bands = product ? discountBands(product) : [];
  const unavailable = product?.stockVisible !== false && product?.stockQuantity != null && product.stockQuantity < Math.max(2,product.minOrderQty);
  const fulfillment = [product?.warehouse?.addressVisibility === "public" && product.warehouse.address,
    product?.offersWarehousePickup && copy("pickup"), product?.offersLocalDelivery && copy("delivery")].filter(Boolean).join(" · ");
  const total = unit * qty;
  const totalItems = totalItemsForQty(qty, itemsPer);
  const atMin = qty <= moq;
  const atMax =
    product?.stockQuantity != null
    && Number.isFinite(product.stockQuantity)
    && qty + inc > product.stockQuantity;
  const viewerId = Number(user?.id ?? 0);
  const productSellerId = Number(product?.sellerId ?? 0);
  const warehouseSellerId = Number(product?.warehouse?.sellerId ?? 0);
  const managedSellerId = Number(user?.managedSellerId ?? 0);
  // Owner / store manager must never see Message Supplier or Request Quote on their own PDP.
  // Prefer API viewerIsOwner (includes team + managedSellerId) over client-only id compare.
  const isOwner =
    product != null
    && (
      (product.viewerIsOwner == null && mineOwned)
      || product.viewerIsOwner === true
      || (
        viewerId > 0
        && (
          (productSellerId > 0 && viewerId === productSellerId)
          || (warehouseSellerId > 0 && viewerId === warehouseSellerId)
          || (managedSellerId > 0
            && (managedSellerId === productSellerId || managedSellerId === warehouseSellerId))
        )
      )
    );
  // Token present but /auth/me not ready — do not flash buyer Message/Quote CTAs.
  // Also wait when product is loaded but ownership flag has not arrived yet under auth.
  const ownershipPending =
    Boolean(token)
    && (authLoading || !user || (product != null && product.viewerIsOwner == null && viewerId <= 0));
  const showItemsPer = itemsPer > 1;
  const showStock =
    product?.stockVisible !== false
    && product?.stockQuantity != null
    && Number.isFinite(product.stockQuantity);

  const bump = (delta: number) => {
    if (!product) return;
    setQty((q) =>
      clampWholesaleQty(q + delta * inc, {
        minOrderQty: moq,
        quantityIncrement: inc,
        stockQuantity: product.stockQuantity,
      }),
    );
  };

  const requireAuth = () => {
    if (token && user) return true;
    router.push("/auth/login" as any);
    return false;
  };

  const onReportSeller = () => {
    if (!product || Number(user?.id) === Number(product.sellerId)) return;
    if (!requireAuth()) return;
    Alert.alert(t("wholesale_report"), t("wholesale_reportPrompt"), [
      { text: t("wholesale_formCancel"), style: "cancel" },
      {
        text: t("wholesale_inappropriate"),
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: product.sellerId, reason: "Inappropriate wholesale listing" },
            token!,
          )
            .then(() => Alert.alert(t("wholesale_reported"), t("wholesale_reportedBody")))
            .catch((e: unknown) =>
              Alert.alert(t("wholesale_reportFailed"), e instanceof Error ? e.message : t("wholesale_retry")),
            ),
      },
      {
        text: t("wholesale_scam"),
        style: "destructive",
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: product.sellerId, reason: "Suspected wholesale scam" },
            token!,
          )
            .then(() => Alert.alert(t("wholesale_reported"), t("wholesale_reportedBody")))
            .catch((e: unknown) =>
              Alert.alert(t("wholesale_reportFailed"), e instanceof Error ? e.message : t("wholesale_retry")),
            ),
      },
    ]);
  };

  const onBlockSeller = () => {
    if (!product || Number(user?.id) === Number(product.sellerId)) return;
    if (!requireAuth()) return;
    Alert.alert(t("wholesale_block"), t("wholesale_blockPrompt"), [
      { text: t("wholesale_formCancel"), style: "cancel" },
      {
        text: t("wholesale_block"),
        style: "destructive",
        onPress: () =>
          void blockUser(product.sellerId, token!)
            .then(() => Alert.alert(t("wholesale_block"), t("wholesale_supplierBlocked")))
            .catch((e: unknown) =>
              Alert.alert(t("wholesale_saveFailed"), e instanceof Error ? e.message : t("wholesale_retry")),
            ),
      },
    ]);
  };

  const onChat = async () => {
    if (!product || !requireAuth() || !token) return;
    if (isOwner) {
      router.push(`/wholesale/seller/products/${product.id}/edit` as any);
      return;
    }
    setChatting(true);
    try {
      const conv = await startWholesaleChat(
        {
          sellerId: product.sellerId,
          productId: product.id,
          productTitle: product.title,
          qty,
        },
        { token },
      );
      router.push(`/chat/${conv.id}`);
    } catch {
      Alert.alert(t("wholesale_messageSupplier"), t("wholesale_chatError"));
    } finally {
      setChatting(false);
    }
  };

  const onRequestQuote = async () => {
    if (!product || !requireAuth() || !token) return;
    if (isOwner) {
      router.push(`/wholesale/seller/products/${product.id}/edit` as any);
      return;
    }
    setQuoting(true);
    try {
      const result = await requestWholesaleQuote(
        {
          sellerId: product.sellerId,
          productId: product.id,
          qty,
          deliveryLocation,
          preferredDeliveryDate,
          additionalRequirements,
        },
        { token },
      );
      router.push(`/chat/${result.conversationId}`);
    } catch (e: any) {
      Alert.alert(t("wholesale_requestQuote"), e?.message || t("wholesale_chatError"));
    } finally {
      setQuoting(false);
    }
  };

  const onToggleFavorite = async () => {
    if (!requireAuth() || !product) return;
    try {
      if (favorited) {
        await removeFavorite(product.id, { token: token! });
        setFavorited(false);
      } else {
        await addFavorite(product.id, {
          token: token!,
          country: buyerCountry || product.country || undefined,
        });
        setFavorited(true);
      }
    } catch (e: any) {
      Alert.alert(t("wholesale_titleFavorites"), e?.message || t("wholesale_saveFailed"));
    }
  };

  const onShare = async () => {
    if (!product) return;
    try {
      // /api/og/wholesale/:id → rich WhatsApp card; humans redirect to PDP.
      await Share.share({
        message: `${product.title}\nhttps://flexamarket.com/api/og/wholesale/${product.id}`,
      });
    } catch {
      /* ignore */
    }
  };

  const onToggleVisibility = async () => {
    if (!token || !product || !isOwner || managingOwner) return;
    setManagingOwner(true);
    try {
      const updated = product.status === "active"
        ? await unpublishWholesaleProduct(product.id, { token })
        : await publishWholesaleProduct(product.id, { token });
      setProduct(updated);
    } catch (e: any) {
      Alert.alert(tx("wholesale_editProduct", "Listing"), e?.message || "Could not update status");
    } finally {
      setManagingOwner(false);
    }
  };

  const onDeleteListing = () => {
    if (!token || !product || !isOwner || managingOwner) return;
    Alert.alert(
      tx("wholesale_deleteListing", "Delete listing"),
      tx("wholesale_deleteConfirm", "Archive and remove this listing from public search?"),
      [
        { text: t("wholesale_formCancel"), style: "cancel" },
        {
          text: tx("wholesale_deleteListing", "Delete"),
          style: "destructive",
          onPress: () => {
            void (async () => {
              setManagingOwner(true);
              try {
                await patchWholesaleProduct(product.id, { status: "archived" }, { token });
                router.back();
              } catch (e: any) {
                Alert.alert(tx("wholesale_deleteListing", "Delete"), e?.message || "Could not delete listing");
              } finally {
                setManagingOwner(false);
              }
            })();
          },
        },
      ],
    );
  };

  const photos = (product?.images || []).filter(Boolean);
  const videos = (product?.videos || []).filter(Boolean);
  const slides = [
    ...videos.map((uri) => ({ kind: "video" as const, uri })),
    ...photos.map((uri) => ({ kind: "image" as const, uri })),
  ];
  // Only align on layout or mode changes. A swipe must finish without
  // a second scroll command interrupting the native paging animation.
  useEffect(() => {
    setZoomed(false);
    const pager = previewOpen ? previewRef : galleryRef;
    const width = previewOpen ? previewWidth : galleryWidth;
    if (width > 0) pager.current?.scrollTo({ x: selectedSlide.current * width, animated: false });
  }, [galleryWidth, previewWidth, previewOpen]);
  useEffect(() => {
    strip.current?.scrollTo({ x: Math.max(0, photoIndex * 64 - galleryWidth / 2 + 32), animated: true });
  }, [photoIndex, galleryWidth]);
  const galleryH = Math.min(320, Math.round(winH * 0.52), Math.round((galleryWidth || winW) * 0.68));

  const showPhoto = (index: number, width = galleryWidth) => {
    const next = Math.max(0, Math.min(Math.max(slides.length - 1, 0), index));
    setPhotoIndex(next);
    if (width > 0) galleryRef.current?.scrollTo({ x: next * width, animated: false });
  };

  const onCompare = async () => {
    if (!product || !requireAuth() || !token) return;
    try {
      await addCompare(product.id, { token });
      router.push("/wholesale/compare");
    } catch (e: any) {
      Alert.alert(t("wholesale_compare"), t("wholesale_saveFailed"));
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        showBack
        title={undefined}
        subtitle={undefined}
        showHeaderSell={false}
        scroll
        headerRight={
          product ? (
            <View style={styles.headerActions}>
              {!isOwner ? (
                <Pressable
                  hitSlop={{ top: 2, bottom: 2, left: 4, right: 4 }}
                  style={styles.headerIcon}
                  onPress={() => void onToggleFavorite()}
                  testID="wholesale-favorite-toggle"
                  accessibilityRole="button" accessibilityState={{ selected: favorited }}
                  accessibilityLabel={t("wholesale_titleFavorites")}
                >
                  <Feather name="heart" size={18} color={favorited ? C.likeActive : "#fff"} />
                </Pressable>
              ) : null}
              <Pressable
                hitSlop={{ top: 2, bottom: 2, left: 4, right: 4 }}
                style={styles.headerIcon}
                onPress={() => void onShare()}
                testID="wholesale-pdp-share"
                accessibilityRole="button" accessibilityLabel={t("wholesale_socialShare") || "Share"}
              >
                <Feather name="share-2" size={18} color="#fff" />
              </Pressable>
            </View>
          ) : undefined
        }
      >
        {loading ? (
          <ActivityIndicator color={C.primary} style={{ marginTop: 24 }} />
        ) : !product ? (
          <View style={styles.info} testID="wholesale-detail-error">
            <Text accessibilityRole="alert">{t("wholesale_productUnavailable")}</Text>
            <Pressable accessibilityRole="button" style={[styles.secondaryBtn, { flex: 0, minHeight: 44 }]}
              onPress={() => setAttempt((value) => value + 1)}>
              <Text style={styles.secondaryText}>{t("wholesale_retry")}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.wrap} testID="wholesale-product-detail">
            <View
              style={styles.gallery}
              onLayout={(event) => setGalleryWidth(event.nativeEvent.layout.width)}
              testID="wholesale-product-gallery"
            >
              {slides.length && galleryWidth > 0 ? (
                <ScrollView
                  ref={galleryRef}
                  directionalLockEnabled
                  horizontal
                  pagingEnabled
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(event) => {
                    const next = Math.round(event.nativeEvent.contentOffset.x / galleryWidth);
                    setPhotoIndex(Math.max(0, Math.min(slides.length - 1, next)));
                  }}
                >
                  {slides.map((slide, i) =>
                    slide.kind === "video" ? (
                      <Video
                        key={`video-${slide.uri}-${i}`}
                        source={{ uri: slide.uri }}
                        style={[styles.hero, { width: galleryWidth, height: galleryH }]}
                        resizeMode={ResizeMode.CONTAIN}
                        useNativeControls
                        testID="wholesale-product-video"
                      />
                    ) : (
                      <Pressable key={`${slide.uri}-${i}`} accessibilityRole="button"
                        accessibilityLabel={`${t("wholesale_previewMedia")} ${i + 1}/${slides.length}`}
                        onPress={() => { setPhotoIndex(i); setPreviewOpen(true); }}>
                        <Image
                          source={{ uri: slide.uri }}
                          style={[styles.hero, { width: galleryWidth, height: galleryH }]}
                          contentFit="contain"
                        />
                      </Pressable>
                    ),
                  )}
                </ScrollView>
              ) : photos.length ? (
                <Image
                  source={{ uri: photos[0] }}
                  style={[styles.hero, { height: galleryH }]}
                  contentFit="contain"
                />
              ) : (
                <View style={[styles.hero, styles.heroEmpty, { height: galleryH }]}>
                  <Feather name="package" size={40} color={C.primary} />
                </View>
              )}
              {slides.length ? (
                <View style={styles.photoBadge} pointerEvents="none">
                  <Text style={styles.photoBadgeText}>
                    {Math.min(photoIndex + 1, slides.length)}/{slides.length}
                  </Text>
                </View>
              ) : null}
            </View>

            {slides.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                ref={strip}
                contentContainerStyle={styles.thumbRow}
              >
                {slides.map((slide, i) => (
                  <Pressable
                    key={`${slide.uri}-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${product.title} ${i + 1}/${slides.length}`}
                    accessibilityState={{ selected: i === photoIndex }}
                    onPress={() => showPhoto(i)}
                    testID={`wholesale-product-thumb-${i}`}
                  >
                    {slide.kind === "video" ? (
                      <View style={[styles.thumb, styles.videoThumb, i === photoIndex && styles.thumbOn]}>
                        <Feather name="play" size={18} color="#fff" />
                      </View>
                    ) : (
                      <Image
                        source={{ uri: slide.uri }}
                        style={[styles.thumb, i === photoIndex && styles.thumbOn]}
                        contentFit="contain"
                      />
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <Modal visible={previewOpen} supportedOrientations={["portrait", "landscape"]} animationType="fade" onRequestClose={() => setPreviewOpen(false)}>
              <GestureHandlerRootView style={styles.preview} accessibilityViewIsModal
                onLayout={(e) => setPreviewWidth(e.nativeEvent.layout.width)}>
                <Pressable accessibilityRole="button" accessibilityLabel={t("wholesale_closePicker")}
                  style={[styles.previewClose, { top: insets.top + 12, right: insets.right + 12 }]} onPress={() => setPreviewOpen(false)}>
                  <Feather name="x" size={22} color="#fff" />
                </Pressable>
                <ScrollView
                  ref={previewRef}
                  scrollEnabled={!zoomed}
                  directionalLockEnabled
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onContentSizeChange={() => previewRef.current?.scrollTo({ x: photoIndex * (previewWidth || winW), animated: false })}
                  onMomentumScrollEnd={(event) => {
                    const width = event.nativeEvent.layoutMeasurement.width || previewWidth || winW;
                    const next = Math.round(event.nativeEvent.contentOffset.x / width);
                    setPhotoIndex(Math.max(0, Math.min(slides.length - 1, next)));
                  }}
                >
                  {previewOpen && slides.map((slide, i) =>
                    slide.kind === "video" ? (
                      <Video
                        key={`preview-video-${slide.uri}-${i}`}
                        source={{ uri: slide.uri }}
                        style={{ width: previewWidth || winW, height: "100%" }}
                        resizeMode={ResizeMode.CONTAIN}
                        useNativeControls
                      />
                    ) : (
                      <ZoomPhoto
                        key={`preview-${slide.uri}-${i}-${previewWidth}-${previewOpen}`}
                        uri={slide.uri}
                        width={previewWidth || winW}
                        label={`${product.title} ${i + 1}/${slides.length}`}
                        onZoom={setZoomed}
                      />
                    ),
                  )}
                </ScrollView>
                <Text style={[styles.previewCount, { bottom: insets.bottom + 12 }]}>
                  {Math.min(photoIndex + 1, slides.length)}/{slides.length}
                </Text>
              </GestureHandlerRootView>
            </Modal>

            <View style={styles.info}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {t("wholesale_bulkBadge") || "WHOLESALE"}
                </Text>
              </View>

              <Text style={styles.title} testID="wholesale-pdp-title">
                {product.title}
              </Text>

              {product.reviewStatus === "under_review" ? (
                <Text style={styles.reviewNote}>
                  {t("wholesale_underReview")
                    || "Under review. Visible to you; buyers see it after approval."}
                </Text>
              ) : null}

              <Text style={styles.price}>{formatWholesaleMoney(unit, product.currency)} / {packLabel}</Text>

              <View style={styles.metaLine}>
                <Text style={styles.metaStrong}>
                  {t("wholesale_socialMinOrder") || t("wholesale_minimumOrder") || "Minimum"} :{" "}
                  {moq} {moqLabel}
                </Text>
                {showStock && product.stockQuantity > 0 ? (
                  <Text style={styles.stockOk}>
                    {product.stockQuantity} {t("wholesale_socialInStock") || t("wholesale_inStock") || "In stock"}
                  </Text>
                ) : null}
              </View>

              <ProductSocial
                productId={product.id}
                productTitle={product.title}
                country={buyerCountry}
              />

              <Pressable
                style={styles.sellerRow}
                onPress={() => router.push(`/wholesale/stores/${product.sellerId}`)}
                testID="wholesale-seller-row"
              >
                {product.sellerAvatar ? (
                  <Image source={{ uri: product.sellerAvatar }} style={styles.sellerAvatar} contentFit="cover" />
                ) : (
                  <View style={[styles.sellerAvatar, styles.heroEmpty]}>
                    <Feather name="user" size={16} color={C.primary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.sellerName}>{product.sellerName || "Seller"}</Text>
                  <Text style={styles.meta}>
                    {[product.city, product.country].filter(Boolean).join(", ")
                      || (t("wholesale_supplier") || "Wholesale supplier")}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={T.muted} />
              </Pressable>

              {!isOwner && !ownershipPending && (unavailable ? <Text style={styles.reviewNote}>{copy("unavailable")}</Text> : <>
              <Text style={styles.label}>
                {t("wholesale_packageQty") || "PACKAGE QUANTITY"}
              </Text>
              <View style={styles.qtyRow}>
                <Pressable
                  testID="wholesale-qty-minus"
                  accessibilityRole="button" accessibilityLabel={t("uiMinus")} style={[styles.qtyBtn, atMin && styles.qtyBtnDisabled]}
                  onPress={() => bump(-1)}
                  disabled={atMin}
                  accessibilityState={{ disabled: atMin }}
                >
                  <Feather name="minus" size={16} color={C.text} />
                </Pressable>
                <Text accessibilityLiveRegion="polite" style={styles.qty} testID="wholesale-qty-value">
                  {qty}
                </Text>
                <Pressable
                  testID="wholesale-qty-plus"
                  accessibilityRole="button" accessibilityLabel={t("uiPlus")} style={[styles.qtyBtn, atMax && styles.qtyBtnDisabled]}
                  onPress={() => bump(1)}
                  accessibilityState={{ disabled: !!atMax }} disabled={!!atMax}
                >
                  <Feather name="plus" size={16} color={C.text} />
                </Pressable>
              </View>
              <Text style={styles.meta}>
                {qty} {wholesaleUnitLabel(product.wholesaleUnitType, t, qty) || packLabel}
                {showItemsPer ? ` · ${totalItems} ${copy("pieces")}` : ""}
                {inc > 1 ? ` · +${inc}` : ""}
              </Text>
              <Text style={styles.total} testID="wholesale-quote-total">
                {tx("wholesale_estimatedQuote", "Estimated quote")}: {formatMoney(total, product.currency)}
              </Text>
              </>)}

              {bands.length ? (
                <View style={styles.tierBox}>
                  <Text style={styles.descLabel}>
                    {t("wholesale_volumePricing") || "Volume pricing"}
                  </Text>
                  {bands.map((tier) => {
                    const active =
                      qty >= tier.minQuantity
                      && (tier.maxQuantity == null || qty <= tier.maxQuantity);
                    return (
                      <View
                        key={`${tier.minQuantity}-${tier.unitPrice}`}
                        style={[styles.tierRow, active && styles.tierRowActive]}
                      >
                        <Text style={[styles.tierQty, active && styles.tierTextActive]}>
                          {tier.minQuantity}
                          {tier.maxQuantity != null ? `–${tier.maxQuantity}` : "+"}
                        </Text>
                        <Text style={[styles.tierPrice, active && styles.tierTextActive]}>
                          {formatWholesaleMoney(tier.unitPrice, product.currency)} / {packLabel}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {product.description ? (
                <>
                  <Text style={styles.descLabel}>
                    {tx("wholesale_productDescription", "Product description")}
                  </Text>
                  <Text style={styles.desc}>{expanded ? product.description : product.description.slice(0,240)}</Text>
                  {product.description.length>240 && <Pressable accessibilityRole="button" accessibilityState={{expanded}} style={{minHeight:44,justifyContent:"center"}} onPress={()=>setExpanded(v=>!v)}><Text style={styles.secondaryText}>{copy(expanded?"less":"more")}</Text></Pressable>}
                </>
              ) : null}

              {(product.warehouseName || product.warehouse) ? (
                <View style={styles.depotBox}>
                  <Text style={styles.descLabel}>
                    {t("wholesale_depot") || "Depot"}
                  </Text>
                  <Text style={styles.depot}>
                    {product.warehouse?.name || product.warehouseName}
                    {product.warehouse?.city || product.warehouseCity
                      ? ` · ${product.warehouse?.city || product.warehouseCity}`
                      : ""}
                    {product.warehouse?.country || product.country
                      ? ` · ${product.warehouse?.country || product.country}`
                      : ""}
                  </Text>
                </View>
              ) : null}

              {!!fulfillment && <Text style={styles.depot}>{fulfillment}</Text>}
              {!ownershipPending && !isOwner && !unavailable ? (
                <>
                  <Pressable
                    style={[styles.messageCta, chatting && { opacity: 0.7 }]}
                    onPress={() => void onChat()}
                    disabled={chatting}
                    testID="wholesale-chat-seller"
                  >
                    {chatting ? (
                      <ActivityIndicator color={C.white} />
                    ) : (
                      <>
                        <Feather name="message-circle" size={18} color={C.white} />
                        <Text style={styles.messageCtaText}>
                          {copy("quote")}
                        </Text>
                      </>
                    )}
                  </Pressable>

                  <Pressable
                    style={[styles.cta, styles.quoteToggle]}
                    onPress={() => setShowQuoteForm((v) => !v)}
                    testID="wholesale-request-quote"
                  >
                    <Text style={styles.secondaryText}>
                      {showQuoteForm
                        ? (t("wholesale_hideQuoteForm") || "Hide quote form")
                        : (t("wholesale_requestQuote"))}
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {showQuoteForm && !isOwner && !unavailable ? (
                <View style={styles.quoteForm} testID="wholesale-quote-form">
                  <Text style={styles.hint}>{tx("wholesale_buyerInfoNote", copy("intro"))}</Text>
                  <Text style={styles.quoteFormTitle}>
                    {t("wholesale_quoteRequestTitle") || "Quote request"}
                  </Text>
                  <Text style={styles.quoteFormHint}>
                    {t("wholesale_quoteRequestHint")
                      || "Tell the supplier where, when, and how you need delivery."}
                  </Text>

                  <Text style={styles.quoteFieldLabel}>
                    {t("wholesale_deliveryLocation") || "Delivery location"}
                  </Text>
                  <Text style={styles.quoteFieldHint}>
                    {t("wholesale_deliveryLocationHint")
                      || "Type your delivery address or area in the box below (city, street, landmark)."}
                  </Text>
                  <Text style={styles.quoteFieldTypeCue}>
                    {t("wholesale_deliveryLocationTypeHere") || "Type your address here"}
                  </Text>
                  <TextInput
                    placeholder={wholesaleDeliveryLocationExample({
                      country: product.warehouse?.country || product.country,
                      city: product.warehouse?.city || product.warehouseCity,
                      lang,
                    })}
                    placeholderTextColor={C.secondaryText}
                    value={deliveryLocation}
                    onChangeText={setDeliveryLocation}
                    style={[styles.input, styles.quoteAddressInput]}
                    accessibilityLabel={
                      t("wholesale_deliveryLocationTypeHere") || "Type your address here"
                    }
                    testID="wholesale-quote-location"
                  />

                  <Text style={styles.quoteFieldLabel}>
                    {t("wholesale_preferredDate") || "Preferred delivery date"}
                  </Text>
                  <Text style={styles.quoteFieldHint}>
                    {t("wholesale_preferredDateHint") || "Use year-month-day format."}
                  </Text>
                  <TextInput
                    placeholder={t("wholesale_preferredDateExample") || "e.g. 2026-12-20"}
                    placeholderTextColor={C.secondaryText}
                    value={preferredDeliveryDate}
                    onChangeText={setPreferredDeliveryDate}
                    style={styles.input}
                    autoCapitalize="none"
                    keyboardType="numbers-and-punctuation"
                    testID="wholesale-quote-date"
                  />

                  <Text style={styles.quoteFieldLabel}>
                    {t("wholesale_additionalRequirements") || "Additional requirements"}
                  </Text>
                  <Text style={styles.quoteFieldHint}>
                    {t("wholesale_additionalRequirementsHint")
                      || "Optional notes for the supplier."}
                  </Text>
                  <TextInput
                    placeholder={
                      t("wholesale_additionalRequirementsExample")
                      || "e.g. morning delivery, truck access, contact name"
                    }
                    placeholderTextColor={C.secondaryText}
                    value={additionalRequirements}
                    onChangeText={setAdditionalRequirements}
                    style={[styles.input, styles.quoteMultiline]}
                    multiline
                    testID="wholesale-quote-requirements"
                  />

                  <Pressable
                    style={[styles.cta, styles.quoteSubmit, quoting && { opacity: 0.7 }]}
                    onPress={() => void onRequestQuote()}
                    disabled={quoting}
                    testID="wholesale-submit-quote-request"
                  >
                    {quoting ? (
                      <ActivityIndicator color={C.white} />
                    ) : (
                      <Text style={styles.ctaText}>
                        {t("wholesale_sendQuoteRequest") || "Send quotation request"}
                      </Text>
                    )}
                  </Pressable>
                </View>
              ) : null}

              {ownershipPending ? (
                <ActivityIndicator
                  color={C.primary}
                  style={{ marginVertical: 12 }}
                  testID="wholesale-pdp-ownership-pending"
                />
              ) : isOwner ? (
                <>
                  <Pressable
                    style={styles.cta}
                    onPress={() =>
                      router.push(`/wholesale/seller/products/${product.id}/edit` as any)
                    }
                    testID="wholesale-pdp-edit"
                  >
                    <Text style={styles.ctaText}>
                      {tx("wholesale_editProduct", "Edit listing")}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.messageCta}
                    onPress={() => router.push(`/wholesale/stores/${product.sellerId}` as any)}
                    testID="wholesale-pdp-my-store"
                  >
                    <Feather name="home" size={18} color={C.white} />
                    <Text style={styles.messageCtaText}>
                      {tx("wholesale_myStore", "My store")}
                    </Text>
                  </Pressable>
                  <View style={styles.secondaryRow}>
                    <Pressable
                      testID="wholesale-pdp-seller-center"
                      style={styles.secondaryBtn}
                      onPress={() => router.push("/wholesale/seller" as any)}
                    >
                      <Text style={styles.secondaryText}>
                        {t("wholesale_sellerCenter") || "Seller Center"}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="wholesale-pdp-inventory"
                      style={styles.secondaryBtn}
                      onPress={() => router.push("/wholesale/seller/inventory" as any)}
                    >
                      <Text style={styles.secondaryText}>
                        {t("wholesale_inventory") || "Inventory"}
                      </Text>
                    </Pressable>
                  </View>
                  <View style={styles.secondaryRow}>
                    <Pressable
                      testID="wholesale-pdp-toggle-visibility"
                      style={styles.secondaryBtn}
                      disabled={managingOwner}
                      onPress={() => void onToggleVisibility()}
                    >
                      <Text style={styles.secondaryText}>
                        {product.status === "active"
                          ? tx("wholesale_hideListing", "Hide listing")
                          : tx("wholesale_republishListing", "Republish listing")}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="wholesale-pdp-delete"
                      style={styles.secondaryBtn}
                      disabled={managingOwner}
                      onPress={onDeleteListing}
                    >
                      <Text style={[styles.secondaryText, { color: "#B91C1C" }]}>
                        {tx("wholesale_deleteListing", "Delete listing")}
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.secondaryRow}>
                    <Pressable
                      testID="auto-id-13f05f9a"
                      style={styles.secondaryBtn}
                      onPress={() => void onCompare()}
                    >
                      <Text style={styles.secondaryText}>
                        {t("wholesale_compare") || "Compare"}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="auto-id-584ef838"
                      style={styles.secondaryBtn}
                      onPress={() => router.push(`/wholesale/stores/${product.sellerId}`)}
                    >
                      <Text style={styles.secondaryText}>
                        {t("wholesale_store") || "Wholesale store"}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.secondaryRow}>
                    <Pressable
                      testID="wholesale-report-seller"
                      style={styles.safetyAction}
                      onPress={onReportSeller}
                    >
                      <Feather name="flag" size={14} color={C.secondaryText} />
                      <Text style={styles.safetyText}>
                        {t("wholesale_report") || "Report"}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="wholesale-block-seller"
                      style={styles.safetyAction}
                      onPress={onBlockSeller}
                    >
                      <Feather name="slash" size={14} color={C.secondaryText} />
                      <Text style={styles.safetyText}>
                        {t("wholesale_block")}
                      </Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 0, backgroundColor: C.softBackground, paddingBottom: 24 },
  headerActions: { flexDirection: "row", alignItems: "center" },
  headerIcon: {
    width: 40,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  gallery: {
    width: "100%",
    backgroundColor: C.white,
    borderRadius: 18,
    overflow: "hidden",
    marginHorizontal: 0,
  },
  hero: { width: "100%", backgroundColor: C.white },
  heroEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: C.mint },
  photoBadge: {
    position: "absolute",
    right: 12,
    bottom: 12,
    backgroundColor: "rgba(16,24,40,0.72)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  photoBadgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  thumbRow: { flexDirection: "row", gap: 8, marginTop: 10, paddingHorizontal: 12 },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: C.white,
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbOn: { borderColor: C.primary },
  videoThumb: { backgroundColor: "#111", alignItems: "center", justifyContent: "center" },
  preview: { flex: 1, backgroundColor: "#000", justifyContent: "center" },
  previewClose: { position: "absolute", zIndex: 2, padding: 12, backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 24 },
  previewCount: {
    position: "absolute",
    bottom: 36,
    alignSelf: "center",
    color: "#fff",
    fontWeight: "700",
  },
  info: { paddingHorizontal: 16, paddingTop: 14, gap: 4 },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: C.mint,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: "800", color: C.primary, letterSpacing: 0.4 },
  title: { marginTop: 8, fontSize: 22, fontWeight: "800", color: C.text },
  reviewNote: { marginTop: 6, fontSize: 13, color: C.secondaryText, lineHeight: 18 },
  price: { marginTop: 8, fontSize: 22, fontWeight: "800", color: C.primaryDark },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    gap: 8,
    flexWrap: "wrap",
  },
  metaStrong: { fontSize: 14, fontWeight: "600", color: C.text },
  stockOk: { fontSize: 13, fontWeight: "700", color: C.primary },
  sellerRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    padding: 12,
  },
  sellerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.mint },
  sellerName: { fontSize: 14, fontWeight: "800", color: C.text },
  label: {
    marginTop: 16,
    fontSize: 11,
    fontWeight: "800",
    color: C.secondaryText,
    letterSpacing: 0.5,
  },
  safetyAction: { flex: 1, flexDirection: "row", gap: 6, minHeight: 44, alignItems: "center", justifyContent: "center" },
  safetyText: { color: C.secondaryText, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  secondaryRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 10,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  secondaryText: { textAlign: "center", flexShrink: 1, color: C.primary, fontWeight: "800", fontSize: 13 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
  qtyBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: C.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnDisabled: { opacity: 0.35 },
  qty: { fontSize: 18, fontWeight: "800", color: C.text, minWidth: 28, textAlign: "center" },
  meta: { fontSize: 12, color: C.secondaryText, marginTop: 4 },
  total: { marginTop: 10, fontSize: 16, fontWeight: "800", color: C.text },
  hint: { marginTop: 4, fontSize: 12, color: C.secondaryText, lineHeight: 18 },
  cta: {
    marginTop: 16,
    alignSelf: "stretch",
    backgroundColor: C.primary,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaText: { color: C.white, fontSize: 14, fontWeight: "800" },
  quoteToggle: { backgroundColor: C.mint, marginTop: 8 },
  messageCta: {
    marginTop: 10,
    alignSelf: "stretch",
    backgroundColor: C.primaryDark,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  messageCtaText: { textAlign: "center", flexShrink: 1, color: C.white, fontSize: 14, fontWeight: "800" },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: C.white,
    color: C.text,
    fontSize: 14,
  },
  quoteAddressInput: {
    borderWidth: 1.5,
    borderColor: C.primary,
    backgroundColor: "#F7FAF8",
    minHeight: 48,
  },
  quoteForm: {
    marginTop: 12,
    marginBottom: 4,
    gap: 6,
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    padding: 14,
  },
  quoteFormTitle: { fontSize: 16, fontWeight: "800", color: C.text },
  quoteFormHint: { fontSize: 13, color: C.secondaryText, lineHeight: 18, marginBottom: 6 },
  quoteFieldLabel: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: "800",
    color: C.text,
  },
  quoteFieldHint: {
    fontSize: 12,
    color: C.secondaryText,
    lineHeight: 16,
    marginBottom: 2,
  },
  quoteFieldTypeCue: {
    fontSize: 12,
    fontWeight: "700",
    color: C.primary,
    marginBottom: 6,
  },
  quoteMultiline: { minHeight: 84, textAlignVertical: "top" },
  quoteSubmit: { marginTop: 12 },
  depotBox: { marginTop: 8 },
  depot: { marginTop: 4, fontSize: 13, color: C.secondaryText, lineHeight: 18 },
  descLabel: { marginTop: 16, fontSize: 14, fontWeight: "800", color: C.text },
  desc: { marginTop: 6, fontSize: 14, color: C.secondaryText, lineHeight: 20 },
  tierBox: {
    marginTop: 12,
    backgroundColor: C.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    overflow: "hidden",
  },
  tierRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
  },
  tierRowActive: { backgroundColor: C.mint },
  tierQty: { fontSize: 13, fontWeight: "700", color: C.text },
  tierPrice: { fontSize: 13, fontWeight: "800", color: C.primaryDark },
  tierTextActive: { color: C.primary },
});
