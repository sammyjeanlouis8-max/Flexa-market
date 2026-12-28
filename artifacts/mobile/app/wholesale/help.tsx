import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleHelpScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const links = [
    {
      title: t("wholesale_linkSearchTitle") || "Search depot stock",
      href: "/wholesale/search",
      meta: t("wholesale_linkSearchMeta") || "Country-locked catalog",
    },
    {
      title: t("wholesale_linkMapTitle") || "Warehouse map",
      href: "/wholesale/map",
      meta: t("wholesale_linkMapMeta") || "Native GPS depots",
    },
    {
      title: t("wholesale_linkPickupTitle") || "Depot pickup",
      href: "/wholesale/pickup",
      meta: t("wholesale_linkPickupMeta") || "Verified warehouses",
    },
    {
      title: t("wholesale_linkInquiriesTitle") || "Inquiries & quotes",
      href: "/wholesale/inquiries",
      meta: t("wholesale_linkInquiriesMeta") || "Chat-only negotiation",
    },
    {
      title: t("wholesale_linkOnboardingTitle") || "Seller onboarding",
      href: "/wholesale/seller/onboarding",
      meta: t("wholesale_linkOnboardingMeta") || "Business + warehouse",
    },
    {
      title: t("wholesale_linkVerificationTitle") || "Seller verification",
      href: "/wholesale/verification",
      meta: t("wholesale_linkVerificationMeta") || "Documents & depots",
    },
  ];

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_titleHelp") || "Help"}
        subtitle={t("wholesale_subtitleHelp") || "Flexa Wholesale is chat-only — no cart or Buy Now"}
      >
        <Text style={styles.body}>
          {t("wholesale_helpBody")
            || "Buyers only see products from verified, active warehouses in their account country. Sellers living abroad can sell in a country only after that country’s warehouse is verified. Media uploads use the native Photo Picker and camera; at least one photo is required to publish (videos are stored separately and do not count)."}
        </Text>
        <View style={styles.list}>
          {links.map((item) => (
            <Pressable testID="auto-help-8db53c88" key={item.href} style={styles.row} onPress={() => router.push(item.href as any)}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.meta}>{item.meta}</Text>
            </Pressable>
          ))}
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  body: { color: T.ink, fontSize: 14, lineHeight: 21, marginBottom: 16 },
  list: { gap: 10 },
  row: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.line,
    padding: 14,
  },
  title: { color: T.ink, fontWeight: "800", fontSize: 15 },
  meta: { color: T.muted, marginTop: 4, fontSize: 12, fontWeight: "600" },
});
