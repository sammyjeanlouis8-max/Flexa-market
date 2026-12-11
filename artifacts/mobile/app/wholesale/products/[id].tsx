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
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import {
  addCompare,
  addFavorite,
  clampWholesaleQty,
  fetchWholesaleProduct,
  formatMoney,
  priceForQty,
  removeFavorite,
  requestWholesaleQuote,
  startWholesaleChat,
  totalItemsForQty,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { pushRecentProduct } from "@/lib/wholesaleDraft";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const router = useRouter();
  const [product, setProduct] = useState<WholesaleProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState(1);
  const [chatting, setChatting] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [preferredDeliveryDate, setPreferredDeliveryDate] = useState("");
  const [additionalRequirements, setAdditionalRequirements] = useState("");
  const [favorited, setFavorited] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const galleryRef = React.useRef<ScrollView>(null);
  const previewRef = React.useRef<ScrollView>(null);

  useEffect(() => {
    if (!Number.isFinite(productId)) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    fetchWholesaleProduct(productId, { token, country: user?.country || country || undefined })
      .then((p) => {
        if (!alive) return;
        setProduct(p);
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
      .catch((e) => {
        if (alive) Alert.alert("Error", e?.message || "Not found");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token, productId, user?.country, country]);

  const moq = Math.max(2, product?.minOrderQty || 2);
  const inc = Math.max(1, product?.quantityIncrement || 1);
  const itemsPer = Math.max(1, product?.itemsPerPackage || 1);
  const pack = product?.wholesaleUnitType || "package";

  const unit = useMemo(() => (product ? priceForQty(product, qty) : 0), [product, qty]);
  const total = unit * qty;
  const totalItems = totalItemsForQty(qty, itemsPer);
  const atMin = qty <= moq;
  const atMax =
    product?.stockQuantity != null &&
    Number.isFinite(product.stockQuantity) &&
    qty + inc > product.stockQuantity;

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
    if (!product || user?.id === product.sellerId) return;
    if (!requireAuth()) return;
    Alert.alert("Report supplier", "Report this wholesale supplier to Flexa moderation?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Inappropriate",
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: product.sellerId, reason: "Inappropriate wholesale listing" },
            token!,
          )
            .then(() => Alert.alert("Reported", "Thanks — our team will review this supplier."))
            .catch((e: unknown) =>
              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
      {
        text: "Scam / fraud",
        style: "destructive",
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: product.sellerId, reason: "Suspected wholesale scam" },
            token!,
          )
            .then(() => Alert.alert("Reported", "Thanks — our team will review this supplier."))
            .catch((e: unknown) =>
              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
    ]);
  };

  const onBlockSeller = () => {
    if (!product || user?.id === product.sellerId) return;
    if (!requireAuth()) return;
    Alert.alert("Block supplier", "You will no longer see this supplier’s products or messages. Continue?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: () =>
          void blockUser(product.sellerId, token!)
            .then(() => Alert.alert("Blocked", "Supplier blocked."))
            .catch((e: unknown) =>
              Alert.alert("Block failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
    ]);
  };

  const onChat = async () => {
    if (!token || !product) return;
    if (user?.id === product.sellerId) {
      Alert.alert("That's your listing", "Open Seller to edit this product.");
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
    } catch (e: any) {
      Alert.alert("Chat", e?.message || "Could not start chat");
    } finally {
      setChatting(false);
    }
  };

  const onRequestQuote = async () => {
    if (!token || !product) return;
    if (user?.id === product.sellerId) {
      Alert.alert("That's your listing", "Open Seller to edit this product.");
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
      Alert.alert("Request Quote", e?.message || "Could not send quotation request");
    } finally {
      setQuoting(false);
    }
  };

  const onToggleFavorite = async () => {
    if (!token || !product) return;
    try {
      if (favorited) {
        await removeFavorite(product.id, { token });
        setFavorited(false);
      } else {
        await addFavorite(product.id, { token, country: user?.country || product.country || undefined });
        setFavorited(true);
      }
    } catch (e: any) {
      Alert.alert("Favorites", e?.message || "Could not update favorite");
    }
  };

  const photos = (product?.images || []).filter(Boolean);
  const videos = (product?.videos || []).filter(Boolean);
  const slides = [
    ...videos.map((uri) => ({ kind: "video" as const, uri })),
    ...photos.map((uri) => ({ kind: "image" as const, uri })),
  ];
  const showPhoto = (index: number, width = galleryWidth) => {
    const next = Math.max(0, Math.min(Math.max(slides.length - 1, 0), index));
    setPhotoIndex(next);
    if (width > 0) galleryRef.current?.scrollTo({ x: next * width, animated: true });
  };

  const onCompare = async () => {
    if (!token || !product) return;
    try {
      await addCompare(product.id, { token });
      router.push("/wholesale/compare");
    } catch (e: any) {
      Alert.alert("Compare", e?.message || "Could not add to compare");
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        title={product?.title}
        headerRight={
          product ? (
            <Pressable onPress={() => void onToggleFavorite()} testID="wholesale-favorite-toggle">
              <Feather name="heart" size={20} color={favorited ? T.danger : T.white} />
            </Pressable>
          ) : undefined
        }
      >
        {loading || !product ? (
          <ActivityIndicator color={T.accent} />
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
                  horizontal
                  pagingEnabled
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(event) => {
                    const next = Math.round(event.nativeEvent.contentOffset.x / galleryWidth);
                    setPhotoIndex(Math.max(0, Math.min(slides.length - 1, next)));
                  }}
                >
                  {slides.map((slide, i) => (
                    slide.kind === "video" ? (
                      <Video
                        key={`video-${slide.uri}-${i}`}
                        source={{ uri: slide.uri }}
                        style={[styles.hero, { width: galleryWidth }]}
                        resizeMode={ResizeMode.CONTAIN}
                        useNativeControls
                        testID="wholesale-product-video"
                      />
                    ) : (
                      <Pressable key={`${slide.uri}-${i}`} onPress={() => setPreviewOpen(true)}>
                        <Image
                          source={{ uri: slide.uri }}
                          style={[styles.hero, { width: galleryWidth }]}
                          contentFit="cover"
                        />
                      </Pressable>
                    )
                  ))}
                </ScrollView>
              ) : photos.length ? (
                <Image source={{ uri: photos[0] }} style={styles.hero} contentFit="cover" />
              ) : (
                <View style={[styles.hero, styles.heroEmpty]}>
                  <Feather name="package" size={40} color={T.accent} />
                </View>
              )}
              {slides.length ? (
                <View style={styles.photoBadge} pointerEvents="none">
                  <Text style={styles.photoBadgeText}>
                    {slides[photoIndex]?.kind === "video" ? "Video" : "Photos"} {Math.min(photoIndex + 1, slides.length)}/{slides.length}
                  </Text>
                </View>
              ) : null}
            </View>
            {slides.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbRow}>
                {slides.map((slide, i) => (
                  <Pressable
                    key={`${slide.uri}-${i}`}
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
                        contentFit="cover"
                      />
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <Modal visible={previewOpen} animationType="fade" onRequestClose={() => setPreviewOpen(false)}>
              <View style={styles.preview}>
                <Pressable style={styles.previewClose} onPress={() => setPreviewOpen(false)}>
                  <Feather name="x" size={22} color="#fff" />
                </Pressable>
                <ScrollView
                  ref={previewRef}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  contentOffset={{ x: photoIndex * (galleryWidth || 1), y: 0 }}
                  onMomentumScrollEnd={(event) => {
                    const width = event.nativeEvent.layoutMeasurement.width || galleryWidth;
                    const next = Math.round(event.nativeEvent.contentOffset.x / width);
                    setPhotoIndex(Math.max(0, Math.min(slides.length - 1, next)));
                  }}
                >
                  {slides.map((slide, i) => (
                    slide.kind === "video" ? (
                      <Video
                        key={`preview-video-${slide.uri}-${i}`}
                        source={{ uri: slide.uri }}
                        style={{ width: galleryWidth || 320, height: 320 }}
                        resizeMode={ResizeMode.CONTAIN}
                        useNativeControls
                      />
                    ) : (
                      <Image
                        key={`preview-${slide.uri}-${i}`}
                        source={{ uri: slide.uri }}
                        style={{ width: galleryWidth || 320, height: "100%" }}
                        contentFit="contain"
                      />
                    )
                  ))}
                </ScrollView>
                <Text style={styles.previewCount}>
                  {Math.min(photoIndex + 1, slides.length)}/{slides.length}
                </Text>
              </View>
            </Modal>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>WHOLESALE</Text>
            </View>
            <Text style={styles.title}>{product.title}</Text>
            {product.reviewStatus === "under_review" ? (
              <Text style={styles.price}>
                En vérification. Le produit reste visible pour vous et apparaît aux acheteurs après l’approbation.
              </Text>
            ) : null}
            <Text style={styles.price}>
              {(() => {
                const prices = [
                  product.unitPrice,
                  ...(product.tiers || []).map((tier) => tier.unitPrice),
                ].filter((n) => Number.isFinite(n) && n > 0);
                const lo = Math.min(...prices);
                const hi = Math.max(...prices);
                return lo === hi
                  ? `${formatMoney(lo, product.currency)} / ${pack}`
                  : `${formatMoney(lo, product.currency)} – ${formatMoney(hi, product.currency)} / ${pack}`;
              })()}
            </Text>
            <View style={styles.metaLine}>
              <Text style={styles.meta}>Min. order {moq} {pack}{moq === 1 ? "" : "s"}</Text>
              {product.stockVisible !== false && product.stockQuantity != null ? (
                <Text style={styles.stockOk}>{product.stockQuantity} in stock</Text>
              ) : null}
            </View>
            <Pressable
              style={styles.sellerRow}
              onPress={() => router.push(`/wholesale/stores/${product.sellerId}`)}
              testID="wholesale-seller-row"
            >
              {product.sellerAvatar ? (
                <Image source={{ uri: product.sellerAvatar }} style={styles.sellerAvatar} contentFit="cover" />
              ) : (
                <View style={[styles.sellerAvatar, styles.heroEmpty]}>
                  <Feather name="user" size={16} color={T.accent} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.sellerName}>{product.sellerName || "Seller"}</Text>
                <Text style={styles.meta}>
                  {[product.city, product.country].filter(Boolean).join(", ") || "Wholesale supplier"}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={T.muted} />
            </Pressable>
            <Text style={styles.meta}>{itemsPer} items per {pack}</Text>

            <Text style={styles.label}>PACKAGE QUANTITY</Text>
            <View style={styles.qtyRow}>
              <Pressable
                testID="wholesale-qty-minus"
                style={[styles.qtyBtn, atMin && styles.qtyBtnDisabled]}
                onPress={() => bump(-1)}
                disabled={atMin}
                accessibilityState={{ disabled: atMin }}
              >
                <Feather name="minus" size={16} color={T.ink} />
              </Pressable>
              <Text style={styles.qty} testID="wholesale-qty-value">
                {qty}
              </Text>
              <Pressable
                testID="wholesale-qty-plus"
                style={[styles.qtyBtn, atMax && styles.qtyBtnDisabled]}
                onPress={() => bump(1)}
                disabled={!!atMax}
              >
                <Feather name="plus" size={16} color={T.ink} />
              </Pressable>
            </View>
            <Text style={styles.meta}>
              Selected: {qty} {pack}
              {qty === 1 ? "" : "s"} · Total items: {totalItems}
              {inc > 1 ? ` · Step ${inc}` : ""}
            </Text>
            <Text style={styles.total} testID="wholesale-quote-total">
              Estimated quote: {formatMoney(total, product.currency)}
            </Text>
            <Text style={styles.hint}>
              Chat with seller · No online checkout. Request a formal quotation or message the supplier.
              Native apps use Stripe card only after acceptance — no Wallet or FM Card.
            </Text>

            {showQuoteForm ? (
              <View style={{ gap: 8, marginBottom: 8 }}>
                <TextInput
                  placeholder="Delivery location"
                  value={deliveryLocation}
                  onChangeText={setDeliveryLocation}
                  style={styles.input}
                  testID="wholesale-quote-location"
                />
                <TextInput
                  placeholder="Preferred delivery date (YYYY-MM-DD)"
                  value={preferredDeliveryDate}
                  onChangeText={setPreferredDeliveryDate}
                  style={styles.input}
                  testID="wholesale-quote-date"
                />
                <TextInput
                  placeholder="Additional requirements"
                  value={additionalRequirements}
                  onChangeText={setAdditionalRequirements}
                  style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
                  multiline
                  testID="wholesale-quote-requirements"
                />
                <Pressable
                  style={[styles.cta, quoting && { opacity: 0.7 }]}
                  onPress={() => void onRequestQuote()}
                  disabled={quoting}
                  testID="wholesale-submit-quote-request"
                >
                  {quoting ? (
                    <ActivityIndicator color={T.white} />
                  ) : (
                    <Text style={styles.ctaText}>Send quotation request</Text>
                  )}
                </Pressable>
              </View>
            ) : null}

            <Pressable
              style={styles.cta}
              onPress={() => setShowQuoteForm((v) => !v)}
              testID="wholesale-request-quote"
            >
              <Text style={styles.ctaText}>Request Quote</Text>
            </Pressable>

            <Pressable
              style={[styles.messageCta, chatting && { opacity: 0.7 }]}
              onPress={() => void onChat()}
              disabled={chatting}
              testID="wholesale-chat-seller"
            >
              {chatting ? (
                <ActivityIndicator color={T.white} />
              ) : (
                <>
                  <Feather name="message-circle" size={18} color={T.white} />
                  <Text style={styles.messageCtaText}>Message Supplier</Text>
                </>
              )}
            </Pressable>

            <View style={styles.secondaryRow}>
              <Pressable testID="auto-id-13f05f9a" style={styles.secondaryBtn} onPress={() => void onCompare()}>
                <Text style={styles.secondaryText}>Compare</Text>
              </Pressable>
              <Pressable
                testID="auto-id-584ef838"
                style={styles.secondaryBtn}
                onPress={() => router.push(`/wholesale/stores/${product.sellerId}`)}
              >
                <Text style={styles.secondaryText}>Wholesale store</Text>
              </Pressable>
            </View>

            {user?.id !== product.sellerId ? (
              <View style={styles.secondaryRow}>
                <Pressable
                  testID="wholesale-report-seller"
                  style={styles.secondaryBtn}
                  onPress={onReportSeller}
                >
                  <Text style={styles.secondaryText}>Report</Text>
                </Pressable>
                <Pressable
                  testID="wholesale-block-seller"
                  style={styles.secondaryBtn}
                  onPress={onBlockSeller}
                >
                  <Text style={styles.secondaryText}>Block</Text>
                </Pressable>
              </View>
            ) : null}

            {(product.warehouseName || product.warehouse) ? (
              <Text style={styles.depot}>
                Depot: {product.warehouse?.name || product.warehouseName}
                {product.warehouse?.city || product.warehouseCity
                  ? ` · ${product.warehouse?.city || product.warehouseCity}`
                  : ""}
                {product.warehouse?.country || product.country
                  ? ` · ${product.warehouse?.country || product.country}`
                  : ""}
              </Text>
            ) : null}
            {product.tiers?.length ? (
              <View style={styles.tierBox}>
                <Text style={styles.descLabel}>Volume pricing</Text>
                {product.tiers.map((tier) => {
                  const active =
                    qty >= tier.minQuantity
                    && (tier.maxQuantity == null || qty <= tier.maxQuantity);
                  return (
                    <View
                      key={tier.id ?? `${tier.minQuantity}-${tier.unitPrice}`}
                      style={[styles.tierRow, active && styles.tierRowActive]}
                    >
                      <Text style={[styles.tierQty, active && styles.tierTextActive]}>
                        {tier.minQuantity}
                        {tier.maxQuantity != null ? `–${tier.maxQuantity}` : "+"}
                      </Text>
                      <Text style={[styles.tierPrice, active && styles.tierTextActive]}>
                        {formatMoney(tier.unitPrice, product.currency)} / {pack}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
            {product.description ? (
              <>
                <Text style={styles.descLabel}>Description</Text>
                <Text style={styles.desc}>{product.description}</Text>
              </>
            ) : null}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  gallery: { width: "100%", backgroundColor: "#111", overflow: "hidden" },
  hero: { width: "100%", height: 320, backgroundColor: "#111" },
  heroEmpty: { alignItems: "center", justifyContent: "center" },
  photoBadge: {
    position: "absolute",
    left: 12,
    bottom: 12,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  photoBadgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  thumbRow: { flexDirection: "row", gap: 8, marginTop: 8, paddingHorizontal: 2 },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: T.mint, borderWidth: 2, borderColor: "transparent" },
  thumbOn: { borderColor: T.accent },
  videoThumb: { backgroundColor: "#111", alignItems: "center", justifyContent: "center" },
  preview: { flex: 1, backgroundColor: "#000", justifyContent: "center" },
  previewClose: { position: "absolute", top: 52, right: 16, zIndex: 2, padding: 8 },
  previewCount: { position: "absolute", bottom: 36, alignSelf: "center", color: "#fff", fontWeight: "700" },
  badge: {
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: T.mint,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: "800", color: T.forest, letterSpacing: 0.4 },
  title: { marginTop: 8, fontSize: 22, fontWeight: "800", color: T.ink },
  price: { marginTop: 6, fontSize: 20, fontWeight: "800", color: T.forest },
  metaLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  stockOk: { fontSize: 12, fontWeight: "700", color: T.forest },
  sellerRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 10,
  },
  sellerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: T.mint },
  sellerName: { fontSize: 14, fontWeight: "800", color: T.ink },
  label: {
    marginTop: 14,
    fontSize: 11,
    fontWeight: "800",
    color: T.muted,
    letterSpacing: 0.5,
  },
  secondaryRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 10,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  secondaryText: { color: T.accent, fontWeight: "800", fontSize: 13 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
  qtyBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnDisabled: { opacity: 0.35 },
  qty: { fontSize: 18, fontWeight: "800", color: T.ink, minWidth: 28, textAlign: "center" },
  meta: { fontSize: 12, color: T.muted, marginTop: 4 },
  total: { marginTop: 10, fontSize: 16, fontWeight: "800", color: T.ink },
  hint: { marginTop: 4, fontSize: 12, color: T.muted },
  cta: {
    marginTop: 16,
    alignSelf: "stretch",
    backgroundColor: T.accent,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaText: { color: T.white, fontSize: 14, fontWeight: "800" },
  messageCta: {
    marginTop: 10,
    alignSelf: "stretch",
    backgroundColor: T.forest,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  messageCtaText: { color: T.white, fontSize: 14, fontWeight: "800" },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: T.white,
    color: T.ink,
    fontSize: 14,
  },
  depot: { marginTop: 12, fontSize: 13, color: T.muted },
  descLabel: { marginTop: 18, fontSize: 14, fontWeight: "800", color: T.ink },
  desc: { marginTop: 6, fontSize: 14, color: T.muted, lineHeight: 20 },
  tierBox: {
    marginTop: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    overflow: "hidden",
  },
  tierRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
  },
  tierRowActive: { backgroundColor: T.mint },
  tierQty: { fontSize: 13, fontWeight: "700", color: T.ink },
  tierPrice: { fontSize: 13, fontWeight: "800", color: T.forest },
  tierTextActive: { color: T.forest },
});
