import { resolveMediaUrl } from "@/lib/mediaUrl";
import React, { useState, useRef } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  StyleSheet,
  type GestureResponderEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney, type DailyMenuItem } from "@/lib/restaurantApi";

export function DishDetail({
  dish,
  restaurant,
  close,
  order,
}: {
  dish: DailyMenuItem;
  restaurant: string;
  close: () => void;
  order?: (quantity: number) => void;
}) {
  const { t } = useLanguage();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [quantity, setQuantity] = useState(1);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [zoom, setZoom] = useState(1);
  const gesture = useRef({ x: 0, y: 0, d: 0, z: 1 });
  const count = dish.photos.length;
  function select(i: number) {
    setIndex((i + count) % count);
    setZoom(1);
  }
  function back() {
    if (full) {
      setFull(false);
      setZoom(1);
    } else close();
  }
  function distance(e: GestureResponderEvent) {
    const [a, b] = e.nativeEvent.touches;
    return b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
  }
  const gallery = (
    <>
      <View
        style={{
          height: full
            ? Math.max(160, height - insets.top - insets.bottom - 160)
            : Math.min(width * 0.77, 440),
          overflow: "hidden",
          backgroundColor: full ? "black" : "#e8f4ef",
          justifyContent: "center",
        }}
      >
        <View
          accessible
          accessibilityRole="imagebutton"
          accessibilityLabel={dish.name}
          onAccessibilityTap={() => setFull(true)}
          style={StyleSheet.absoluteFill}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => {
            gesture.current = {
              x: e.nativeEvent.pageX,
              y: e.nativeEvent.pageY,
              d: distance(e),
              z: zoom,
            };
          }}
          onResponderMove={(e) => {
            const d = distance(e),
              s = gesture.current;
            if (!full || !d) return;
            if (!s.d) {
              s.d = d;
              s.z = zoom;
            }
            setZoom(Math.max(1, Math.min(4, (s.z * d) / s.d)));
          }}
          onResponderTerminationRequest={() => !full}
          onResponderRelease={(e) => {
            const s = gesture.current,
              dx = e.nativeEvent.pageX - s.x,
              dy = e.nativeEvent.pageY - s.y;
            if (s.d) return;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) && count > 1)
              select(index + (dx < 0 ? 1 : -1));
            else if (Math.abs(dx) + Math.abs(dy) < 15) {
              if (full) setZoom(zoom === 1 ? 2 : 1);
              else setFull(true);
            }
          }}
        >
          <Image
            source={{ uri: resolveMediaUrl(dish.photos[index]) }}
            resizeMode={full ? "contain" : "cover"}
            fadeDuration={0}
            style={{
              width: "100%",
              height: "100%",
              transform: [{ scale: zoom }],
            }}
          />
        </View>
        {count > 1 && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("restaurant_dishPrev")}
              style={[styles.arrow, { left: 10 }]}
              onPress={() => select(index - 1)}
            >
              <Text style={styles.title}>‹</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("restaurant_dishNext")}
              style={[styles.arrow, { right: 10 }]}
              onPress={() => select(index + 1)}
            >
              <Text style={styles.title}>›</Text>
            </Pressable>
            <View
              style={{
                position: "absolute",
                bottom: 12,
                alignSelf: "center",
                flexDirection: "row",
                gap: 6,
                padding: 8,
                borderRadius: 20,
                backgroundColor: "white",
              }}
            >
              {dish.photos.map((_, i) => (
                <View
                  key={i}
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: i === index ? "#007337" : "#c1c7cb",
                  }}
                />
              ))}
            </View>
          </>
        )}
      </View>
      {count > 1 && (
        <ScrollView
          horizontal
          style={{ maxHeight: 84 }}
          contentContainerStyle={{ padding: 10, gap: 8 }}
        >
          {dish.photos.map((uri, i) => (
            <Pressable
              accessibilityLabel={dish.name + " " + (i + 1)}
              accessibilityState={{ selected: index === i }}
              key={i}
              onPress={() => select(i)}
            >
              <Image
                source={{ uri: resolveMediaUrl(uri) }}
                style={{
                  height: 60,
                  width: 82,
                  borderRadius: 12,
                  borderWidth: 3,
                  borderColor: index === i ? "#00944a" : "transparent",
                }}
              />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </>
  );
  return (
    <Modal visible onRequestClose={back} presentationStyle="fullScreen">
      <View
        style={{
          flex: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          backgroundColor: full ? "black" : "white",
        }}
      >
        <View
          style={{
            backgroundColor: full ? "black" : "#006934",
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 12,
            gap: 12,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("restaurant_dishClose")}
            style={{ padding: 12 }}
            onPress={back}
          >
            <Text style={{ fontSize: 26, color: "white" }}>×</Text>
          </Pressable>
          <Text
            numberOfLines={1}
            style={{ flex: 1, fontWeight: "800", color: "white", fontSize: 17 }}
          >
            {full ? dish.name : restaurant}
          </Text>
          {count > 1 && (
            <Text style={{ color: "white" }}>
              {index + 1} / {count}
            </Text>
          )}
        </View>
        {full ? (
          gallery
        ) : (
          <ScrollView>
            {gallery}
            <View style={{ padding: 18, gap: 14 }}>
              <Text style={styles.title}>{dish.name}</Text>
              <Text style={[styles.title, { color: "#006934" }]}>
                {formatMoney(dish.price, dish.currency)}
              </Text>
              {order && (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    style={{ padding: 14 }}
                    disabled={quantity === 1}
                    onPress={() => setQuantity(quantity - 1)}
                  >
                    <Text style={styles.title}>−</Text>
                  </Pressable>
                  <Text style={styles.body}>{quantity}</Text>
                  <Pressable
                    accessibilityRole="button"
                    style={{ padding: 14 }}
                    disabled={quantity === 20}
                    onPress={() => setQuantity(quantity + 1)}
                  >
                    <Text style={styles.title}>+</Text>
                  </Pressable>
                </View>
              )}
              {!!dish.description && (
                <Text style={styles.body}>{dish.description}</Text>
              )}
              {!!dish.ingredients && (
                <Text style={styles.body}>
                  {t("restaurant_dishIngredients")} · {dish.ingredients}
                </Text>
              )}
              {!!dish.portionInfo && (
                <Text style={styles.body}>{dish.portionInfo}</Text>
              )}
              {!!dish.allergens && (
                <Text style={styles.body}>
                  {t("restaurant_allergens")} · {dish.allergens}
                </Text>
              )}
              {!!dish.prepMinutes && (
                <Text style={styles.body}>
                  {t("restaurant_dishPrep")} · {dish.prepMinutes} min
                </Text>
              )}
              <Text style={styles.body}>
                {t(order ? "common_available" : "common_unavailable")}
              </Text>
            </View>
          </ScrollView>
        )}
        {!full && order && (
          <Pressable
            accessibilityRole="button"
            onPress={() => order(quantity)}
            style={{
              margin: 14,
              borderRadius: 16,
              padding: 16,
              alignItems: "center",
              backgroundColor: "#006934",
            }}
          >
            <Text style={{ fontWeight: "800", color: "white", fontSize: 17 }}>
              {t("restaurant_addToCart")}
            </Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  arrow: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "white",
  },
  title: { fontSize: 26, fontWeight: "800", color: "#0f2020" },
  body: { fontSize: 17, lineHeight: 25, color: "#23332e" },
});
