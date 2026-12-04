/**
 * Payments settings — native apps do not expose FM Wallet / MonCash / FM Card.
 * Point sellers/buyers to supported mobile payment paths only.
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
    <View style={styles.root}>
      <AppHeader title="Payments" showBack showCart={false} />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={styles.card}>
          <Feather name="info" size={18} color="#fff" />
          <Text style={styles.cardTitle}>Mobile payments</Text>
          <Text style={styles.cardBody}>
            FM Wallet, recharge, transfers, FM Card, and MonCash are available on Flexa Market Web
            only. Use card checkout and in-app boost purchases where supported on mobile.
          </Text>
        </View>
        {[
          { title: "Subscription", href: "/subscription", icon: "award" as const },
          { title: "My Active Boosts", href: "/my-boosts", icon: "zap" as const },
          { title: "Orders", href: "/orders", icon: "package" as const },
          { title: "Help & Support", href: "/support", icon: "help-circle" as const },
        ].map((item) => (
          <Pressable
            key={item.href}
            style={styles.row}
            onPress={() => router.push(item.href as any)}
            testID={`payments-link-${item.href.replace(/\//g, "")}`}
          >
            <Feather name={item.icon} size={18} color={colors.flexaGreen} />
            <Text style={styles.title}>{item.title}</Text>
            <Feather name="chevron-right" size={18} color="#94A3B8" />
          </Pressable>
        ))}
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
    marginBottom: 14,
    gap: 8,
  },
  cardTitle: { color: "#fff", fontSize: 16, fontWeight: "800" },
  cardBody: { color: "rgba(255,255,255,0.92)", fontSize: 13, lineHeight: 18 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: { flex: 1, fontWeight: "700", color: "#0F172A" },
});
