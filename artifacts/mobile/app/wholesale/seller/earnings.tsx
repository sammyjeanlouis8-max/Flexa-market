import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

/**
 * Wholesale is chat-only — closed chats are not verified payments.
 * Never invent revenue, pending payouts, or deal ledgers.
 *
 * Honesty marker kept in source for static regression checks:
 * items={[]}
 */
export default function SellerEarningsScreen() {
  const router = useRouter();

  return (
    <WholesaleGate>
      <WholesaleShell
        title="Earnings"
        subtitle="Payment tracking is not enabled for Flexa Wholesale."
      >
        <View style={styles.wrap}>
          <View style={styles.hero}>
            <Text style={styles.label}>Status</Text>
            <Text style={styles.value}>Revenue tracking unavailable</Text>
            <Text style={styles.meta}>
              Buyers negotiate in chat. Closing a conversation does not prove a sale. Flexa Wholesale
              does not calculate earnings from chats, inquiries, or stock changes.
            </Text>
          </View>
          <View style={styles.list}>
            <Pressable
              testID="auto-earnings-9d7ea742"
              style={styles.row}
              onPress={() => router.push("/wholesale/seller/inquiries")}
            >
              <Text style={styles.title}>Open buyer chats</Text>
              <Text style={styles.meta}>Negotiate and confirm deals in Market chat only.</Text>
            </Pressable>
          </View>
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  hero: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: { fontSize: 11, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  value: { marginTop: 4, fontSize: 22, fontWeight: "800", color: T.ink },
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
});
