/**
 * Shown for every former native Wallet / FM Card / transfer / cash-out route.
 * Wallet remains on the website + backend records; it is not offered in the app.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";

type Props = {
  title?: string;
  /** Extra CTA under primary actions */
  extraAction?: { label: string; href: string };
};

export function WalletUnavailable({
  title = "Wallet not available in the app",
  extraAction,
}: Props) {
  const router = useRouter();

  return (
    <View style={styles.root} testID="wallet-unavailable">
      <AppHeader title="Payments" showBack showBrand={false} showCart={false} />
      <View style={styles.body}>
        <View style={styles.iconWrap}>
          <Feather name="slash" size={36} color={colors.flexaOrange} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.copy}>
          Flexa Wallet, FM Card, transfers, recharge, cash-out, and MonCash are
          not available in the iOS or Android apps. Physical orders use Stripe
          Checkout. Wholesale purchases use in-app messaging with sellers.
        </Text>
        <Pressable
          style={styles.primary}
          onPress={() => router.replace("/")}
          testID="wallet-unavailable-home"
        >
          <Text style={styles.primaryText}>Back to Home</Text>
        </Pressable>
        <Pressable
          style={styles.secondary}
          onPress={() => router.push("/support")}
          testID="wallet-unavailable-support"
        >
          <Text style={styles.secondaryText}>Contact Support</Text>
        </Pressable>
        {extraAction ? (
          <Pressable
            style={styles.secondary}
            onPress={() => router.push(extraAction.href as any)}
            testID="wallet-unavailable-extra"
          >
            <Text style={styles.secondaryText}>{extraAction.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  body: { flex: 1, padding: 24, gap: 14, justifyContent: "center" },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FFF7ED",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
    textAlign: "center",
  },
  copy: {
    fontSize: 14,
    lineHeight: 21,
    color: "#64748B",
    textAlign: "center",
  },
  primary: {
    marginTop: 8,
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  secondary: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  secondaryText: { color: colors.flexaGreen, fontWeight: "700", fontSize: 14 },
});
