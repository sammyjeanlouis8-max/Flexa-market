import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { RESTAURANT_HERO_SLIDES } from "@/lib/restaurantHomeCatalog";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

export function RestaurantHeroBanner() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const router = useRouter();
  const [idx, setIdx] = useState(0);
  const slide = RESTAURANT_HERO_SLIDES[idx] ?? RESTAURANT_HERO_SLIDES[0];

  useEffect(() => {
    if (RESTAURANT_HERO_SLIDES.length < 2) return;
    const id = setInterval(() => {
      setIdx((i) => (i + 1) % RESTAURANT_HERO_SLIDES.length);
    }, 7000);
    return () => clearInterval(id);
  }, []);

  const headline = t(slide.headlineKey) || "Discover & Order from";
  const accent = t(slide.accentKey) || "Local Restaurants";

  return (
    <View style={styles.root} testID="restaurant-hero-banner" accessibilityRole="header">
      <Image source={{ uri: slide.image }} style={styles.image} contentFit="cover" transition={200} />
      <View style={styles.scrim} />
      <View style={styles.copy}>
        <Text style={styles.title}>
          {headline}{" "}
          <Text style={styles.titleAccent}>{accent}</Text>
        </Text>
        <Text style={styles.subtitle}>
          {t(slide.bodyKey) || "Find restaurants, explore menus, and order food nearby."}
        </Text>
        <View style={styles.features}>
          {[
            { key: "restaurant_heroLocal", fallback: "Local Restaurants" },
            { key: "restaurant_heroDeals", fallback: "Exclusive Deals" },
            { key: "restaurant_heroFast", fallback: "Fast Ordering" },
          ].map((f) => (
            <View key={f.key} style={styles.feature}>
              <View style={styles.featureIcon}>
                <Feather name="check" size={10} color={T.forest} />
              </View>
              <Text style={styles.featureLabel}>{t(f.key) || f.fallback}</Text>
            </View>
          ))}
        </View>
        <Pressable
          style={styles.cta}
          onPress={() => router.push(slide.href as any)}
          testID="restaurant-hero-cta"
        >
          <Text style={styles.ctaText}>{t(slide.ctaKey) || "Explore Restaurants"}</Text>
          <Feather name="arrow-right" size={14} color={T.ink} />
        </Pressable>
      </View>
      <View style={styles.dots}>
        {RESTAURANT_HERO_SLIDES.map((s, i) => (
          <Pressable
            key={s.id}
            onPress={() => setIdx(i)}
            style={styles.dotTarget}
            accessibilityRole="button"
            accessibilityState={{ selected: i === idx }}
            accessibilityLabel={tr("Slide {0}", i + 1)}
          >
            <View style={[styles.dot, i === idx && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    minHeight: 240,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: T.forestDeep,
  },
  image: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(10,61,34,0.78)",
  },
  copy: {
    flexGrow: 1,
    justifyContent: "flex-end",
    padding: 14,
    paddingBottom: 4,
  },
  title: { color: T.white, fontSize: 22, fontWeight: "900", letterSpacing: -0.3, lineHeight: 28 },
  titleAccent: { color: T.yellow },
  subtitle: {
    marginTop: 6,
    color: "rgba(255,255,255,0.9)",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  features: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  feature: { flexDirection: "row", alignItems: "center", gap: 5 },
  featureIcon: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: T.yellow,
    alignItems: "center",
    justifyContent: "center",
  },
  featureLabel: { color: T.white, fontSize: 11, fontWeight: "700" },
  cta: {
    marginTop: 12,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.yellow,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  ctaText: { color: T.ink, fontSize: 13, fontWeight: "900" },
  dots: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 5, paddingBottom: 4 },
  dotTarget: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  dotOn: { width: 16, backgroundColor: T.white },
});
