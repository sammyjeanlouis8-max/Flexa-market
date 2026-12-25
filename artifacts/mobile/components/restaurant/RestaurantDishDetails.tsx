import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney, type DailyMenuItem } from "@/lib/restaurantApi";
import { formatDishAvailabilityLine } from "@/lib/restaurantAvailability";
import { localizeDishCategory } from "@/lib/restaurantCountryCuisines";
import { C } from "@/lib/restaurantTheme";

export function RestaurantDishDetails({ item, restaurantName, available, pending, onClose, onAdd }: {
  item: DailyMenuItem;
  restaurantName: string;
  available: boolean;
  pending: boolean;
  onClose: () => void;
  onAdd: () => void;
}) {
  const { t, lang } = useLanguage();
  const photos = Array.from(new Set((item.photos || []).filter(Boolean)));
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  return (
    <View testID="restaurant-dish-detail" style={{ flexShrink: 1 }}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={2}>{item.name}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common_close")} style={styles.close}>
          <Ionicons name="close" size={25} color={C.text} />
        </Pressable>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={styles.gallery}>
          {photos.length > 0 && width > 0 ? (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={e => setIndex(Math.min(photos.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
              key={width} onLayout={() => setIndex(0)} testID="restaurant-dish-gallery">
              {photos.map((photo, i) => (
                <Image key={photo} source={{ uri: photo }} contentFit="contain" style={{ width, height: Math.min(width, 260) }}
                  accessibilityLabel={`${item.name} ${i + 1}/${photos.length}`} />
              ))}
            </ScrollView>
          ) : <View style={styles.emptyPhoto}><Ionicons name="restaurant-outline" size={42} color={C.muted} /></View>}
          {photos.length > 1 ? <View style={styles.counter}><Text style={styles.counterText}>{index + 1} / {photos.length}</Text></View> : null}
        </View>
        <Text style={styles.restaurant}>{restaurantName}</Text>
        <Text style={styles.price}>{formatMoney(item.price, item.currency)}</Text>
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
        {item.category ? <Text style={styles.meta}>{localizeDishCategory(item.category, lang, item.name)}</Text> : null}
        {item.ingredients ? <Text style={styles.meta}>{t("restaurant_ingredients")}: {item.ingredients}</Text> : null}
        {item.allergens ? <Text style={styles.meta}>{t("restaurant_allergens")}: {item.allergens}</Text> : null}
        <Text style={styles.meta}>{formatDishAvailabilityLine(item, lang)}</Text>
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !available || pending }} disabled={!available || pending}
        onPress={onAdd} style={[styles.add, (!available || pending) && { opacity: 0.55 }]} testID="restaurant-dish-detail-add">
        {pending ? <ActivityIndicator color={C.white} /> : <Text style={styles.addText}>{available ? t("restaurant_addToCart") : t("common_unavailable")}</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  title: { flex: 1, fontSize: 21, fontWeight: "800", color: C.text },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: C.background, borderRadius: 22 },
  gallery: { borderRadius: 16, overflow: "hidden", backgroundColor: C.background },
  emptyPhoto: { height: 180, alignItems: "center", justifyContent: "center" },
  counter: { position: "absolute", right: 10, bottom: 10, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15 },
  counterText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  restaurant: { marginTop: 12, color: C.muted, fontWeight: "600" },
  price: { color: C.primary, fontSize: 23, fontWeight: "900", marginTop: 5 },
  description: { fontSize: 16, lineHeight: 24, color: C.text, marginVertical: 12 },
  meta: { color: C.muted, fontSize: 14, lineHeight: 22 },
  add: { backgroundColor: C.primary, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 16 },
  addText: { color: C.white, fontWeight: "800", fontSize: 16 },
});
