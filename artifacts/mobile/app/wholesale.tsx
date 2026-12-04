/**
 * Flexa Wholesale — chat-based purchasing (no Wallet bridge).
 * Warehouse/depot = ship_from addresses; sell via office-business / B2B categories.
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
            Buy from wholesale sellers through Messages — agree quantity,
            price, and delivery in chat. Wallet bridge transfers are removed
            from the mobile apps.
          </Text>
        </View>

        <Pressable
          style={styles.cta}
          onPress={() =>
            router.push({
              pathname: "/search",
              params: { category: "office-business", q: "wholesale" },
            } as any)
          }
          testID="wholesale-browse"
        >
          <Feather name="search" size={18} color="#FFFFFF" />
          <Text style={styles.ctaText}>Browse wholesale listings</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() =>
            router.push({
              pathname: "/search",
              params: { category: "office-business", q: "restaurant equipment" },
            } as any)
          }
          testID="wholesale-equipment"
        >
          <Feather name="tool" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Restaurant / depot equipment</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() =>
            router.push({
              pathname: "/sell",
              params: { categorySlug: "office-business" },
            } as any)
          }
          testID="wholesale-sell"
        >
          <Feather name="plus-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Seller registration / add product</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() => router.push({ pathname: "/addresses", params: { kind: "ship_from" } } as any)}
          testID="wholesale-warehouse"
        >
          <Feather name="home" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Warehouses / depots (ship-from)</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() => router.push("/my-listings")}
          testID="wholesale-inventory"
        >
          <Feather name="list" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Inventory (my listings)</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() => router.push("/inbox")}
          testID="wholesale-inbox"
        >
          <Feather name="message-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Buyer ↔ seller messaging</Text>
        </Pressable>

        <Pressable
          style={styles.secondary}
          onPress={() => router.push("/subscription")}
          testID="wholesale-subscription"
        >
          <Feather name="award" size={18} color={colors.flexaGreen} />
          <Text style={styles.secondaryText}>Subscriptions</Text>
        </Pressable>

        <Text style={styles.note}>
          Country filtering follows marketplace Settings country. Stock
          quantities live on listing inventory fields. Historical wallet
          records on the server are unchanged.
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
