import { useLanguage } from "@/context/LanguageContext";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleQuoteDetailScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const quoteId = useMemo(() => {
    const raw = Array.isArray(params.id) ? params.id[0] : params.id;
    return raw || "—";
  }, [params.id]);

  return (
    <WholesaleGate>
      <WholesaleShell
        title={`${t("wholesale_quoteTitle")} #${quoteId}`}
        subtitle={t("wholesale_quoteSubtitle")}
      >
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>
            {t("wholesale_quoteUnavailable") || "Quote detail unavailable"}
          </Text>
          <Text style={styles.emptyBody}>
            {t("wholesale_quoteUnavailableBody") ||
              "Flexa Wholesale does not store fabricated quote ledgers. Continue negotiation in Market chat with the supplier."}
          </Text>
        </View>

        <View style={styles.ctas}>
          <Pressable style={styles.primary} onPress={() => router.push("/(tabs)/inbox" as any)}>
            <Text style={styles.primaryText}>{t("wholesale_openInbox") || "Open inbox"}</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => router.push("/wholesale/inquiries")}>
            <Text style={styles.secondaryText}>{t("wholesale_openInquiries") || "Open inquiries"}</Text>
          </Pressable>
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: "center",
    paddingVertical: 36,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: T.line,
    borderRadius: 16,
    backgroundColor: T.white,
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { marginTop: 6, fontSize: 13, color: T.muted, textAlign: "center", lineHeight: 18 },
  ctas: { marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  primary: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  primaryText: { color: T.white, fontWeight: "800", fontSize: 13 },
  secondary: {
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  secondaryText: { color: T.ink, fontWeight: "800", fontSize: 13 },
});
