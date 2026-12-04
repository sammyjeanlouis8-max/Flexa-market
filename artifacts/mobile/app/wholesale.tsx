/**
 * Flexa Wholesale — chat-based purchasing (no Wallet bridge in the native apps).
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";

export default function WholesaleHubScreen() {
  const router = useRouter();

  return (
    <View style={styles.root} testID="wholesale-hub">
      <AppHeader title="Flexa Wholesale" showBack showBrand={false} />
      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.hero}>
          <Feather name="package" size={28} color={colors.flexaGreen} />
          <Text style={styles.title}>Chat-based wholesale</Text>
          <Text style={styles.copy}>
            Wholesale buying happens through secure in-app messaging with
            sellers — not Wallet transfers. Browse wholesale categories, open a
            conversation, and confirm quantity and delivery with the seller.
          </Text>
        </View>

        <Pressable
          style={styles.cta}
          onPress={() =>
            router.push({
              pathname: "/search",
              params: { category: "wholesale", q: "wholesale" },
            } as any)
          }
          testID="wholesale-browse"
        >
          <Feather name="search" size={18} color="#FFFFFF" />
          <Text style={styles.ctaText}>Browse wholesale listings</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() => router.push("/inbox")}
          testID="wholesale-inbox"
        >
          <Feather name="message-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Open Messages</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() => router.push("/support")}
          testID="wholesale-support"
        >
          <Feather name="help-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Wholesale support</Text>
        </Pressable>

        <Text style={styles.note}>
          Wallet bridge / cross-app money transfer is removed from the mobile
          apps. Historical wallet records on the server are unchanged.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  pad: { padding: 20, gap: 12, paddingBottom: 40 },
  hero: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 20,
    gap: 10,
  },
  title: { fontSize: 20, fontWeight: "800", color: "#0F172A" },
  copy: { fontSize: 14, lineHeight: 21, color: "#64748B" },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingVertical: 14,
  },
  ctaText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  secondaryText: { color: colors.flexaGreen, fontWeight: "700", fontSize: 14 },
  note: { marginTop: 8, fontSize: 12, lineHeight: 18, color: "#94A3B8" },
});
