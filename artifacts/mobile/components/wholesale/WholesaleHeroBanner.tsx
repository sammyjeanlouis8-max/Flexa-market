import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

const HERO = require("../../assets/wholesale/hero-warehouse.jpg");

const FEATURES: { icon: keyof typeof Feather.glyphMap; labelKey: string; fallback: string }[] = [
  { icon: "tag", labelKey: "wholesale_heroBulk", fallback: "Bulk Deals" },
  { icon: "home", labelKey: "wholesale_heroWarehouses", fallback: "Warehouses" },
  { icon: "users", labelKey: "wholesale_heroB2b", fallback: "B2B Trade" },
];

/** Premium cover banner — independent warehouse photo + dynamic Flexa Wholesale copy. */
export function WholesaleHeroBanner() {
  const { t } = useLanguage();

  return (
    <View style={styles.root} testID="wholesale-hero-banner" accessibilityRole="header">
      <Image source={HERO} style={styles.image} contentFit="cover" transition={200} />
      <View style={styles.scrim} />
      <View style={styles.copy}>
        <Text style={styles.title}>
          Flexa <Text style={styles.titleAccent}>Wholesale</Text>
        </Text>
        <Text style={styles.subtitle}>
          {t("wholesale_heroSubtitle") || "Buy in Bulk. Connect with Suppliers."}
        </Text>
        <View style={styles.features}>
          {FEATURES.map((f) => (
            <View key={f.labelKey} style={styles.feature}>
              <View style={styles.featureIcon}>
                <Feather name={f.icon} size={12} color={T.white} />
              </View>
              <Text style={styles.featureLabel}>{t(f.labelKey) || f.fallback}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    height: 178,
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 14,
    backgroundColor: T.forestDeep,
  },
  image: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(10,46,34,0.55)",
  },
  copy: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 14,
  },
  title: { color: T.white, fontSize: 22, fontWeight: "900", letterSpacing: -0.3 },
  titleAccent: { color: "#F5D76E" },
  subtitle: { marginTop: 4, color: "rgba(255,255,255,0.92)", fontSize: 13, fontWeight: "600" },
  features: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  feature: { flexDirection: "row", alignItems: "center", gap: 6 },
  featureIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  featureLabel: { color: T.white, fontSize: 11, fontWeight: "800" },
});
