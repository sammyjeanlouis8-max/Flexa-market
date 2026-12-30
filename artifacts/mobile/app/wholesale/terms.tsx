import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

/** LEGAL REVIEW REQUIRED — draft operational terms, not counsel-approved escrow/Trade Assurance. */
export default function WholesaleTermsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_titleTerms") || "Wholesale Terms"}
        subtitle={t("wholesale_subtitleTerms") || "Draft for business/legal review — not Trade Assurance"}
      >
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            {tr("Flagged for legal review. Flexa does not advertise escrow, guaranteed refunds, or Alibaba-style Trade Assurance unless that infrastructure is live.")}
          </Text>
        </View>
        {[
          ["Quotation validity", "Quotes expire at the stated date and cannot be paid after expiry without a revision."],
          ["Payment obligations", "Pay only via supported Flexa methods shown on the order screen (Stripe card after quote acceptance). Never send card numbers in chat. Wallet, MonCash, and FM Card are not available on mobile."],
          ["Supplier responsibilities", "Honor accepted quotes; no silent edits after acceptance."],
          ["Delivery", "Estimates are commercial, not platform-guaranteed transit times."],
          ["Cancellation / refunds", "Follow order status rules. No guaranteed refund program unless contractually live."],
          ["Disputes", "Open disputes from the order screen. Admin may review — this is not escrow."],
          ["Prohibited / fraud", "Illegal goods, fraud, and payment circumvention are banned."],
          ["Fees", "Platform and Stripe fees may apply. Seller payouts require verified Stripe Connect when applicable."],
        ].map(([title, body]) => (
          <View key={title} style={styles.block}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        ))}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "#FEF3C7",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  bannerText: { color: "#92400E", fontSize: 13, fontWeight: "600", lineHeight: 18 },
  block: { marginBottom: 14 },
  title: { fontSize: 14, fontWeight: "800", color: T.ink, marginBottom: 4 },
  body: { fontSize: 13, color: T.muted, lineHeight: 18 },
});
