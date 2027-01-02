import { useLanguage } from "@/context/LanguageContext";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import colors from "@/constants/colors";

export function DeliveryAfterOrderNotice({ haiti }: { haiti?: boolean }) {
  const { t } = useLanguage();
  return (
    <View style={styles.card} testID="delivery-after-order-notice">
      <View style={styles.head}>
        <View style={styles.icon}>
          <Feather name="truck" size={16} color={colors.flexaGreenDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("fulfillment.delivery")}</Text>
          <Text style={styles.sub}>{t("fulfillment.after")}</Text>
        </View>
      </View>
      <Text style={styles.body}>
        {t("fulfillment.how")}
      </Text>
      <Text style={styles.body}>
        {t("fulfillment.privacy")}
      </Text>
      {haiti ? (
        <Text style={styles.haiti}>{t("fulfillment.fm")}</Text>
      ) : null}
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
    marginVertical: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 15, fontWeight: "800", color: colors.flexaGreenDeep },
  sub: { fontSize: 12, fontWeight: "700", color: "#64748B", marginTop: 1 },
  body: { fontSize: 13, lineHeight: 18, color: "#475569" },
  haiti: { fontSize: 12, lineHeight: 17, fontWeight: "700", color: colors.flexaGreen },
});
