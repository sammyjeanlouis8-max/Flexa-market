import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { formatDishAvailabilityLine } from "@/lib/restaurantAvailability";
import { formatMoney, type HomeFeedDish } from "@/lib/restaurantApi";
import { RESTAURANT_COLORS, restaurantTheme as T } from "@/lib/restaurantTheme";

function homePrice(amount: number, currency: string) {
  if (String(currency || "").toUpperCase() === "HTG") {
    const value = Number(amount) || 0;
    const text = Number.isInteger(value)
      ? value.toLocaleString("en-US")
      : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `HTG ${text}`;
  }
  return formatMoney(amount, currency);
}

export function RestaurantDishCard({
  dish,
  width,
  home = false,
}: {
  dish: HomeFeedDish;
  width: number;
  home?: boolean;
}) {
  const router = useRouter();
  const { lang } = useLanguage();
  const photo = dish.photos?.[0] || null;
  const availability = formatDishAvailabilityLine(dish, lang);
  const restaurantId = Number(dish.restaurantId);
  const dishId = Number(dish.id);

  return (
    <Pressable
      style={[styles.card, { width }]}
      onPress={() => {
        if (Number.isSafeInteger(restaurantId) && restaurantId > 0 && Number.isSafeInteger(dishId) && dishId > 0) {
          router.push(`/restaurant/dish/${dishId}?restaurantId=${restaurantId}` as any);
        }
      }}
      accessibilityRole="button"
      accessibilityLabel={dish.name}
      testID={`restaurant-dish-card-${dish.id}`}
    >
      <View style={styles.coverWrap}>
        {photo ? (
          <Image
            source={{ uri: photo }}
            style={styles.cover}
            contentFit="cover"
            recyclingKey={`dish-${dish.id}`}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={[styles.cover, styles.coverEmpty]}>
            <Feather name="coffee" size={22} color={T.accent} />
          </View>
        )}
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>
          {dish.name}
        </Text>
        <Text style={styles.price} numberOfLines={1}>
          {home ? homePrice(Number(dish.price) || 0, dish.currency || "USD") : formatMoney(Number(dish.price) || 0, dish.currency || "USD")}
        </Text>
        {!home && availability ? (
          <Text style={styles.meta} numberOfLines={2}>
            {availability}
          </Text>
        ) : null}
        {dish.restaurantName ? (
          <View style={styles.restaurantRow}>
            {home ? <Feather name="home" size={12} color={RESTAURANT_COLORS.secondaryText} /> : null}
            <Text style={styles.meta} numberOfLines={1}>
              {dish.restaurantName}
            </Text>
          </View>
        ) : null}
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
  coverWrap: { height: 110, backgroundColor: T.mint },
  cover: { width: "100%", height: "100%" },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  body: { padding: 10, gap: 2 },
  name: { fontSize: 13, fontWeight: "800", color: RESTAURANT_COLORS.text, minHeight: 34 },
  price: { fontSize: 13, fontWeight: "900", color: RESTAURANT_COLORS.primary },
  meta: { fontSize: 11, fontWeight: "600", color: RESTAURANT_COLORS.secondaryText, flexShrink: 1 },
  restaurantRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
});
