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
import { ProductSocial } from "./ProductSocial";

function reachableTierPrices(product: WholesaleProduct): number[] {
  const moq = Math.max(1, Number(product.minOrderQty) || 1);
  const step = Math.max(1, Number(product.quantityIncrement) || 1);
  const stock = product.stockQuantity == null ? Number.POSITIVE_INFINITY : Number(product.stockQuantity);
  const prices = [Number(product.unitPrice)];
  for (const tier of product.tiers || []) {
    const minQ = Number(tier.minQuantity);
    const maxQ = tier.maxQuantity == null ? null : Number(tier.maxQuantity);
    if (!Number.isFinite(minQ) || minQ < 1) continue;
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
  isStoreOwner = false,
}: {
  product: WholesaleProduct;
  width: number;
  compact?: boolean;
  layout?: "home" | "store";
  favoritedInitially?: boolean;
  isStoreOwner?: boolean;
}) {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [favorited, setFavorited] = useState(favoritedInitially);
  const [busy, setBusy] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const home = layout === "home";
  const store = layout === "store";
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
  const isOwn = user?.id === product.sellerId || isStoreOwner;

  const moq = Number(product.minOrderQty);
  const moqUnit = wholesaleUnitLabel(product.wholesaleUnitType, t, product.minOrderQty) || product.wholesaleUnitType;
  const unit = wholesaleUnitLabel(product.wholesaleUnitType, t, 1) || product.wholesaleUnitType;
  const money = home || store ? formatWholesaleMoney : formatMoney;
  const tierPrices = useMemo(() => reachableTierPrices(product), [product]);
  const minTier = Math.min(...tierPrices, product.unitPrice);
  const maxTier = Math.max(...tierPrices, product.unitPrice);
  const effectiveUnitPrice = priceForQty(
    product,
    Number.isFinite(moq) && moq > 0 ? moq : 1,
  );
  const priceLabel =
    minTier !== maxTier
      ? `${money(minTier, product.currency)} – ${money(maxTier, product.currency)}`
      : money(effectiveUnitPrice, product.currency);
  const hasMoq = Number.isFinite(product.minOrderQty) && product.minOrderQty > 0;
  const showStock =
    product.stockVisible !== false
    && product.stockQuantity != null
    && Number.isFinite(product.stockQuantity);

  const titleSize = store
    ? width >= 280
      ? 17
      : width >= 180
        ? 15
        : 14
    : WHOLESALE_UI.titleFontSize;
  const priceSize = store
    ? width >= 280
      ? 22
      : width >= 180
        ? 18
        : 17
    : 17;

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

  const goDetails = () => router.push(`/wholesale/products/${product.id}`);
  const goEdit = () =>
    router.push(`/wholesale/seller/products/${product.id}/edit` as any);

  return (
    <Pressable
      style={[
        styles.card,
        store && styles.storeCard,
        { width },
      ]}
      onPress={goDetails}
      testID={`wholesale-product-${product.id}`}
    >
      <View style={[styles.thumbWrap, store && styles.storeThumb]}>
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
          onPress={(e) => {
            e?.stopPropagation?.();
            void onFavorite();
          }}
          hitSlop={10}
          accessibilityLabel="Favorite"
          testID={`wholesale-fav-${product.id}`}
        >
          <Feather name="heart" size={14} color={favorited ? T.danger : T.muted} />
        </Pressable>
      </View>

      <View style={[styles.cardBody, store && styles.storeBody]}>
        <Text
          style={[styles.productTitle, { fontSize: titleSize, lineHeight: titleSize + 5 }]}
          numberOfLines={store ? 3 : 2}
        >
          {product.title}
        </Text>
        {product.reviewStatus === "under_review" ? (
          <Text style={styles.meta}>{t("wholesale_underReview") || "Under review"}</Text>
        ) : null}
        <Text style={[styles.productPrice, { fontSize: priceSize, lineHeight: priceSize + 5 }]}>
          {priceLabel}
          <Text style={styles.unit}> / {unit}</Text>
        </Text>
        {hasMoq ? (
          <Text style={styles.minimumOrder} numberOfLines={2}>
            {lang === "fr" ? "Minimum de commande :" : t("wholesale_socialMinOrder") || t("wholesale_minOrder") || "Min."}{" "}
            {product.minOrderQty} {moqUnit}
          </Text>
        ) : null}
        {store && showStock ? (
          <Text style={styles.stockLine} numberOfLines={1}>
            {product.stockQuantity} {lang === "fr" ? "en stock" : t("wholesale_socialInStock") || t("wholesale_inStock") || "In stock"}
          </Text>
        ) : null}

        {store ? (
          <>
            <ProductSocial
              productId={product.id}
              productTitle={product.title}
              compact
            />
            <View style={styles.storeActions}>
              <Pressable
                style={styles.detailsBtn}
                accessibilityLabel={t("wholesale_socialViewDetails") || "View details"}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  goDetails();
                }}
                testID={`wholesale-store-details-${product.id}`}
              >
                {width < 220 ? (
                  <Feather name="arrow-right" size={19} color={WHOLESALE_COLORS.primary} />
                ) : (
                  <Text style={styles.detailsText}>
                    {t("wholesale_socialViewDetails") || "View details"} →
                  </Text>
                )}
              </Pressable>
              {isOwn ? (
                <Pressable
                  style={styles.iconAction}
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    goEdit();
                  }}
                  testID={`wholesale-store-edit-${product.id}`}
                  accessibilityLabel={t("wholesale_editProduct") || "Edit"}
                >
                  <Feather name="edit-2" size={18} color={WHOLESALE_COLORS.primary} />
                </Pressable>
              ) : (
                <Pressable
                  style={styles.iconAction}
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    void onContact();
                  }}
                  disabled={busy}
                  testID={`wholesale-contact-${product.id}`}
                  accessibilityLabel={t("wholesale_socialContact") || "Contact"}
                >
                  <Feather name="message-circle" size={18} color={WHOLESALE_COLORS.primary} />
                </Pressable>
              )}
            </View>
          </>
        ) : home ? (
          <>
            {supplier ? (
              <Pressable
                onPress={(e) => {
                  e?.stopPropagation?.();
                  router.push(`/wholesale/stores/${product.sellerId}` as any);
                }}
                accessibilityRole="link"
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={styles.supplierName} numberOfLines={1}>
                  {supplier}
                  {verified ? " ✓" : ""}
                </Text>
                <Text style={styles.storeLink}>
                  {lang === "fr" ? "Voir la boutique" : t("wholesale_store") || "Wholesale store"} →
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
            {!isOwn ? (
              <Pressable
                style={styles.contact}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  void onContact();
                }}
                disabled={busy}
                testID={`wholesale-contact-${product.id}`}
              >
                <Feather name="message-circle" size={13} color={WHOLESALE_COLORS.primary} />
                <Text style={styles.contactText} numberOfLines={1}>
                  {t("wholesale_contactSupplier") || "Contact Supplier"}
                </Text>
              </Pressable>
            ) : null}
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
  storeCard: {
    borderRadius: 18,
    shadowColor: "#101828",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  thumbWrap: { position: "relative" },
  storeThumb: { backgroundColor: WHOLESALE_COLORS.white },
  productImage: {
    width: "100%",
    aspectRatio: WHOLESALE_UI.imageAspectRatio,
    backgroundColor: WHOLESALE_COLORS.white,
  },
  thumbEmpty: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: WHOLESALE_COLORS.softBackground,
  },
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
  storeBody: {
    paddingHorizontal: 9,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 6,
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
    color: WHOLESALE_COLORS.primaryDark,
  },
  unit: { fontSize: 12, fontWeight: "600", color: WHOLESALE_COLORS.secondaryText },
  minimumOrder: {
    fontSize: WHOLESALE_UI.metadataFontSize,
    lineHeight: 18,
    fontWeight: "500",
    color: "#475467",
  },
  stockLine: {
    fontSize: 13,
    fontWeight: "600",
    color: WHOLESALE_COLORS.primary,
  },
  storeActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  detailsBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: WHOLESALE_COLORS.mint,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  detailsText: {
    fontSize: 13,
    fontWeight: "800",
    color: WHOLESALE_COLORS.primary,
  },
  iconAction: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    backgroundColor: WHOLESALE_COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  storeLink: { fontSize: 12, fontWeight: "700", color: WHOLESALE_COLORS.primary },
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
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: WHOLESALE_COLORS.mint,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
  },
  contactText: { fontSize: 11, fontWeight: "800", color: WHOLESALE_COLORS.primary },
});
