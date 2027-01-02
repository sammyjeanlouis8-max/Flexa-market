import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import colors from "@/constants/colors";

const STEPS = [
  { key: "ready", label: "Ready" },
  { key: "en_route", label: "On the way" },
  { key: "arrived", label: "Arrived" },
  { key: "collected", label: "Picked up" },
] as const;

export function BuyerPickupCard({
  sellerCity,
  orderStatus,
  busy,
  onMessage,
  onUpdate,
}: {
  sellerCity?: string | null;
  orderStatus: string;
  busy?: boolean;
  onMessage: () => void;
  onUpdate: (status: "en_route" | "arrived" | "collected") => void;
}) {
  const current =
    orderStatus === "collected" || orderStatus === "delivered"
      ? 3
      : orderStatus === "arrived"
        ? 2
        : orderStatus === "en_route"
          ? 1
          : 0;
  const next =
    current === 0 ? "en_route" : current === 1 ? "arrived" : current === 2 ? "collected" : null;
  const nextLabel =
    next === "en_route" ? "I am on the way" : next === "arrived" ? "I arrived" : next === "collected" ? "I picked it up" : null;

  return (
    <View style={styles.card} testID="buyer-pickup-card">
      <Text style={styles.kicker}>Pickup</Text>
      <Text style={styles.title}>Seller city</Text>
      <Text style={styles.city}>{sellerCity || "City not listed"}</Text>
      <View style={styles.strip}>
        <Feather name="lock" size={14} color={colors.flexaGreenDeep} />
        <Text style={styles.stripText}>The exact address is not shown here. Ask for it in chat when you are ready.</Text>
      </View>
      <View style={styles.steps}>
        {STEPS.map((step, index) => (
          <View key={step.key} style={styles.step}>
            <View style={[styles.dot, index <= current && styles.dotOn]}>
              <Text style={[styles.dotText, index <= current && styles.dotTextOn]}>{index + 1}</Text>
            </View>
            <Text style={[styles.stepLabel, index <= current && styles.stepLabelOn]}>{step.label}</Text>
          </View>
        ))}
      </View>
      <Pressable style={styles.secondary} onPress={onMessage} testID="pickup-message-seller">
        <Text style={styles.secondaryText}>Message seller</Text>
      </Pressable>
      {next && nextLabel ? (
        <Pressable
          style={[styles.primary, busy && { opacity: 0.6 }]}
          disabled={busy}
          onPress={() => onUpdate(next)}
          testID="pickup-next"
        >
          <Text style={styles.primaryText}>{nextLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.flexaGreenDeep,
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  title: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  city: { fontSize: 20, fontWeight: "800", color: "#0F172A" },
  strip: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: colors.flexaEmeraldLight,
    borderRadius: 12,
    padding: 10,
  },
  stripText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.flexaGreenDeep, fontWeight: "600" },
  steps: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  step: { flex: 1, alignItems: "center", gap: 4 },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  dotOn: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  dotText: { fontSize: 11, fontWeight: "800", color: "#64748B" },
  dotTextOn: { color: "#FFFFFF" },
  stepLabel: { fontSize: 10, fontWeight: "700", color: "#94A3B8", textAlign: "center" },
  stepLabelOn: { color: colors.flexaGreenDeep },
  secondary: {
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.flexaEmeraldLight,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: colors.flexaGreenDeep, fontWeight: "800" },
  primary: {
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});
