/**
 * Payments settings — Stripe / card checkout only in native apps.
 * Wallet / FM Card / transfer / BNPL / cash agents are not offered here.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";

export default function SettingsPaymentsScreen() {
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
      }
    }, [authLoading, token, router]),
  );

  return (
    <View style={styles.root} testID="settings-payments">
      <AppHeader title="Payments" showBack showCart={false} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <View style={styles.card}>
          <Feather name="credit-card" size={22} color="#FFFFFF" />
          <Text style={styles.cardTitle}>Card checkout (Stripe)</Text>
          <Text style={styles.cardCopy}>
            Physical product and eligible service orders are paid with Stripe
            Checkout in the system browser. Wallet balance, FM Card, transfers,
            recharge, cash-out, and MonCash are not available in the app.
          </Text>
        </View>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/cart")}
          testID="payments-cart"
        >
          <Feather name="shopping-cart" size={18} color={colors.flexaGreen} />
          <Text style={styles.title}>Open cart</Text>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/orders")}
          testID="payments-orders"
        >
          <Feather name="package" size={18} color={colors.flexaGreen} />
          <Text style={styles.title}>Order history</Text>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/wholesale")}
          testID="payments-wholesale"
        >
          <Feather name="message-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.title}>Wholesale (chat purchase)</Text>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/subscription")}
          testID="payments-subscription"
        >
          <Feather name="award" size={18} color={colors.flexaGreen} />
          <Text style={styles.title}>Subscriptions</Text>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>

        <Text style={styles.note}>
          Digital subscriptions and promotions follow Apple / Google billing
          rules where required. No unauthorized payment redirects.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  card: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  cardTitle: { color: "#fff", fontSize: 18, fontWeight: "900" },
  cardCopy: { color: "rgba(255,255,255,0.9)", fontSize: 13, lineHeight: 19 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
  },
  title: { flex: 1, fontWeight: "700", color: colors.light.text },
  note: { fontSize: 12, lineHeight: 18, color: "#94A3B8", marginTop: 4 },
});
