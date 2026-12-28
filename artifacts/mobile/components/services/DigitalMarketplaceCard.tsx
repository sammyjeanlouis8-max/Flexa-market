import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { useLanguage } from "@/context/LanguageContext";

const C = {
  green: "#00A86B",
  ink: "#101020",
  muted: "#626877",
  border: "#E5E7EB",
  white: "#FFFFFF",
  soft: "#F3F5F6",
  star: "#F5A623",
};

export type DigitalMarketplaceCardProps = {
  id: number;
  title: string;
  imageUrl?: string | null;
  formattedPrice?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  /** Carousel width; omit for default 196. Set `fullWidth` for feed rows. */
  width?: number;
  fullWidth?: boolean;
  providerName?: string | null;
  providerAvatarUrl?: string | null;
  verified?: boolean;
  onProvider?: () => void;
  onOpen: () => void;
  testID?: string;
};

/** Fiverr-style gig card: cover → rating/heart → title → starting price. */
export function DigitalMarketplaceCard({
  id,
  title,
  imageUrl,
  formattedPrice: _formattedPrice,
  rating,
  reviewCount,
  width = 196,
  fullWidth = false,
  providerName, providerAvatarUrl, verified, onProvider,
  onOpen,
  testID,
}: DigitalMarketplaceCardProps) {
  const { t } = useLanguage();
  const { favorites, toggleFavorite } = useGigFavorites();
  const favorited = !!favorites[id];
  const uri = imageUrl?.trim() || undefined;
  const ratingLabel = (Number(rating) || 0).toFixed(1);
  const countLabel = `(${Number(reviewCount) || 0})`;

  return (
    <Pressable
      style={[styles.card, fullWidth ? styles.cardStretch : { width }]}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={testID || `digital-mkt-card-${id}`}
    >
      <View style={styles.media}>
        {uri ? (
          <Image
            source={{ uri }}
            style={styles.image}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={120}
            recyclingKey={`digital-mkt-${id}`}
          />
        ) : (
          <View style={styles.fallback}>
            <Feather name="image" size={26} color="#94a3b8" />
          </View>
        )}
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            toggleFavorite(id);
          }}
          hitSlop={8}
          style={styles.fav}
          accessibilityRole="button"
          accessibilityLabel={t("services_tabFavorites") || "Favorite"}
          testID={`digital-mkt-fav-${id}`}
        >
          <Feather name="heart" size={16} color={favorited ? C.green : C.muted} />
        </Pressable>
      </View>

      <View style={styles.body}>
        <Pressable
          accessibilityRole="button"
          style={styles.provider}
          onPress={(event) => {
            event.stopPropagation();
            onProvider?.();
          }}
        >
          <Text numberOfLines={1} style={styles.providerName}>{providerName || t("seller")}</Text>
          {verified ? <Feather name="check-circle" size={14} color={C.green} /> : null}
        </Pressable>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <View style={styles.ratingRow}>
          <Feather name="star" size={13} color={C.star} />
          <Text style={styles.ratingText}>
            {ratingLabel} · {countLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  provider: { flexDirection: "row", alignItems: "center", gap: 6 },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  card: {
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: C.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  cardStretch: { width: "100%", alignSelf: "stretch" },
  media: {
    width: "100%",
    aspectRatio: 16 / 10,
    backgroundColor: C.soft,
    position: "relative",
  },
  fav: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.94)",
    alignItems: "center",
    justifyContent: "center",
  },
  providerName: { flexShrink: 1, color: C.ink, fontSize: 13, fontWeight: "800" },
  image: { width: "100%", height: "100%" },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 12, gap: 6 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  ratingText: { fontSize: 12, fontWeight: "800", color: C.ink },
  newBadge: { fontSize: 11, fontWeight: "700", color: C.muted },
  title: { fontSize: 13, fontWeight: "700", color: C.ink, lineHeight: 18, minHeight: 36 },
  price: { marginTop: 2, fontSize: 13, fontWeight: "900", color: C.ink },
  from: { fontWeight: "600", color: C.muted, fontSize: 12 },
  priceMuted: { fontSize: 12, fontWeight: "600", color: C.muted },
});
