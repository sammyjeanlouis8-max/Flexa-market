import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { WHOLESALE_HERO_SLIDES } from "@/lib/wholesaleHomeCatalog";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

/** Compact warehouse hero — CTA + pills, swipe via indicators when multiple slides. */
export function WholesaleHeroBanner() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const router = useRouter();
  const [idx, setIdx] = useState(0);
  const slide = WHOLESALE_HERO_SLIDES[idx] ?? WHOLESALE_HERO_SLIDES[0];

  useEffect(() => {
    if (WHOLESALE_HERO_SLIDES.length < 2) return;
    const id = setInterval(() => {
      setIdx((i) => (i + 1) % WHOLESALE_HERO_SLIDES.length);
    }, 7000);
    return () => clearInterval(id);
  }, []);

  const headline = t(slide.headlineKey) || "Buy in Bulk for Your Business";
  const accent = t(slide.accentKey) || "Bulk";
  const parts = headline.split(new RegExp(`(${accent})`, "i"));

  return (
    <View style={styles.root} testID="wholesale-hero-banner" accessibilityRole="header">
      <Image source={slide.image} style={styles.image} contentFit="cover" transition={200} />
      <View style={styles.scrim} />
      <View style={styles.copy}>
        <Text style={styles.title}>
          {parts.map((part, i) =>
            part.toLowerCase() === accent.toLowerCase() ? (
              <Text key={i} style={styles.titleAccent}>
                {part}
              </Text>
            ) : (
              <Text key={i}>{part}</Text>
            ),
          )}
        </Text>
        <Text style={styles.subtitle}>
          {t(slide.bodyKey) || "Purchase wholesale directly from reliable supplier warehouses."}
        </Text>
        <View style={styles.features}>
          {[
            { key: "wholesale_heroWholesaleOnly", fallback: "Wholesale Only" },
            { key: "wholesale_heroWarehouses", fallback: "Local Warehouses" },
            { key: "wholesale_heroDeliveryPickup", fallback: "Delivery / Warehouse Pickup" },
          ].map((f) => (
            <View key={f.key} style={styles.feature}>
              <View style={styles.featureIcon}>
                <Feather name="check" size={10} color={T.white} />
              </View>
              <Text style={styles.featureLabel}>{t(f.key) || f.fallback}</Text>
            </View>
          ))}
        </View>
        <Pressable
          style={styles.cta}
          onPress={() => router.push(slide.href as any)}
          testID="wholesale-hero-cta"
        >
          <Text style={styles.ctaText}>{t(slide.ctaKey) || "Explore Wholesale Products"}</Text>
          <Feather name="arrow-right" size={14} color={T.ink} />
        </Pressable>
      </View>
      {WHOLESALE_HERO_SLIDES.length > 1 ? (
        <View style={styles.dots}>
          {WHOLESALE_HERO_SLIDES.map((s, i) => (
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
      ) : (
        <View style={styles.dots}>
          <View style={[styles.dot, styles.dotOn]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    minHeight: 210,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: T.forestDeep,
  },
  image: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(10,61,34,0.72)",
  },
  copy: {
    flexGrow: 1,
    justifyContent: "flex-end",
    padding: 14,
    paddingBottom: 4,
  },
  title: { color: T.white, fontSize: 20, fontWeight: "900", letterSpacing: -0.3, lineHeight: 26 },
  titleAccent: { color: T.yellow },
  subtitle: { marginTop: 4, color: "rgba(255,255,255,0.9)", fontSize: 12, fontWeight: "600", lineHeight: 16 },
  features: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  feature: { flexDirection: "row", alignItems: "center", gap: 5 },
  featureIcon: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "rgba(255,204,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  featureLabel: { color: T.white, fontSize: 10, fontWeight: "700" },
  cta: {
    marginTop: 12,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.yellow,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  ctaText: { color: T.ink, fontSize: 12, fontWeight: "800" },
  dots: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 5, paddingBottom: 4 },
  dotTarget: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  dotOn: { width: 14, backgroundColor: T.white },
});
