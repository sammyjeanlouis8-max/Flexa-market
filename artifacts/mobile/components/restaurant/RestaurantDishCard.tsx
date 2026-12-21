import { resolveMediaUrl } from "@/lib/mediaUrl";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { useColorScheme, Pressable, StyleSheet, Text, View } from "react-native";
import { formatMoney, type HomeFeedDish } from "@/lib/restaurantApi";
import { RESTAURANT_COLORS, restaurantTheme as T } from "@/lib/restaurantTheme";

export function RestaurantDishCard({
  dish,
  width,
}: {
  dish: HomeFeedDish;
  width: number;
}) {
  const router = useRouter();
  const dark = useColorScheme() === "dark";
  const photo = dish.photos?.[0] || null;
  const restaurantId = Number(dish.restaurantId);

  return (
    <Pressable
      style={[styles.card, { width },dark && {backgroundColor:"#192b29"}]}
      accessibilityRole="button"
      onPress={() => {
        if (Number.isFinite(restaurantId) && restaurantId > 0) {
          router.navigate(`/restaurant/${restaurantId}?dish=${dish.id}` as any);
        }
      }}
      testID={`restaurant-dish-card-${dish.id}`}
    >
      <View style={styles.coverWrap}>
        {photo ? (
          <Image
            source={{ uri: resolveMediaUrl(photo) }}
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
        <Text style={[styles.name,dark && {color:"white"}]} numberOfLines={2}>
          {dish.name}
        </Text>
        <Text style={[styles.price,{color:dark?"#8cf3c5":"#006934"}]} numberOfLines={1}>
          {formatMoney(dish.price, dish.currency)}
        </Text>
        {dish.restaurantName ? (
          <Text style={[styles.meta,dark && {color:"#cbd5e1"}]} numberOfLines={1}>
            {dish.restaurantName}
          </Text>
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
  meta: { fontSize: 11, fontWeight: "600", color: RESTAURANT_COLORS.secondaryText },
});
