/**
 * Order confirmation after successful POST /api/cart/checkout.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CheckoutOrder } from "@/lib/checkoutApi";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function CheckoutSuccessScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { orders: ordersRaw, deliveryTotal: deliveryRaw } = useLocalSearchParams<{
    orders?: string;
    deliveryTotal?: string;
  }>();

  const orders: CheckoutOrder[] = useMemo(() => {
    try {
      const parsed = JSON.parse(String(ordersRaw || "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [ordersRaw]);

  const deliveryTotal = Number(deliveryRaw || 0) || 0;
  const productTotal = orders.reduce((s, o) => s + Number(o.amount || 0), 0);
  const grandTotal = Math.round((productTotal + deliveryTotal) * 100) / 100;
  const firstOrderId = orders[0]?.txId;

  const nextSteps = useMemo(
    () => [
      {
        key: "track",
        label: "Track order",
        icon: "navigation" as const,
        filled: true,
        testID: "auto-checkout-success-255adede",
        onPress: () =>
          router.replace(firstOrderId ? `/orders/${firstOrderId}` : "/orders"),
      },
      {
        key: "orders",
        label: "All orders",
        icon: "package" as const,
        filled: false,
        testID: "auto-checkout-success-ece8e605",
        onPress: () => router.replace("/orders"),
      },
      {
        key: "shop",
        label: "Keep shopping",
        icon: "shopping-bag" as const,
        filled: false,
        testID: "auto-checkout-success-1f98325b",
        onPress: () => router.replace("/search"),
      },
      {
        key: "home",
        label: "Home",
        icon: "home" as const,
        filled: false,
        testID: "auto-checkout-success-home",
        onPress: () => router.replace("/(tabs)"),
      },
    ],
    [router, firstOrderId],
  );

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 24) + 24,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + 16 }]}
        >
          <View style={styles.celebrateRing}>
            <Feather name="check-circle" size={44} color="#FFFFFF" />
          </View>
          <Text style={styles.heroEyebrow}>Payment complete</Text>
          <Text style={styles.heroTitle}>Order confirmed</Text>
          <Text style={styles.heroSub}>
            {orders.length || 0} item(s) paid with card (Stripe)
          </Text>
          {deliveryTotal > 0 ? (
            <View style={styles.shipBadge}>
              <Feather name="truck" size={12} color={MINT} />
              <Text style={styles.shipBadgeText}>Shipping ${deliveryTotal.toFixed(2)}</Text>
            </View>
          ) : null}
          {orders.length > 0 ? (
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>${grandTotal.toFixed(2)}</Text>
              <Text style={styles.heroStatLabel}>Total paid</Text>
            </View>
          ) : null}
        </LinearGradient>

        <View style={styles.body}>
          {orders.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>Order summary</Text>
              <View style={styles.list}>
                {orders.map((o) => (
                  <Pressable
                    testID="auto-checkout-success-14db458b"
                    key={o.txId}
                    style={styles.row}
                    onPress={() => router.push(`/orders/${o.txId}`)}
                  >
                    <View style={styles.pkg}>
                      <Feather name="package" size={18} color={ORANGE} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {o.title}
                      </Text>
                      <Text style={styles.rowMeta}>
                        #{o.txId} · ${Number(o.amount).toFixed(2)}
                        {(o.deliveryFee ?? 0) > 0
                          ? ` · ship $${Number(o.deliveryFee).toFixed(2)}`
                          : ""}
                      </Text>
                    </View>
                    <Text style={styles.paid}>Paid</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.totals}>
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>Products</Text>
                  <Text style={styles.feeValue}>${productTotal.toFixed(2)}</Text>
                </View>
                {deliveryTotal > 0 ? (
                  <View style={styles.feeRow}>
                    <Text style={styles.feeLabel}>Shipping</Text>
                    <Text style={styles.feeValue}>${deliveryTotal.toFixed(2)}</Text>
                  </View>
                ) : null}
                <View style={styles.feeRow}>
                  <Text style={styles.totalLabel}>Total paid</Text>
                  <Text style={styles.totalValue}>${grandTotal.toFixed(2)}</Text>
                </View>
              </View>
            </>
          ) : null}

          <Text style={styles.sectionLabel}>What's next</Text>
          <View style={styles.quickGrid}>
            {nextSteps.map((step) => (
              <Pressable
                key={step.key}
                testID={step.testID}
                style={[styles.quickTile, step.filled && styles.quickTileFilled]}
                onPress={step.onPress}
              >
                <Feather
                  name={step.icon}
                  size={20}
                  color={step.filled ? "#fff" : FOREST}
                />
                <Text
                  style={[styles.quickLabel, step.filled && styles.quickLabelFilled]}
                  numberOfLines={2}
                >
                  {step.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    paddingHorizontal: 20,
    paddingBottom: 22,
    alignItems: "center",
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  celebrateRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 24, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroSub: {
    fontSize: 14,
    color: "rgba(255,255,255,0.88)",
    marginTop: 6,
    textAlign: "center",
  },
  shipBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 10,
  },
  shipBadgeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  heroStat: {
    marginTop: 14,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  heroStatValue: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  heroStatLabel: { fontSize: 11, fontWeight: "700", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  body: { paddingHorizontal: 16, paddingTop: 16 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 8,
    marginLeft: 4,
  },
  list: { width: "100%", gap: 8, marginBottom: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  pkg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#FFF7ED",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  rowMeta: { fontSize: 12, color: "#64748B", marginTop: 2 },
  paid: {
    fontSize: 11,
    fontWeight: "800",
    color: "#047857",
    backgroundColor: MINT,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
  },
  totals: {
    width: "100%",
    marginBottom: 18,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    gap: 8,
  },
  feeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  feeLabel: { color: "#64748B", fontSize: 13, fontWeight: "600" },
  feeValue: { color: "#0F172A", fontSize: 14, fontWeight: "800" },
  totalLabel: { color: "#0F172A", fontSize: 15, fontWeight: "900" },
  totalValue: { color: ORANGE, fontSize: 18, fontWeight: "900" },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  quickTile: {
    width: "47%",
    flexGrow: 1,
    minHeight: 84,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  quickTileFilled: {
    backgroundColor: FOREST_DARK,
    borderColor: FOREST_DARK,
  },
  quickLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: FOREST_DARK,
    textAlign: "center",
  },
  quickLabelFilled: { color: "#FFFFFF" },
});