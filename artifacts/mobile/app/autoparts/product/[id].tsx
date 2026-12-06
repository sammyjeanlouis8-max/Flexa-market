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
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import { blockUser } from "@/lib/engagementApi";
import {
  fetchAutopartsListing,
  fetchAutopartsListingFitment,
  formatAutopartsMoney,
  startAutopartsChat,
  type AutopartsListing,
  type AutopartsListingFitment,
} from "@/lib/autopartsApi";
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
  const { addItem, isInCart } = useCart();
  const router = useRouter();
  const [item, setItem] = useState<AutopartsListing | null>(null);
  const [fitment, setFitment] = useState<AutopartsListingFitment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [addedFlash, setAddedFlash] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchAutopartsListing(id, { token, country: user?.country ?? undefined }),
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
  }, [id, token, user?.country]);

  const images = useMemo(() => {
    const urls = (item?.imageUrls || []).filter(Boolean) as string[];
    if (urls.length) return urls;
    return item?.imageUrl ? [item.imageUrl] : [];
  }, [item]);

  const sellerId = item?.store?.ownerId;
  const isOwn = !!(sellerId && user && Number(user.id) === Number(sellerId));
  const inCart = item ? isInCart(item.id) : false;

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

  const onAddToCart = () => {
    if (!item || isOwn) return;
    if (!sellerId) {
      Alert.alert(
        t("autoparts_cartUnavailableTitle") || "Cart",
        t("autoparts_cartUnavailableBody") || "Seller information is missing for this product.",
      );
      return;
    }
    addItem({
      listingId: item.id,
      title: item.title,
      price: item.price,
      currency: item.currency || "USD",
      image: images[0] || null,
      country: item.store?.country || user?.country || null,
      city: item.store?.city || null,
      sellerId: Number(sellerId),
      quantity: 1,
    });
    setAddedFlash(true);
    setTimeout(() => setAddedFlash(false), 1600);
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
                  "No seller-verified fitment published for this part yet. VIN decode awaits the next native build."}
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
            <Pressable
              style={[styles.cta, styles.ctaSecondary, (inCart || addedFlash) && styles.ctaDone]}
              onPress={onAddToCart}
              testID="autoparts-add-to-cart"
            >
              <Text style={styles.ctaSecondaryText}>
                {addedFlash || inCart
                  ? t("autoparts_inCart") || "In cart"
                  : t("autoparts_addToCart") || "Add to cart"}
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
  cta: {
    marginTop: 12,
    backgroundColor: T.greenSoft,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  ctaSecondary: {
    backgroundColor: T.white,
    borderWidth: 1.5,
    borderColor: T.greenSoft,
  },
  ctaDone: { borderColor: T.accent, backgroundColor: "rgba(40,122,85,0.08)" },
  ctaDisabled: { opacity: 0.6 },
  ctaText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  ctaSecondaryText: { color: T.greenSoft, fontWeight: "800", fontSize: 15 },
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
