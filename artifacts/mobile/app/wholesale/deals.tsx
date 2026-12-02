import { useLanguage } from "@/context/LanguageContext";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleDealsScreen() {
  const { t } = useLanguage();
  const router = useRouter();

  return (
    <WholesaleSimplePage
      title={t("wholesale_dealsTitle")}
      subtitle={t("wholesale_dealsSubtitle")}
      items={[]}
      empty={t("wholesale_noTrackedDeals") || "No tracked deals"}
      emptyBody={
        t("wholesale_noTrackedDealsBody") ||
        "Wholesale deals close in chat. Flexa does not invent paid deal histories from conversations."
      }
      actions={
        <Pressable style={styles.cta} onPress={() => router.push("/wholesale/inquiries")}>
          <Text style={styles.ctaText}>{t("wholesale_openInquiries") || "Open inquiries"}</Text>
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  cta: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 13 },
});
