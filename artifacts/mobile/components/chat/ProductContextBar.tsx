/**
 * Sticky marketplace product context under chat header (web MessageThread parity).
 * JS-only — safe to ship via Expo OTA without a new native binary.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { formatMoney } from "@/lib/orderUi";
import { chatTheme as T } from "./chatTheme";
import { useScreenText } from "@/hooks/useScreenText";

export type ProductContext = {
  listingId: number;
  listingTitle?: string | null;
  listingImage?: string | null;
  listingPrice?: number | null;
  listingIsVideoOnly?: boolean | null;
};

type Props = {
  product: ProductContext;
  onOpen: () => void;
  testID?: string;
};

export function ProductContextBar({ product, onOpen, testID = "chat-product-context" }: Props) {
  const tr = useScreenText();
  const title = (product.listingTitle || "").trim() || "Product";
  const imageUri = resolveMediaUrl(product.listingImage) || product.listingImage || null;
  const price = Number(product.listingPrice);
  const showPrice = Number.isFinite(price) && price > 0 && !product.listingIsVideoOnly;
  const cta = product.listingIsVideoOnly ? tr("View video") : tr("View product");

  return (
    <View style={styles.wrap} testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cta}
        style={styles.card}
        onPress={onOpen}
        testID={`${testID}-open`}
      >
        <View style={styles.thumb}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.thumbImg} contentFit="cover" />
          ) : (
            <Feather
              name={product.listingIsVideoOnly ? "play" : "shopping-bag"}
              size={18}
              color={T.muted}
            />
          )}
        </View>
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          {showPrice ? (
            <Text style={styles.price}>{formatMoney(price, "USD")}</Text>
          ) : null}
        </View>
        <View style={styles.cta}>
          <Text style={styles.ctaText}>{cta}</Text>
          <Feather name="chevron-right" size={14} color={T.orange} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: T.cream,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.line,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: T.creamDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  meta: { flex: 1, minWidth: 0 },
  title: {
    fontSize: 14,
    fontWeight: "700",
    color: T.ink,
  },
  price: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: "800",
    color: T.orange,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: T.orange,
  },
  ctaText: {
    fontSize: 12,
    fontWeight: "700",
    color: T.orange,
  },
});
