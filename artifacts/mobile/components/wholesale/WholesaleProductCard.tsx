import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { memo, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  addFavorite,
  formatMoney,
  priceForQty,
  removeFavorite,
  startWholesaleChat,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import {
  formatWholesaleMoney,
  WHOLESALE_UI,
  wholesaleUnitLabel,
} from "@/lib/wholesaleHomeLayout";
import { WHOLESALE_COLORS, wholesaleTheme as T } from "@/lib/wholesaleTheme";

function reachableTierPrices(product: WholesaleProduct): number[] {
  const moq = Math.max(1, Number(product.minOrderQty) || 1);
  const step = Math.max(1, Number(product.quantityIncrement) || 1);
  const stock = product.stockQuantity == null ? Number.POSITIVE_INFINITY : Number(product.stockQuantity);
  const prices = [Number(product.unitPrice)];
  for (const tier of product.tiers || []) {
    const minQ = Number(tier.minQuantity);
    const maxQ = tier.maxQuantity == null ? null : Number(tier.maxQuantity);
    if (!Number.isFinite(minQ) || minQ < 1) continue;
    // Skip tiers that can never be purchased under MOQ / increment / stock.
    const start = Math.max(moq, minQ);
    const aligned = start + ((step - ((start - moq) % step)) % step);
    if (aligned > stock) continue;
    if (maxQ != null && aligned > maxQ) continue;
    if (Number.isFinite(tier.unitPrice) && tier.unitPrice > 0) prices.push(Number(tier.unitPrice));
  }
  return prices.filter((n) => Number.isFinite(n) && n > 0);
}

export function WholesaleProductCard({
  product,
  width,
  compact = false,
  layout,
  favoritedInitially = false,
}: {
  product: WholesaleProduct;
  width: number;
  compact?: boolean;
  layout?: "home";
  favoritedInitially?: boolean;
}) {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [favorited, setFavorited] = useState(favoritedInitially);
  const [busy, setBusy] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const home = layout === "home";
  useEffect(() => {
    setFavorited(favoritedInitially);
  }, [favoritedInitially, product.id]);
  const img = imageFailed ? undefined : product.images?.[0];
  const place = [product.warehouseCity || product.city, product.country].filter(Boolean).join(", ");
  const location = product.country || product.warehouseCity || product.city || "";
  const supplier = product.sellerName || "Supplier";
  const verified =
    product.warehouse?.verificationStatus === "verified"
    || Boolean((product as { sellerVerified?: boolean }).sellerVerified);

  const moq = Number(product.minOrderQty);
  const moqUnit = wholesaleUnitLabel(product.wholesaleUnitType, t, product.minOrderQty) || product.wholesaleUnitType;
  const unit = wholesaleUnitLabel(product.wholesaleUnitType, t, 1) || product.wholesaleUnitType;
  const money = home ? formatWholesaleMoney : formatMoney;
  const tierPrices = useMemo(() => reachableTierPrices(product), [product]);
  const minTier = Math.min(...tierPrices, product.unitPrice);
  const maxTier = Math.max(...tierPrices, product.unitPrice);
  // Single-price labels use priceForQty at MOQ so the displayed unit matches checkout.
  const effectiveUnitPrice = priceForQty(
    product,
    Number.isFinite(moq) && moq > 0 ? moq : 1,
  );
  const priceLabel =
    minTier !== maxTier
      ? `${money(minTier, product.currency)} – ${money(maxTier, product.currency)}`
      : money(effectiveUnitPrice, product.currency);
  const hasMoq = Number.isFinite(product.minOrderQty) && product.minOrderQty > 0;

  const onFavorite = async () => {
    if (!token) {
      router.push("/login" as any);
      return;
    }
    try {
      if (favorited) {
        await removeFavorite(product.id, { token });
        setFavorited(false);
      } else {
        await addFavorite(product.id, { token });
        setFavorited(true);
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update favorite");
    }
  };

  const onContact = async () => {
    if (!token) {
      router.push("/login" as any);
      return;
    }
    if (user?.id === product.sellerId) {
      Alert.alert("That's your listing", "Open Seller Center to edit this product.");
      return;
    }
    setBusy(true);
    try {
      const conv = await startWholesaleChat(
        {
          sellerId: product.sellerId,
          productId: product.id,
          productTitle: product.title,
          qty: Math.max(1, product.minOrderQty || 1),
        },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not start chat");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      style={[styles.card, { width }]}
      onPress={() => router.push(`/wholesale/products/${product.id}`)}
      testID={`wholesale-product-${product.id}`}
    >
      <View style={styles.thumbWrap}>
        {img ? (
          <Image
            source={{ uri: img }}
            style={styles.productImage}
            contentFit="contain"
            transition={150}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={[styles.productImage, styles.thumbEmpty]}>
            <Feather name="package" size={28} color={WHOLESALE_COLORS.primary} />
          </View>
        )}
        {product.videos?.length ? (
          <View style={styles.videoBadge}>
            <Feather name="play" size={11} color="#fff" />
          </View>
        ) : null}
        <Pressable
          style={styles.favoriteButton}
          onPress={() => void onFavorite()}
          hitSlop={10}
          accessibilityLabel="Favorite"
          testID={`wholesale-fav-${product.id}`}
        >
          <Feather name="heart" size={14} color={favorited ? T.danger : T.muted} />
        </Pressable>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.productTitle} numberOfLines={2}>
          {product.title}
        </Text>
        {product.reviewStatus === "under_review" ? (
          <Text style={styles.meta}>{t("wholesale_underReview") || "Under review"}</Text>
        ) : null}
        <Text style={styles.productPrice}>
          {priceLabel}
          {!home ? <Text style={styles.unit}> / {unit}</Text> : null}
        </Text>
        {hasMoq ? (
          <Text style={styles.minimumOrder} numberOfLines={1}>
            {t("wholesale.home.minimumOrder") || t("wholesale_minOrder") || "Min."} {product.minOrderQty} {moqUnit}
          </Text>
        ) : null}
        {home ? (
          <>
            {supplier ? (
              <Pressable
                onPress={() => router.push(`/wholesale/stores/${product.sellerId}` as any)}
                hitSlop={4}
              >
                <Text style={styles.supplierName} numberOfLines={1}>
                  {supplier}
                  {verified ? " ✓" : ""}
                </Text>
              </Pressable>
            ) : null}
            {location ? (
              <Text style={styles.supplierLocation} numberOfLines={1}>{location}</Text>
            ) : null}
          </>
        ) : compact ? (
          <View style={{ height: 8 }} />
        ) : (
          <>
            <View style={styles.metaRow}>
              <Feather name="user" size={11} color={T.muted} />
              <Text style={styles.meta} numberOfLines={1}>{supplier}</Text>
              {verified ? (
                <View style={styles.verified}>
                  <Feather name="check" size={9} color={T.white} />
                </View>
              ) : null}
            </View>
            {place ? (
              <View style={styles.metaRow}>
                <Feather name="map-pin" size={11} color={T.muted} />
                <Text style={styles.meta} numberOfLines={1}>
                  {t("wholesale_depot") || "Depot"}: {place}
                </Text>
              </View>
            ) : null}
            <Pressable
              style={styles.contact}
              onPress={() => void onContact()}
              disabled={busy}
              testID={`wholesale-contact-${product.id}`}
            >
              <Feather name="message-circle" size={13} color={WHOLESALE_COLORS.primary} />
              <Text style={styles.contactText} numberOfLines={1}>
                {t("wholesale_contactSupplier") || "Contact Supplier"}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </Pressable>
  );
}

export const MemoWholesaleProductCard = memo(WholesaleProductCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: WHOLESALE_COLORS.white,
    borderRadius: WHOLESALE_UI.cardRadius,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    flexShrink: 0,
  },
  thumbWrap: { position: "relative" },
  productImage: {
    width: "100%",
    aspectRatio: WHOLESALE_UI.imageAspectRatio,
    backgroundColor: WHOLESALE_COLORS.softBackground,
  },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  videoBadge: {
    position: "absolute",
    left: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  favoriteButton: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: WHOLESALE_COLORS.white,
    justifyContent: "center",
    alignItems: "center",
  },
  cardBody: {
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 5,
  },
  productTitle: {
    fontSize: WHOLESALE_UI.titleFontSize,
    lineHeight: 19,
    fontWeight: "600",
    color: WHOLESALE_COLORS.text,
  },
  productPrice: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "800",
    color: WHOLESALE_COLORS.primary,
  },
  unit: { fontSize: 11, fontWeight: "600", color: WHOLESALE_COLORS.secondaryText },
  minimumOrder: {
    fontSize: WHOLESALE_UI.metadataFontSize,
    lineHeight: 18,
    fontWeight: "500",
    color: "#475467",
  },
  supplierName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#344054",
  },
  supplierLocation: {
    fontSize: 12,
    color: WHOLESALE_COLORS.secondaryText,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  meta: { flex: 1, fontSize: 11, color: T.muted, fontWeight: "500" },
  verified: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: T.verified,
    alignItems: "center",
    justifyContent: "center",
  },
  contact: {
    marginTop: 8,
    height: 36,
    borderRadius: 10,
    backgroundColor: WHOLESALE_COLORS.mint,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  contactText: { fontSize: 11, fontWeight: "800", color: WHOLESALE_COLORS.primary },
});
