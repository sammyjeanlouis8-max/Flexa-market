import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GigFavoriteButton } from "@/components/services/GigCard";
import { useLanguage } from "@/context/LanguageContext";
import { HOME_METRICS } from "@/constants/layoutMetrics";
import { servicesTheme as T } from "@/lib/servicesTheme";

export type ServicesFeedCardProps = {
  id: string | number;
  title: string;
  imageUrl?: string | null;
  formattedPrice?: string | null;
  providerName?: string | null;
  location?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  verified?: boolean;
  width: number;
  onOpen: () => void;
  onProviderPress?: () => void;
  /** Digital gig favorite (uses GigFavorites). Omit for local businesses. */
  digitalFavoriteId?: number;
  testID?: string;
};

/**
 * Market-style listing tile for Flexa Services feed (image + title + price + meta).
 * Only shows provider-uploaded covers — never category stock art.
 */
export function ServicesFeedCard({
  id,
  title,
  imageUrl,
  formattedPrice,
  providerName,
  location,
  rating,
  reviewCount,
  verified,
  width,
  onOpen,
  onProviderPress,
  digitalFavoriteId,
  testID,
}: ServicesFeedCardProps) {
  const { t } = useLanguage();
  const uri = imageUrl?.trim() || undefined;
  const imageHeight = Math.round(width);
  const ratingNum = Number(rating) || 0;
  const reviews = Number(reviewCount) || 0;

  return (
    <Pressable
      style={[
        styles.card,
        {
          width,
          borderRadius: HOME_METRICS.cardRadius,
          marginBottom: HOME_METRICS.rowGap / 2,
        },
      ]}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={testID || `services-feed-card-${id}`}
    >
      <View style={[styles.imageContainer, { height: imageHeight }]}>
        {uri ? (
          <Image
            source={{ uri }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            recyclingKey={`services-feed-${id}`}
          />
        ) : (
          <View style={styles.fallback}>
            <Feather name="image" size={28} color="#94a3b8" />
          </View>
        )}
        {digitalFavoriteId != null ? <GigFavoriteButton id={digitalFavoriteId} /> : null}
        {verified ? (
          <View style={styles.verifiedPill} pointerEvents="none">
            <Feather name="check-circle" size={11} color={T.white} />
            <Text style={styles.verifiedText}>{t("services_verified") || "Verified"}</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.info, { padding: HOME_METRICS.infoPadding }]}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {formattedPrice ? (
          <Text style={styles.price} numberOfLines={1}>
            {formattedPrice}
          </Text>
        ) : (
          <Text style={styles.priceMuted} numberOfLines={1}>
            {t("services_quoteOnRequest") || "Quote on request"}
          </Text>
        )}
        {providerName ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              (onProviderPress || onOpen)();
            }}
            hitSlop={4}
          >
            <Text style={styles.provider} numberOfLines={1}>
              {providerName}
            </Text>
          </Pressable>
        ) : null}
        {location ? (
          <View style={styles.locRow}>
            <Feather name="map-pin" size={10} color="#94A3B8" />
            <Text style={styles.location} numberOfLines={1}>
              {location}
            </Text>
          </View>
        ) : null}
        {reviews > 0 ? (
          <Text style={styles.rating} numberOfLines={1}>
            ★ {ratingNum.toFixed(1)} ({reviews})
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  imageContainer: {
    width: "100%",
    backgroundColor: "#F1F5F9",
    position: "relative",
  },
  image: { width: "100%", height: "100%" },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
  },
  verifiedPill: {
    position: "absolute",
    left: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  verifiedText: { color: T.white, fontSize: 10, fontWeight: "800" },
  info: { gap: 2 },
  title: { fontSize: 12, fontWeight: "700", color: T.ink, lineHeight: 16 },
  price: { fontSize: 14, fontWeight: "900", color: T.ink },
  priceMuted: { fontSize: 12, fontWeight: "600", color: T.muted },
  provider: { fontSize: 11, fontWeight: "600", color: T.muted },
  locRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  location: { flex: 1, fontSize: 10, color: "#94A3B8" },
  rating: { fontSize: 11, fontWeight: "700", color: T.ink },
});
