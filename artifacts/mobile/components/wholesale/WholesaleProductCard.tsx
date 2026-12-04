import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export function WholesaleProductCard({
  product,
  width,
}: {
  product: WholesaleProduct;
  width: number;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const img = product.images?.[0];
  const place = [product.warehouseCity || product.city, product.country].filter(Boolean).join(", ");
  const supplier = product.sellerName || "Supplier";
  const depot = product.warehouseName || product.warehouse?.name;
  const stockVisible = (product as any).stockVisible !== false;
  const stock = product.stockQuantity;
  let avail: string | null = null;
  if (!stockVisible || stock == null) avail = t("wholesale_availabilityAsk") || "Ask seller for availability";
  else if (stock <= 0) avail = t("wholesale_outOfStock") || "Out of stock";
  else avail = `${t("wholesale_inStock") || "In stock"} · ${stock}`;

  return (
    <Pressable
      style={[styles.card, { width }]}
      onPress={() => router.push(`/wholesale/products/${product.id}`)}
      testID={`wholesale-product-${product.id}`}
    >
      <View style={styles.thumbWrap}>
        {img ? (
          <Image source={{ uri: img }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Feather name="package" size={28} color={T.accent} />
          </View>
        )}
        <View style={styles.tag}>
          <Text style={styles.tagText}>{(t("wholesale_bulkBadge") || "Wholesale").toUpperCase()}</Text>
        </View>
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {product.title}
      </Text>
      <Text style={styles.price}>
        {formatMoney(product.unitPrice, product.currency)}
        <Text style={styles.unit}> / {product.wholesaleUnitType}</Text>
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {t("wholesale_minOrder") || "Min"} {product.minOrderQty} {product.wholesaleUnitType}
        {product.minOrderQty === 1 ? "" : "s"}
      </Text>
      <View style={styles.row}>
        <Feather name="home" size={11} color={T.muted} />
        <Text style={styles.metaFlex} numberOfLines={1}>
          {supplier}
          {depot ? ` · ${depot}` : ""}
        </Text>
      </View>
      {place ? (
        <View style={styles.row}>
          <Feather name="map-pin" size={11} color={T.muted} />
          <Text style={styles.metaFlex} numberOfLines={1}>
            {place}
          </Text>
        </View>
      ) : null}
      {avail ? (
        <Text
          style={[styles.avail, stock != null && stock <= 0 ? styles.availOut : null]}
          numberOfLines={1}
        >
          {avail}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingBottom: 10,
  },
  thumbWrap: { position: "relative" },
  thumb: { width: "100%", height: 120, backgroundColor: T.mint },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  tag: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: T.forest,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: { color: T.white, fontSize: 9, fontWeight: "800" },
  title: { paddingHorizontal: 10, paddingTop: 8, fontSize: 13, fontWeight: "800", color: T.ink },
  price: { paddingHorizontal: 10, marginTop: 4, fontSize: 14, fontWeight: "800", color: T.accent },
  unit: { fontSize: 11, fontWeight: "600", color: T.muted },
  meta: { paddingHorizontal: 10, marginTop: 2, fontSize: 11, color: T.muted },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    marginTop: 3,
  },
  metaFlex: { flex: 1, fontSize: 11, color: T.muted },
  avail: {
    paddingHorizontal: 10,
    marginTop: 4,
    fontSize: 10,
    fontWeight: "700",
    color: T.accent,
  },
  availOut: { color: T.danger },
});
