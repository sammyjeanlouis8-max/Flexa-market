import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLanguage } from "@/context/LanguageContext";

export type HomeProductProps = {
  imageUrl: string;
  formattedPrice: string;
  title: string;
  /** Fixed tile width for the main home grid. Omit to fill a flex parent (promo row). */
  width?: number;
  onOpen: () => void;
  sponsored?: boolean;
  /** Hide price row — keep image-only 3:4 for promo strip parity with video cells. */
  imageOnly?: boolean;
  /** Optional three-dot recommendation menu (favorites / not interested / why…). */
  onMenuPress?: () => void;
  testID?: string;
};

/**
 * Home-only product tile: image (3:4) + price. ListingCard stays for other screens.
 */
export function HomeProductCard({
  imageUrl,
  formattedPrice,
  title,
  width,
  onOpen,
  sponsored = false,
  imageOnly = false,
  onMenuPress,
  testID,
}: HomeProductProps) {
  const { t } = useLanguage();
  const uri = imageUrl?.trim() || undefined;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formattedPrice}`}
      style={[styles.card, width != null ? { width } : styles.cardFill]}
      testID={testID}
    >
      <View style={styles.imageContainer}>
        {uri ? (
          <Image
            recyclingKey={uri}
            source={{ uri }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
          />
        ) : (
          <View style={styles.fallback}>
            <Feather name="image" size={28} color="#94a3b8" />
          </View>
        )}
        {sponsored ? (
          <View pointerEvents="none" style={styles.boostBadge}>
            <Feather name="zap" size={10} color="#FFFFFF" />
            <Text style={styles.boostText}>{t("sponsored")}</Text>
          </View>
        ) : null}
        {onMenuPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("market_whyThisProduct") || "More"}
            hitSlop={8}
            onPress={(e) => {
              e?.stopPropagation?.();
              onMenuPress();
            }}
            style={styles.menuBtn}
            testID={testID ? `${testID}-menu` : undefined}
          >
            <Feather name="more-vertical" size={16} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>
      {imageOnly ? null : (
        <Text style={styles.price} numberOfLines={2}>
          {formattedPrice}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 0,
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    overflow: "hidden",
  },
  cardFill: {
    width: "100%",
    alignSelf: "stretch",
  },
  imageContainer: {
    width: "100%",
    aspectRatio: 3 / 4,
    backgroundColor: "#F7F7F7",
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 80,
  },
  price: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111111",
    paddingHorizontal: 5,
    paddingVertical: 7,
    lineHeight: 20,
  },
  boostBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(249, 115, 22, 0.92)",
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  boostText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },
  menuBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
});

export default HomeProductCard;
