import { useLanguage } from "@/context/LanguageContext";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import colors from "@/constants/colors";

export function FulfillmentChoiceCard({
  buyerCity,
  listingCity,
  distanceKm,
  haiti,
  busy,
  error,
  onSelf,
  onCompany,
}: {
  buyerCity?: string | null;
  listingCity?: string | null;
  distanceKm?: number | null;
  haiti?: boolean;
  busy?: boolean;
  error?: string | null;
  onSelf: () => void;
  onCompany: () => void;
}) {
  const { t } = useLanguage();
  return (
    <View style={styles.card} testID="fulfillment-choice-card">
      <Text style={styles.kicker}>{t("fulfillment.choose")}</Text>
      <Text style={styles.title}>{t("fulfillment.question")}</Text>
      <View style={styles.meta}>
        <View style={styles.cityBlock}>
          <Text style={styles.cityLabel}>{t("fulfillment.yourCity")}</Text>
          <Text style={styles.cityValue}>{listingCity || "—"}</Text>
        </View>
        <Feather name="arrow-right" size={16} color="#94A3B8" />
        <View style={styles.cityBlock}>
          <Text style={styles.cityLabel}>{t("fulfillment.buyerCity")}</Text>
          <Text style={styles.cityValue}>{buyerCity || "—"}</Text>
        </View>
      </View>
      <View style={styles.distance}>
        <Feather name="map-pin" size={14} color={colors.flexaGreenDeep} />
        <Text style={styles.distanceText}>
          {distanceKm != null
            ? t("fulfillment.distance").replace("{km}", String(distanceKm))
            : t("fulfillment.noDistance")}
        </Text>
      </View>
      <Text style={styles.privacy}>{t("fulfillment.cityOnly")}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.primary, busy && styles.off]}
        disabled={busy}
        onPress={onSelf}
        testID="fulfillment-self"
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{t("fulfillment.self")}</Text>}
      </Pressable>
      <Pressable
        style={[styles.secondary, busy && styles.off]}
        disabled={busy}
        onPress={onCompany}
        testID="fulfillment-company"
      >
        <Text style={styles.secondaryText}>{haiti ? t("fulfillment.delegate") : t("fulfillment.company")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.flexaGreenDeep,
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  meta: { flexDirection: "row", alignItems: "center", gap: 8 },
  cityBlock: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cityLabel: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  cityValue: { fontSize: 14, fontWeight: "800", color: "#0F172A", marginTop: 2 },
  distance: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: colors.flexaEmeraldLight,
    borderRadius: 12,
    padding: 10,
  },
  distanceText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "600", color: colors.flexaGreenDeep },
  privacy: { fontSize: 12, lineHeight: 17, color: "#64748B" },
  error: { fontSize: 12, fontWeight: "700", color: "#B91C1C" },
  primary: {
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  secondary: {
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.flexaEmeraldLight,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: colors.flexaGreenDeep, fontSize: 14, fontWeight: "800" },
  off: { opacity: 0.6 },
});
