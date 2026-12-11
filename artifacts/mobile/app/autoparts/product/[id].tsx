import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { addAutopartsCartItem } from "@/lib/autopartsCart";
import { blockUser } from "@/lib/engagementApi";
import {
  createAutopartsOrder,
  fetchAutopartsListing,
  fetchAutopartsListingFitment,
  formatAutopartsMoney,
  payAutopartsOrder,
  startAutopartsChat,
  verifyAutopartsOrderPayment,
  type AutopartsListing,
  type AutopartsListingFitment,
} from "@/lib/autopartsApi";
import { presentAutopartsPayment } from "@/lib/autopartsStripePay";
import { captureAutopartsPageForChat } from "@/lib/autopartsNavContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { reportListing } from "@/lib/videosApi";

const GALLERY_W = Dimensions.get("window").width - 28;

function fitmentLabel(row: AutopartsListingFitment): string {
  const year =
    row.year != null
      ? String(row.year)
      : row.yearFrom != null || row.yearTo != null
        ? `${row.yearFrom ?? "…"}–${row.yearTo ?? "…"}`
        : "";
  return [row.make, row.model, year, row.engine, row.trim].filter(Boolean).join(" ");
}

export default function AutopartsProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browseCountry = user?.country || marketCountry || undefined;
  const router = useRouter();
  const [item, setItem] = useState<AutopartsListing | null>(null);
  const [fitment, setFitment] = useState<AutopartsListingFitment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);
  const [buying, setBuying] = useState(false);
  const [fulfillmentMode, setFulfillmentMode] = useState<"pickup" | "delivery">("pickup");
  const [shipAddress, setShipAddress] = useState("");
  const [shipCity, setShipCity] = useState("");
  const [shipPhone, setShipPhone] = useState("");
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [cartNote, setCartNote] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchAutopartsListing(id, { token, country: browseCountry }),
      fetchAutopartsListingFitment(id, { token }).catch(() => ({ fitment: [] as AutopartsListingFitment[] })),
    ])
      .then(([listing, fit]) => {
        if (cancelled) return;
        setItem(listing);
        setFitment(fit.fitment || []);
        setError(null);
        setGalleryIndex(0);
      })
      .catch((e) => {
        if (cancelled) return;
        setItem(null);
        setError(e?.message || "Error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, token, browseCountry]);

  const images = useMemo(() => {
    const urls = (item?.imageUrls || []).filter(Boolean) as string[];
    if (urls.length) return urls;
    return item?.imageUrl ? [item.imageUrl] : [];
  }, [item]);

  const sellerId = item?.store?.ownerId;
  const isOwn = !!(sellerId && user && Number(user.id) === Number(sellerId));

  const onMessageSeller = async () => {
    if (!item || chatting) return;
    if (!token || !user) {
      router.push("/auth/login" as any);
      return;
    }
    if (isOwn) {
      setError(t("autoparts_ownListing") || "That's your listing.");
      return;
    }
    setChatting(true);
    setError(null);
    try {
      await captureAutopartsPageForChat(`/autoparts/product/${item.id}`, {
        listingId: item.id,
      });
      const conv = await startAutopartsChat(
        { listingId: item.id, sellerId: sellerId || undefined },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      setError(e?.message || t("autoparts_chatFailed") || "Could not start chat");
    } finally {
      setChatting(false);
    }
  };

  const onBuy = async () => {
    if (!item || isOwn || buying) return;
    if (!requireAuth() || !token) return;
    if (fulfillmentMode === "delivery") {
      const address = shipAddress.trim();
      const city = shipCity.trim() || String(user?.city || "").trim();
      if (!address || !city) {
        setError(
          t("autoparts_deliveryAddressRequired") ||
            "Enter delivery address and city (Haiti = Livrezon; other countries = carrier tracking).",
        );
        return;
      }
    }
    setBuying(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        listingId: item.id,
        quantity,
        fulfillmentMode,
      };
      if (fulfillmentMode === "delivery") {
        body.shippingAddress = shipAddress.trim();
        body.shippingCity = shipCity.trim() || user?.city || "";
        body.shippingName = user?.name || undefined;
        body.shippingPhone = shipPhone.trim() || (user as any)?.phone || undefined;
      }
      const order = await createAutopartsOrder(body, { token });
      const paid = await payAutopartsOrder(order.id, {}, { token });
      const secret = paid.payment?.clientSecret as string | null;
      if (secret) {
        const result = await presentAutopartsPayment({
          clientSecret: secret,
          orderId: order.id,
          token,
          country: user?.country,
        });
        if (result.status === "completed" || result.status === "pending_verification") {
          await verifyAutopartsOrderPayment(order.id, { token });
        }
      }
      router.push(`/autoparts/order/${order.id}` as any);
    } catch (e: any) {
      setError(e?.message || t("autoparts_checkoutFailed") || "Checkout failed");
    } finally {
      setBuying(false);
    }
  };

  const requireAuth = () => {
    if (token && user) return true;
    router.push("/auth/login" as any);
    return false;
  };

  const onReport = () => {
    if (!item || isOwn) return;
    if (!requireAuth()) return;
    Alert.alert(
      t("autoparts_reportListing") || "Report listing",
      t("autoparts_reportListingBody") || "Report this Auto Parts listing to Flexa moderation?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("autoparts_reportInappropriate") || "Inappropriate",
          onPress: () =>
            void reportListing(item.id, "Inappropriate or abusive content", { token: token! })
              .then(() =>
                Alert.alert(
                  t("autoparts_reportedTitle") || "Reported",
                  t("autoparts_reportedBody") || "Thanks — our team will review this listing.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("autoparts_reportFailed") || "Report failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
        {
          text: t("autoparts_reportScam") || "Scam / fraud",
          style: "destructive",
          onPress: () =>
            void reportListing(item.id, "Suspected scam or fraud", { token: token! })
              .then(() =>
                Alert.alert(
                  t("autoparts_reportedTitle") || "Reported",
                  t("autoparts_reportedBody") || "Thanks — our team will review this listing.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("autoparts_reportFailed") || "Report failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
      ],
    );
  };

  const onBlockSeller = () => {
    if (!sellerId || isOwn) return;
    if (!requireAuth()) return;
    Alert.alert(
      t("autoparts_blockSeller") || "Block seller",
      t("autoparts_blockSellerBody") ||
        "You will no longer see this seller’s listings or messages. Continue?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("autoparts_block") || "Block",
          style: "destructive",
          onPress: () =>
            void blockUser(Number(sellerId), token!)
              .then(() =>
                Alert.alert(
                  t("autoparts_blockedTitle") || "Blocked",
                  t("autoparts_blockedBody") || "Seller blocked.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("autoparts_blockFailed") || "Block failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
      ],
    );
  };

  const onGalleryScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / GALLERY_W);
    if (idx !== galleryIndex && idx >= 0 && idx < images.length) setGalleryIndex(idx);
  };

  return (
    <AutopartsShell title={item?.title || t("autoparts_productDetail") || "Product"}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error && !item ? (
        <Text style={styles.err}>{error || "Not found"}</Text>
      ) : !item ? (
        <Text style={styles.err}>Not found</Text>
      ) : (
        <View>
          {images.length > 0 ? (
            <View style={styles.galleryWrap}>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={onGalleryScroll}
                decelerationRate="fast"
                snapToInterval={GALLERY_W}
              >
                {images.map((uri, i) => (
                  <Image
                    key={`${uri}-${i}`}
                    source={{ uri }}
                    style={[styles.image, { width: GALLERY_W }]}
                    contentFit="cover"
                  />
                ))}
              </ScrollView>
              {images.length > 1 ? (
                <View style={styles.dots}>
                  {images.map((_, i) => (
                    <View key={i} style={[styles.dot, i === galleryIndex && styles.dotActive]} />
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={[styles.image, styles.imageEmpty]}>
              <Feather name="image" size={28} color={T.muted} />
            </View>
          )}

          <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
          {item.brand ? (
            <Text style={styles.meta}>
              {t("autoparts_brand") || "Brand"}: {item.brand}
            </Text>
          ) : null}
          {item.oemNumber ? (
            <Text style={styles.meta}>
              {t("autoparts_oem") || "OEM"} {item.oemNumber}
            </Text>
          ) : null}
          {item.condition ? (
            <Text style={styles.meta}>
              {t("autoparts_condition") || "Condition"}: {item.condition}
            </Text>
          ) : null}
          {item.stockQuantity != null ? (
            <Text style={styles.meta}>
              {t("autoparts_stock") || "Stock"}: {item.stockQuantity}
            </Text>
          ) : null}
          {item.store?.name ? <Text style={styles.meta}>{item.store.name}</Text> : null}
          {item.description ? <Text style={styles.body}>{item.description}</Text> : null}

          <View style={styles.fitmentBox}>
            <Text style={styles.fitmentTitle}>
              {t("autoparts_compatibleVehicles") || "Compatible vehicles"}
            </Text>
            {fitment.length === 0 ? (
              <Text style={styles.fitmentEmpty}>
                {t("autoparts_fitmentNone") ||
                  "No seller-verified fitment published for this part yet. Use My Garage VIN decode or ask the seller for fitment."}
              </Text>
            ) : (
              fitment.slice(0, 12).map((row, i) => (
                <Text key={row.id ?? `${row.make}-${i}`} style={styles.fitmentRow}>
                  {fitmentLabel(row)}
                  {row.status ? ` · ${row.status}` : ""}
                </Text>
              ))
            )}
          </View>

          {item.storeId ? (
            <Pressable
              testID="auto-id-b7b49596"
              onPress={() => router.push(`/autoparts/${item.storeId}` as any)}
            >
              <Text style={styles.link}>{t("autoparts_viewStore") || "View store"} →</Text>
            </Pressable>
          ) : null}

          {error ? <Text style={styles.err}>{error}</Text> : null}

          {!isOwn ? (
            <View style={styles.fulfillRow}>
              <Pressable
                style={[styles.fulfillBtn, fulfillmentMode === "pickup" && styles.fulfillActive]}
                onPress={() => setFulfillmentMode("pickup")}
              >
                <Text style={styles.fulfillText}>{t("autoparts_pickup") || "Pickup"}</Text>
              </Pressable>
              <Pressable
                style={[styles.fulfillBtn, fulfillmentMode === "delivery" && styles.fulfillActive]}
                onPress={() => setFulfillmentMode("delivery")}
              >
                <Text style={styles.fulfillText}>{t("autoparts_delivery") || "Delivery"}</Text>
              </Pressable>
            </View>
          ) : null}

          {!isOwn && fulfillmentMode === "delivery" ? (
            <View style={styles.shipBox}>
              <Text style={styles.shipHint}>
                {t("autoparts_deliveryRuleHint") ||
                  "Haiti: Flexa Livrezon. Other countries: seller ships with a carrier + tracking number."}
              </Text>
              <TextInput
                style={styles.shipInput}
                value={shipAddress}
                onChangeText={setShipAddress}
                placeholder={t("autoparts_deliveryAddress") || "Delivery address"}
                placeholderTextColor={T.muted}
                testID="autoparts-ship-address"
              />
              <TextInput
                style={styles.shipInput}
                value={shipCity}
                onChangeText={setShipCity}
                placeholder={t("autoparts_deliveryCity") || "City"}
                placeholderTextColor={T.muted}
                testID="autoparts-ship-city"
              />
              <TextInput
                style={styles.shipInput}
                value={shipPhone}
                onChangeText={setShipPhone}
                placeholder={t("autoparts_deliveryPhone") || "Phone"}
                placeholderTextColor={T.muted}
                keyboardType="phone-pad"
                testID="autoparts-ship-phone"
              />
            </View>
          ) : null}

          {!isOwn ? (
            <View style={styles.qtyRow}>
              <Pressable
                testID="autoparts-qty-minus"
                style={styles.qtyBtn}
                onPress={() => setQuantity((n) => Math.max(1, n - 1))}
              >
                <Text style={styles.qtyText}>−</Text>
              </Pressable>
              <Text style={styles.qtyValue}>{quantity}</Text>
              <Pressable
                testID="autoparts-qty-plus"
                style={styles.qtyBtn}
                onPress={() =>
                  setQuantity((n) =>
                    Math.min(item.stockQuantity && item.stockQuantity > 0 ? item.stockQuantity : 99, n + 1),
                  )
                }
              >
                <Text style={styles.qtyText}>+</Text>
              </Pressable>
            </View>
          ) : null}

          {!isOwn ? (
            <Pressable
              testID="autoparts-add-cart"
              style={styles.cta}
              onPress={() => {
                void addAutopartsCartItem({
                  listingId: item.id,
                  title: item.title,
                  price: item.price,
                  currency: item.currency,
                  quantity,
                  imageUrl: item.imageUrl,
                  storeId: item.storeId,
                }).then(() => setCartNote(t("autoparts_addedToCart") || "Added to cart"));
              }}
            >
              <Text style={styles.ctaText}>{t("autoparts_addToCart") || "Add to cart"}</Text>
            </Pressable>
          ) : null}
          {cartNote ? <Text style={styles.meta}>{cartNote}</Text> : null}

          {!isOwn ? (
            <Pressable
              style={[styles.cta, styles.ctaSecondary, buying && styles.ctaDisabled]}
              onPress={() => void onBuy()}
              disabled={buying}
              testID="autoparts-buy-now"
            >
              <Text style={styles.ctaSecondaryText}>
                {buying
                  ? t("common_loading") || "…"
                  : t("autoparts_buyNow") || "Buy / Checkout"}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.cta, chatting && styles.ctaDisabled]}
            onPress={onMessageSeller}
            disabled={chatting}
            testID="autoparts-message-seller"
          >
            <Text style={styles.ctaText}>
              {chatting
                ? t("common_loading") || "…"
                : t("listing_messageSeller") || t("messageSeller") || "Message Seller"}
            </Text>
          </Pressable>

          {!isOwn ? (
            <View style={styles.safetyRow}>
              <Pressable testID="autoparts-report-listing" onPress={onReport} hitSlop={8}>
                <Text style={styles.safetyLink}>{t("autoparts_reportListing") || "Report"}</Text>
              </Pressable>
              <Text style={styles.safetyDot}>·</Text>
              <Pressable testID="autoparts-block-seller" onPress={onBlockSeller} hitSlop={8}>
                <Text style={styles.safetyLink}>{t("autoparts_blockSeller") || "Block seller"}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  galleryWrap: { marginBottom: 12 },
  image: {
    height: 220,
    borderRadius: 16,
    backgroundColor: T.blushSoft,
  },
  imageEmpty: { width: "100%", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: T.border },
  dotActive: { backgroundColor: T.greenSoft, width: 14 },
  price: { fontSize: 20, fontWeight: "900", color: T.greenSoft },
  meta: { marginTop: 6, color: T.muted, fontSize: 13 },
  body: { marginTop: 12, color: T.ink, fontSize: 14, lineHeight: 20 },
  fitmentBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
  },
  fitmentTitle: { fontWeight: "800", color: T.ink, marginBottom: 6 },
  fitmentEmpty: { color: T.muted, fontSize: 12, lineHeight: 18 },
  fitmentRow: { color: T.ink, fontSize: 13, marginTop: 4 },
  link: { marginTop: 14, color: T.greenSoft, fontWeight: "800" },
  err: { color: "#B91C1C", marginTop: 10 },
  fulfillRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  fulfillBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    paddingVertical: 10,
    alignItems: "center",
  },
  fulfillActive: { borderColor: T.greenSoft, backgroundColor: "#E8F3EC" },
  fulfillText: { fontWeight: "800", color: T.ink, fontSize: 12 },
  shipBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    gap: 8,
  },
  shipHint: { color: T.muted, fontSize: 11, lineHeight: 16, marginBottom: 2 },
  shipInput: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    fontSize: 14,
    backgroundColor: T.blushSoft,
  },
  cta: {
    marginTop: 12,
    backgroundColor: T.greenSoft,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  ctaSecondary: {
    backgroundColor: T.greenSoft,
  },
  ctaDisabled: { opacity: 0.6 },
  ctaText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  ctaSecondaryText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  qtyBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
  },
  qtyText: { fontSize: 18, fontWeight: "800", color: T.ink },
  qtyValue: { fontSize: 16, fontWeight: "800", color: T.ink, minWidth: 24, textAlign: "center" },
  safetyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 16,
    marginBottom: 8,
  },
  safetyLink: { color: T.muted, fontWeight: "700", fontSize: 13 },
  safetyDot: { color: T.muted },
});
