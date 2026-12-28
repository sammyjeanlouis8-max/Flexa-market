import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney, type Restaurant } from "@/lib/restaurantApi";
import { isFavorite, toggleFavorite } from "@/lib/restaurantFavorites";
import { RESTAURANT_COLORS, restaurantTheme as T } from "@/lib/restaurantTheme";

export function RestaurantFeaturedCard({
  restaurant,
  width,
  compact = false,
  home = false,
}: {
  restaurant: Restaurant;
  width: number;
  compact?: boolean;
  home?: boolean;
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const homeCardHeight = Math.round(140 * Math.max(1, fontScale || 1));
  const [favorited, setFavorited] = useState(false);
  const cover =
    restaurant.coverUrl
    || restaurant.menuPreview?.[0]?.photos?.[0]
    || restaurant.logoUrl
    || null;
  const open = !!(restaurant.openNow || restaurant.isOpenNow) && !restaurant.temporarilyClosed;
  const cuisine =
    (restaurant.cuisineTags || []).slice(0, 2).map((tag) => {
      if (/haitian|haïtien|ayisyen/i.test(tag)) {
        if (lang === "ht") return "Manje Ayisyen";
        if (lang === "en") return "Haitian cuisine";
        if (lang === "es") return "Comida haitiana";
        return "Cuisine haïtienne";
      }
      return tag;
    }).join(" · ")
    || restaurant.businessType
    || "";
  const rating = restaurant.avgRating ?? 0;
  const ratingCount = restaurant.ratingCount ?? 0;
  const verified = String(restaurant.identityStatus || "").toLowerCase() === "verified";
  const prep =
    restaurant.estimatedPrepMinutes != null && Number.isFinite(restaurant.estimatedPrepMinutes)
      ? `${restaurant.estimatedPrepMinutes} min`
      : null;
  const deliveryLabel =
    restaurant.deliveryAvailable === false || restaurant.deliverySuspended
      ? (restaurant.pickupAvailable !== false ? (t("restaurant_pickup") || "Pickup") : null)
      : restaurant.deliveryFee != null && Number.isFinite(Number(restaurant.deliveryFee))
        ? Number(restaurant.deliveryFee) === 0
          ? (t("restaurant_freeDelivery") || "Free delivery")
          : `${t("restaurant_delivery") || "Delivery"} ${formatMoney(Number(restaurant.deliveryFee), "USD")}`
        : restaurant.fulfillment === "pickup"
          ? (t("restaurant_pickup") || "Pickup")
          : null;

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

  if (home) {
    return (
      <Pressable
        style={[styles.homeCard, { width, height: homeCardHeight }]}
        onPress={() => router.push(`/restaurant/${restaurant.id}` as any)}
        testID={`restaurant-card-${restaurant.id}`}
      >
        <View style={styles.homeCover}>
          {cover ? (
            <Image source={{ uri: cover }} style={styles.homeCoverImage} contentFit="cover" />
          ) : (
            <View style={[styles.homeCoverImage, styles.coverEmpty]}>
              <Feather name="coffee" size={28} color={T.accent} />
            </View>
          )}
        </View>
        <View style={styles.homeBody}>
          <View style={[styles.homeBadge, open ? styles.homeBadgeOpen : styles.badgeClosed]}>
            <Text style={[styles.homeBadgeText, open ? styles.homeBadgeTextOpen : styles.badgeTextClosed]}>
              {open ? t("restaurant_open") || "Open" : t("restaurant_closed") || "Closed"}
            </Text>
          </View>
          <Text style={styles.homeName} numberOfLines={1}>{restaurant.name}</Text>
          {cuisine ? <Text style={styles.homeMeta} numberOfLines={1}>{cuisine}</Text> : null}
          {(prep || deliveryLabel) ? (
            <View style={styles.homeMetaRow}>
              <Feather name="clock" size={13} color={RESTAURANT_COLORS.secondaryText} />
              <Text style={[styles.homeMeta, styles.homeMetaText]} numberOfLines={2}>
                {prep || ""}
                {prep && deliveryLabel ? " · " : ""}
                {deliveryLabel ? <Text style={styles.homeDelivery}>{deliveryLabel}</Text> : null}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      style={[styles.card, { width }, compact && styles.cardCompact]}
      onPress={() => router.push(`/restaurant/${restaurant.id}` as any)}
      testID={`restaurant-card-${restaurant.id}`}
    >
      <View style={[styles.coverWrap, compact && styles.coverCompact]}>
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
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {restaurant.name}
          </Text>
          {verified ? (
            <View style={styles.verified} testID={`restaurant-verified-${restaurant.id}`}>
              <Feather name="check" size={10} color="#fff" />
            </View>
          ) : null}
          {rating > 0 || ratingCount > 0 ? (
            <View style={styles.ratingRow}>
              <Feather name="star" size={12} color={T.star} />
              <Text style={styles.rating}>
                {rating > 0 ? rating.toFixed(1) : "—"}
                {ratingCount > 0 ? ` (${ratingCount})` : ""}
              </Text>
            </View>
          ) : null}
        </View>
        {cuisine ? (
          <Text style={styles.meta} numberOfLines={1}>
            {cuisine}
          </Text>
        ) : null}
        {(prep || deliveryLabel || restaurant.distanceKm != null) ? (
          <Text style={styles.meta} numberOfLines={1}>
            {[
              restaurant.distanceKm != null && Number.isFinite(restaurant.distanceKm)
                ? `${restaurant.distanceKm} km`
                : null,
              prep,
              deliveryLabel,
            ].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
        <View style={[styles.badge, open ? styles.badgeOpen : styles.badgeClosed]}>
          <Text style={[styles.badgeText, open ? styles.badgeTextOpen : styles.badgeTextClosed]}>
            {open ? t("restaurant_open") || "Open" : t("restaurant_closed") || "Closed"}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: RESTAURANT_COLORS.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: RESTAURANT_COLORS.border,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardCompact: { marginRight: 0 },
  coverWrap: { height: 128, backgroundColor: T.mint },
  coverCompact: { height: 112 },
  cover: { width: "100%", height: "100%" },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  heart: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  body: { padding: 12, gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, fontSize: 15, fontWeight: "800", color: RESTAURANT_COLORS.text },
  verified: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: RESTAURANT_COLORS.success,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  rating: { fontSize: 12, fontWeight: "800", color: RESTAURANT_COLORS.text },
  meta: { fontSize: 12, color: RESTAURANT_COLORS.secondaryText, fontWeight: "600" },
  badge: {
    alignSelf: "flex-start",
    marginTop: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeOpen: { backgroundColor: "rgba(3,152,85,0.12)" },
  badgeClosed: { backgroundColor: "rgba(102,112,133,0.12)" },
  badgeText: { fontSize: 11, fontWeight: "800" },
  badgeTextOpen: { color: RESTAURANT_COLORS.success },
  badgeTextClosed: { color: RESTAURANT_COLORS.secondaryText },
  homeCard: {
    flexDirection: "row",
    backgroundColor: RESTAURANT_COLORS.white,
    borderRadius: 18,
    overflow: "hidden",
    height: 140,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  homeCover: {
    width: "42%",
    alignSelf: "stretch",
    overflow: "hidden",
    position: "relative",
    backgroundColor: T.mint,
  },
  homeCoverImage: { ...StyleSheet.absoluteFillObject },
  homeBody: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center", gap: 3 },
  homeBadge: { alignSelf: "flex-end", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginBottom: 1 },
  homeBadgeOpen: { backgroundColor: RESTAURANT_COLORS.primary },
  homeBadgeText: { fontSize: 11, fontWeight: "800" },
  homeBadgeTextOpen: { color: "#fff" },
  homeName: { fontSize: 18, fontWeight: "900", color: RESTAURANT_COLORS.text },
  homeMeta: { fontSize: 13, color: RESTAURANT_COLORS.secondaryText, fontWeight: "600", flexShrink: 1 },
  homeMetaText: { flex: 1, minWidth: 0 },
  homeMetaRow: { flexDirection: "row", alignItems: "flex-start", gap: 5, marginTop: 1 },
  homeDelivery: { color: RESTAURANT_COLORS.primary, fontWeight: "800" },
});
