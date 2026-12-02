/**
 * Native Wallet / Card FM entry point — disabled for store builds.
 * Historical financial records remain on the server and in Orders.
 * Deep links that previously opened /wallet are redirected here safely.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  useEffect(() => {
    // Soft redirect after a beat so users who landed via deep link understand why.
    const t = setTimeout(() => {
      router.replace("/orders");
    }, 2500);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 24 }]}>
      <View style={styles.card}>
        <Feather name="credit-card" size={28} color="#64748B" />
        <Text style={styles.title}>Wallet unavailable in app</Text>
        <Text style={styles.body}>
          Flexa Wallet, Card FM, recharge, and money transfers are not available
          in the Android or iOS apps. Physical products use Stripe card checkout.
          Past orders and payment history remain in Orders.
        </Text>
        <Pressable style={styles.btn} onPress={() => router.replace("/orders")}>
          <Text style={styles.btnText}>View orders</Text>
        </Pressable>
        <Pressable style={styles.link} onPress={() => router.replace("/")}>
          <Text style={styles.linkText}>Back to home</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 20,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 20,
    gap: 12,
    alignItems: "flex-start",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 14, color: "#475569", lineHeight: 20 },
  btn: {
    marginTop: 8,
    backgroundColor: "#F97316",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  btnText: { color: "#FFFFFF", fontWeight: "800" },
  link: { paddingVertical: 4 },
  linkText: { color: "#64748B", fontWeight: "700" },
});
