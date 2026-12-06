import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { isFavorite, toggleFavorite } from "@/lib/restaurantFavorites";
import type { Restaurant } from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

export function RestaurantFeaturedCard({
  restaurant,
  width,
}: {
  restaurant: Restaurant;
  width: number;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [favorited, setFavorited] = useState(false);
  const cover =
    restaurant.coverUrl
    || restaurant.menuPreview?.[0]?.photos?.[0]
    || restaurant.logoUrl
    || null;
  const open = !!(restaurant.openNow || restaurant.isOpenNow);
  const cuisine = (restaurant.cuisineTags || []).slice(0, 2).join(" · ") || restaurant.businessType || "";
  const rating = restaurant.avgRating ?? 0;
  const ratingCount = restaurant.ratingCount ?? 0;

  useEffect(() => {
    let alive = true;
    void isFavorite(restaurant.id).then((v) => {
      if (alive) setFavorited(v);
    });
    return () => {
      alive = false;
    };
  }, [restaurant.id]);

  const onFavorite = async () => {
    const next = await toggleFavorite(restaurant.id);
    setFavorited(next.includes(restaurant.id));
  };

  return (
    <Pressable
      style={[styles.card, { width }]}
      onPress={() => router.push(`/restaurant/${restaurant.id}` as any)}
      testID={`restaurant-card-${restaurant.id}`}
    >
      <View style={styles.coverWrap}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" />
        ) : (
          <View style={[styles.cover, styles.coverEmpty]}>
            <Feather name="coffee" size={28} color={T.accent} />
          </View>
        )}
        <Pressable
          style={styles.heart}
          onPress={(e) => {
            e.stopPropagation?.();
            void onFavorite();
          }}
          hitSlop={8}
          accessibilityLabel={t("restaurant_favorite") || "Favorite"}
          testID={`restaurant-favorite-${restaurant.id}`}
        >
          <Feather name="heart" size={14} color={favorited ? T.danger : T.muted} />
        </Pressable>
        {restaurant.logoUrl ? (
          <Image source={{ uri: restaurant.logoUrl }} style={styles.logo} contentFit="cover" />
        ) : (
          <View style={[styles.logo, styles.logoEmpty]}>
            <Feather name="coffee" size={14} color={T.accent} />
          </View>
        )}
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {restaurant.name}
          </Text>
          <View style={[styles.badge, open ? styles.badgeOpen : styles.badgeClosed]}>
            <Text style={[styles.badgeText, open ? styles.badgeTextOpen : styles.badgeTextClosed]}>
              {open ? t("restaurant_open") || "Open" : t("restaurant_closed") || "Closed"}
            </Text>
          </View>
        </View>
        {rating > 0 || ratingCount > 0 ? (
          <View style={styles.ratingRow}>
            <Feather name="star" size={12} color={T.star} />
            <Text style={styles.rating}>{rating > 0 ? rating.toFixed(1) : "—"}</Text>
            {ratingCount > 0 ? <Text style={styles.reviews}>({ratingCount})</Text> : null}
          </View>
        ) : null}
        {cuisine ? (
          <Text style={styles.meta} numberOfLines={1}>
            {cuisine}
          </Text>
        ) : null}
        <Text style={styles.place} numberOfLines={1}>
          {[restaurant.city, restaurant.country].filter(Boolean).join(", ")}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    overflow: "hidden",
  },
  coverWrap: { height: 110, backgroundColor: T.mint },
  cover: { width: "100%", height: "100%" },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  heart: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    position: "absolute",
    left: 10,
    bottom: -16,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: T.white,
    backgroundColor: T.white,
  },
  logoEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: T.mint },
  body: { paddingHorizontal: 10, paddingTop: 20, paddingBottom: 10, gap: 3 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  name: { flex: 1, fontSize: 13, fontWeight: "900", color: T.ink },
  badge: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  badgeOpen: { backgroundColor: T.mint },
  badgeClosed: { backgroundColor: "#F1F5F9" },
  badgeText: { fontSize: 9, fontWeight: "900", textTransform: "uppercase" },
  badgeTextOpen: { color: T.accent },
  badgeTextClosed: { color: T.muted },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  rating: { fontSize: 12, fontWeight: "800", color: T.ink },
  reviews: { fontSize: 11, color: T.muted },
  meta: { fontSize: 11, color: T.muted, fontWeight: "600" },
  place: { fontSize: 11, color: T.muted },
});
