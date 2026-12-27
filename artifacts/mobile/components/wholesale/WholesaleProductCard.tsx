import { catalogText } from "../../../../lib/wholesale/catalog";
import { countryFlag, WAREHOUSE_COUNTRY_ISO } from "@/lib/warehouseCountries";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { memo, useEffect, useMemo, useRef, useState } from "react";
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
  wholesaleStockState,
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
  const copy = catalogText(lang);
  const { token, user } = useAuth();
  const router = useRouter();
  const [favorited, setFavorited] = useState(favoritedInitially);
  const [busy, setBusy] = useState(false);
  const favoritePending = useRef(false);
  const [imageFailed, setImageFailed] = useState(false);
  const home = layout === "home";
  const store = layout === "store";
  useEffect(() => {
    setFavorited(favoritedInitially);
  }, [favoritedInitially, product.id]);
  useEffect(() => {
    setImageFailed(false);
  }, [product.id, product.images?.[0]]);
  const img = imageFailed ? undefined : product.images?.[0];
  const place = [product.warehouseCity || product.city, product.country].filter(Boolean).join(", ");
  const location = product.country || product.warehouseCity || product.city || "";
  const countryCode = WAREHOUSE_COUNTRY_ISO[product.country || ""]
    || (/^[a-z]{2}$/i.test(product.country || "") ? product.country?.toUpperCase() : undefined);
  const supplier = product.sellerName || t("wholesale_supplier");
  const verified =
    product.warehouse?.verificationStatus === "verified"
    || Boolean((product as { sellerVerified?: boolean }).sellerVerified);
  const isOwn = product.viewerIsOwner === true ||
    (user?.id != null && Number(user.id) === Number(product.sellerId)) || !!isStoreOwner;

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
  const priceLabel = home ? money(effectiveUnitPrice, product.currency) :
    minTier !== maxTier
      ? `${money(minTier, product.currency)} – ${money(maxTier, product.currency)}`
      : money(effectiveUnitPrice, product.currency);
  const hasMoq = Number.isFinite(product.minOrderQty) && product.minOrderQty > 0;
  const stockState = wholesaleStockState(product.stockQuantity, product.minOrderQty, product.stockVisible);
  const titleSize = home ? (width >= 190 ? 15 : 13) : store
    ? width >= 280
      ? 17
      : width >= 180
        ? 15
        : 14
    : WHOLESALE_UI.titleFontSize;
  const priceSize = home ? (width >= 190 ? 20 : 17) : store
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
    if (favoritePending.current) return;
    favoritePending.current = true;
    try {
      if (favorited) {
        await removeFavorite(product.id, { token });
        setFavorited(false);
      } else {
        await addFavorite(product.id, { token });
        setFavorited(true);
      }
    } catch (e: any) {
      Alert.alert(t("wholesale_titleFavorites"), t("wholesale_saveFailed"));
    } finally {
      favoritePending.current = false;
    }
  };

  const onContact = async () => {
    if (!token) {
      router.push("/login" as any);
      return;
    }
    if (user?.id != null && Number(user.id) === Number(product.sellerId)) {
      goEdit();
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
        home && styles.homeCard,
        store && styles.storeCard,
        { width },
      ]}
      onPress={goDetails}
      testID={`wholesale-product-${product.id}`}
    >
      <View style={[styles.thumbWrap, store && styles.storeThumb]}>
        {img ? (
          <Image
            recyclingKey={`ws-${product.id}`}
            source={{ uri: img }}
            style={[styles.productImage, home && styles.homeImage]}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={150}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={[styles.productImage, home && styles.homeImage, styles.thumbEmpty]}>
            <Feather name="package" size={28} color={WHOLESALE_COLORS.primary} />
          </View>
        )}
        {home && stockState ? (
          <View style={[styles.stockBadge, stockState.key !== "wholesale_inStock" && styles.stockWarning]}>
            <Text style={[styles.badgeText, { color: stockState.color }]}>
              {stockState.key === "wholesale_inStock"
                ? `${product.stockQuantity} ${(t(stockState.key) || "").toLowerCase()}`
                : t(stockState.key)}
            </Text>
          </View>
        ) : null}
        {product.videos?.length ? (
          <View style={styles.videoBadge}>
            <Feather name="play" size={11} color="#fff" />
          </View>
        ) : null}
        {store && isOwn ? (
          <Pressable
            style={styles.storeEdit}
            accessibilityRole="button"
            accessibilityLabel={t("wholesale_editProduct") || "Edit"}
            hitSlop={6}
            onPress={(e) => {
              e.stopPropagation();
              goEdit();
            }}
            testID={`wholesale-store-edit-${product.id}`}
          >
            <Feather name="edit-2" size={16} color={WHOLESALE_COLORS.primary} />
          </Pressable>
        ) : null}
        <Pressable
          style={[styles.favoriteButton, home && styles.homeFavorite, store && styles.storeTouch]}
          onPress={(e) => {
            e?.stopPropagation?.();
            void onFavorite();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityState={{ selected: favorited }}
          accessibilityLabel={copy("favorite")}
          testID={`wholesale-fav-${product.id}`}
        >
          <Feather name="heart" size={14} color={favorited ? T.danger : home ? WHOLESALE_COLORS.text : T.muted} />
        </Pressable>
      </View>

      <View style={[styles.cardBody, home && styles.homeBody, store && styles.storeBody]}>
        <Text
          style={[styles.productTitle, home && { minHeight: (titleSize + 3) * 2 }, { fontSize: titleSize, lineHeight: titleSize + (home ? 3 : 5) }]}
          numberOfLines={2}
        >
          {product.title}
        </Text>
        {product.reviewStatus === "under_review" ? (
          <Text style={styles.meta}>{t("wholesale_underReview") || "Under review"}</Text>
        ) : null}
        <Text style={[styles.productPrice, { fontSize: priceSize, lineHeight: priceSize + 5 }]}>
          {priceLabel}
          <Text style={[styles.unit, home && styles.homeUnit]}> / {unit}</Text>
        </Text>
        {hasMoq ? (
          <Text style={[styles.minimumOrder, home && styles.homeMinimum]} numberOfLines={2}>
            {(store || home) ? copy("minimum") : t("wholesale_socialMinOrder") || t("wholesale_minOrder") || copy("minimum")}{" "}
            {product.minOrderQty} {moqUnit}
          </Text>
        ) : null}
        {store && stockState ? (
          <Text style={[styles.stockLine, { color: stockState.color }]}>
            {stockState.key === "wholesale_inStock" ? `${product.stockQuantity} ` : ""}{t(stockState.key)}
          </Text>
        ) : null}

        {store ? null : home ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              router.push(`/wholesale/stores/${product.sellerId}` as any);
            }}
            accessibilityRole="link"
            accessibilityLabel={[copy("store") + ": " + supplier, location].filter(Boolean).join(", ")}
            style={[styles.homeSupplier, width < 160 && styles.narrowSupplier]}
            hitSlop={{ bottom: 4, top: 4 }}
          >
            <MaterialCommunityIcons name="storefront-outline" size={15} color={WHOLESALE_COLORS.primaryDark} />
            <Text style={[styles.homeName, width < 160 && styles.narrowName]} numberOfLines={1}>{supplier}</Text>
            {verified ? (
              <View style={styles.homeVerified}>
                <Feather name="check" size={9} color="#fff" />
              </View>
            ) : null}
            {location ? (
              <Text style={[styles.supplierLocation, !countryCode && { maxWidth: "36%" }]} numberOfLines={1}>
                {countryCode ? `${countryCode} ${countryFlag(countryCode)}` : location}
              </Text>
            ) : null}
          </Pressable>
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
    width: 36,
    height: 36,
    borderRadius: 18,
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
    paddingTop: 5,
    paddingBottom: 9,
    gap: 3,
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
  storeTouch: { width: 44, height: 44, borderRadius: 22 },
  storeEdit: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    backgroundColor: WHOLESALE_COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  homeCard: { borderRadius: 9 },
  homeImage: { aspectRatio: 1.42, backgroundColor: "#F0F0F0" },
  homeFavorite: { width: 26, height: 26, top: 6, right: 6 },
  stockBadge: {
    position: "absolute", top: 6, left: 6, maxWidth: "70%",
    paddingHorizontal: 6, paddingVertical: 3, borderRadius: 12,
    backgroundColor: WHOLESALE_COLORS.mint,
  },
  stockWarning: { backgroundColor: "#FFF5E9" },
  badgeText: { fontSize: 10, fontWeight: "600" },
  homeBody: { flexGrow: 1, paddingHorizontal: 8, paddingTop: 5, paddingBottom: 0, gap: 2 },
  homeUnit: { fontSize: 11, fontWeight: "400" },
  homeMinimum: { fontSize: 11, lineHeight: 15, marginBottom: 2 },
  homeSupplier: {
    flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32,
    borderTopWidth: 1, borderColor: WHOLESALE_COLORS.border, marginTop: "auto",
  },
  narrowSupplier: { gap: 2, marginHorizontal: -3 },
  narrowName: { fontSize: 10 },
  homeName: { flexShrink: 1, fontSize: 11, fontWeight: "500", color: WHOLESALE_COLORS.text },
  homeVerified: {
    width: 12, height: 12, borderRadius: 6, alignItems: "center",
    justifyContent: "center", backgroundColor: WHOLESALE_COLORS.primaryDark,
  },
  supplierLocation: {
    marginLeft: "auto", fontSize: 11, color: WHOLESALE_COLORS.secondaryText,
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
