import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLanguage } from "@/context/LanguageContext";

export type HomeProductProps = {
  imageUrl: string;
  formattedPrice: string;
  title: string;
  width: number;
  onOpen: () => void;
  sponsored?: boolean;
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
  testID,
}: HomeProductProps) {
  const { t } = useLanguage();
  const uri = imageUrl?.trim() || undefined;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formattedPrice}`}
      style={[styles.card, { width }]}
      testID={testID}
    >
      <View style={styles.imageContainer}>
        {uri ? (
          <Image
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
      </View>
      <Text style={styles.price} numberOfLines={2}>
        {formattedPrice}
      </Text>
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
});

export default HomeProductCard;
