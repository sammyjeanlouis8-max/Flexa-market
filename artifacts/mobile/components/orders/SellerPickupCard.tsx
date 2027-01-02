import { useLanguage } from "@/context/LanguageContext";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import colors from "@/constants/colors";

export function SellerPickupCard({
  buyerCity,
  orderStatus,
  onMessage,
}: {
  buyerCity?: string | null;
  orderStatus: string;
  onMessage: () => void;
}) {
  const { t } = useLanguage();
  const status =
    orderStatus === "collected" || orderStatus === "delivered"
      ? t("fulfillment.collected")
      : orderStatus === "arrived"
        ? t("fulfillment.buyerHere")
        : orderStatus === "en_route"
          ? t("fulfillment.buyerWay")
          : t("fulfillment.waiting");
  return (
    <View style={styles.card} testID="seller-pickup-card">
      <Text style={styles.kicker}>{t("fulfillment.order")}</Text>
      <Text style={styles.title}>{status}</Text>
      <Text style={styles.body}>{t("fulfillment.buyerCity")}: {buyerCity || "—"}</Text>
      <View style={styles.strip}>
        <Feather name="message-circle" size={14} color={colors.flexaGreenDeep} />
        <Text style={styles.stripText}>{t("fulfillment.shareHint")}</Text>
      </View>
      <Pressable style={styles.button} onPress={onMessage} testID="seller-pickup-chat">
        <Text style={styles.buttonText}>{t("fulfillment.share")}</Text>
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
    gap: 8,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.flexaGreenDeep,
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 14, fontWeight: "600", color: "#334155" },
  strip: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: colors.flexaEmeraldLight,
    borderRadius: 12,
    padding: 10,
  },
  stripText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.flexaGreenDeep, fontWeight: "600" },
  button: {
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: "#FFFFFF", fontWeight: "800" },
});
