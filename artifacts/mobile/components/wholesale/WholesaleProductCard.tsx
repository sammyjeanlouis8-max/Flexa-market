import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { memo, useEffect, useState } from "react";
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
  wholesaleMinimumOrderValue,
  wholesaleUnitLabel,
} from "@/lib/wholesaleHomeLayout";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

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
  const supplier = product.sellerName || "Supplier";
  const verified =
    product.warehouse?.verificationStatus === "verified"
    || Boolean((product as { sellerVerified?: boolean }).sellerVerified);
  const stockVisible = product.stockVisible !== false;
  const stock = product.stockQuantity;
  let stockLabel: string | null = null;
  if (stockVisible && stock != null && stock > 0) {
    stockLabel = `${t("wholesale_stock") || "Stock"} ${stock}+`;
  }
  const tierPrices = (product.tiers || [])
    .map((tier) => Number(tier.unitPrice))
    .filter((n) => Number.isFinite(n) && n > 0);
  const minTier = tierPrices.length ? Math.min(...tierPrices, product.unitPrice) : product.unitPrice;
  const maxTier = tierPrices.length ? Math.max(...tierPrices, product.unitPrice) : product.unitPrice;
  const money = home ? formatWholesaleMoney : formatMoney;
  const priceLabel =
    compact && !home && minTier !== maxTier
      ? `${money(minTier, product.currency)} – ${money(maxTier, product.currency)}`
      : money(product.unitPrice, product.currency);
  const unit = wholesaleUnitLabel(product.wholesaleUnitType, t, 1) || product.wholesaleUnitType;
  const moqUnit = wholesaleUnitLabel(product.wholesaleUnitType, t, product.minOrderQty) || product.wholesaleUnitType;
  const moq = Number(product.minOrderQty);
  const effectiveUnitPrice = priceForQty(product, moq);
  const minValue = wholesaleMinimumOrderValue(effectiveUnitPrice, moq);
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
            style={[styles.thumb, compact && !home && { aspectRatio: 1.42 }, home && styles.thumbHome]}
            contentFit={home ? "contain" : "cover"}
            transition={150}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={[styles.thumb, compact && !home && { aspectRatio: 1.42 }, home && styles.thumbHome, styles.thumbEmpty]}>
            <Feather name="package" size={28} color={T.accent} />
          </View>
        )}
        {product.videos?.length ? (
          <View style={styles.videoBadge}>
            <Feather name="play" size={11} color="#fff" />
          </View>
        ) : null}
        {!compact ? (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{(t("wholesale_bulkBadge") || "Wholesale").toUpperCase()}</Text>
          </View>
        ) : null}
        <Pressable
          style={styles.fav}
          onPress={() => void onFavorite()}
          hitSlop={8}
          accessibilityLabel="Favorite"
          testID={`wholesale-fav-${product.id}`}
        >
          <Feather name="heart" size={14} color={favorited ? T.danger : T.muted} />
        </Pressable>
      </View>
      <Text style={[styles.title, compact && !home && styles.titleCompact, home && styles.titleHome]} numberOfLines={2}>
        {product.title}
      </Text>
      {product.reviewStatus === "under_review" ? (
        <Text style={styles.meta}>{t("wholesale_underReview") || "Under review"}</Text>
      ) : null}
      <Text style={[styles.price, home && styles.priceHome]}>
        {priceLabel}
        <Text style={styles.unit}> / {unit}</Text>
      </Text>
      {hasMoq ? (
        <Text style={[styles.meta, styles.metaBlock]} numberOfLines={2}>
          {t("wholesale.home.minimumOrder") || t("wholesale_minOrder") || "Min. order"} {product.minOrderQty} {moqUnit}
        </Text>
      ) : null}
      {home && minValue != null ? (
        <Text style={[styles.meta, styles.metaBlock]} numberOfLines={2}>
          {t("wholesale.home.minimumOrderValue") || "Min. order value"} {formatWholesaleMoney(minValue, product.currency)}
        </Text>
      ) : null}
      {home && stockLabel ? (
        <Text style={[styles.meta, styles.metaBlock]} numberOfLines={1}>{stockLabel}</Text>
      ) : null}
      {home && supplier ? (
        <Text style={[styles.meta, styles.metaBlock]} numberOfLines={1}>{supplier}</Text>
      ) : null}
      {home && (product.warehouseCity || product.city) ? (
        <Text style={[styles.meta, styles.metaBlock]} numberOfLines={1}>
          {product.warehouseCity || product.city}
        </Text>
      ) : null}
      {compact && !home ? (
        <View style={{ height: 10 }} />
      ) : home ? (
        <View style={{ height: 8 }} />
      ) : (
        <>
          <View style={styles.metaRow}>
            <Feather name="user" size={11} color={T.muted} />
            <Text style={styles.meta} numberOfLines={1}>
              {supplier}
            </Text>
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
            <Feather name="message-circle" size={13} color={T.forest} />
            <Text style={styles.contactText} numberOfLines={1}>
              {t("wholesale_contactSupplier") || "Contact Supplier"}
            </Text>
          </Pressable>
        </>
      )}
    </Pressable>
  );
}

export const MemoWholesaleProductCard = memo(WholesaleProductCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: WHOLESALE_UI.cardRadius,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingBottom: 10,
  },
  thumbWrap: { position: "relative" },
  thumb: { width: "100%", aspectRatio: 1.05, backgroundColor: T.mint },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  tag: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: T.forest,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: { color: T.white, fontSize: 9, fontWeight: "800" },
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
  fav: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { paddingHorizontal: 10, paddingTop: 8, fontSize: 13, fontWeight: "800", color: T.ink, minHeight: 36 },
  titleCompact: { paddingHorizontal: 6, paddingTop: 6, fontSize: 11, minHeight: 30 },
  price: { paddingHorizontal: 10, marginTop: 4, fontSize: 14, fontWeight: "800", color: T.ink },
  unit: { fontSize: 11, fontWeight: "600", color: T.muted },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    marginTop: 3,
  },
  meta: { flex: 1, fontSize: 11, color: T.muted, fontWeight: "500" },
  metaBlock: { paddingHorizontal: 8, marginTop: 3, flex: 0, fontSize: WHOLESALE_UI.metadataFontSize },
  thumbHome: { width: "100%", aspectRatio: WHOLESALE_UI.imageAspectRatio, backgroundColor: "#F5F5F5" },
  titleHome: { paddingHorizontal: 8, paddingTop: 8, fontSize: WHOLESALE_UI.titleFontSize, minHeight: 0 },
  priceHome: { paddingHorizontal: 8, marginTop: 4, fontSize: WHOLESALE_UI.priceFontSize, fontWeight: "800", color: T.ink },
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
    marginHorizontal: 10,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.mint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  contactText: { fontSize: 11, fontWeight: "800", color: T.forest },
});
