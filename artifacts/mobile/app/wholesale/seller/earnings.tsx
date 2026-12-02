import { useLanguage } from "@/context/LanguageContext";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

/**
 * Wholesale is chat-only — closed chats are not verified payments.
 * Never invent revenue, pending payouts, or deal ledgers.
 */
export default function WholesaleSellerEarningsScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  return (
    <WholesaleSimplePage
      title={t("wholesale_earningsTitle")}
      subtitle={t("wholesale_earningsSubtitle") || "Payment tracking is not enabled for Flexa Wholesale."}
      empty={t("wholesale_earningsUntrackedTitle") || "Revenue tracking unavailable"}
      emptyBody={
        t("wholesale_earningsUntrackedBody") ||
        "Buyers negotiate in chat. Closing a conversation does not prove a sale. Flexa Wholesale does not calculate earnings from chats, inquiries, or stock changes."
      }
      items={[]}
      actions={
        <Pressable style={styles.cta} onPress={() => router.push("/wholesale/seller/inquiries" as any)}>
          <Text style={styles.ctaText}>{t("wholesale_openBuyerChats") || "Open buyer chats"}</Text>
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
