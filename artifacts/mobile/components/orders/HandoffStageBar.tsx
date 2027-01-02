import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import colors from "@/constants/colors";

const STEPS = [
  { key: "ready", label: "fulfillment.accept" },
  { key: "accepted", label: "fulfillment.prepare" },
  { key: "preparing", label: "fulfillment.way" },
  { key: "enroute", label: "fulfillment.arrived" },
  { key: "arrived", label: "fulfillment.delivered" },
] as const;

export function HandoffStageBar({ stage }: { stage: string }) {
  const { t } = useLanguage();
  const index = Math.max(0, STEPS.findIndex((step) => step.key === stage));
  const doneThrough = stage === "delivered" ? STEPS.length : index;
  return (
    <View style={styles.row} testID="handoff-stage-bar">
      {STEPS.map((step, i) => {
        const on = i < doneThrough || stage === "delivered";
        const current = step.key === stage;
        return (
          <View key={step.key} style={styles.step}>
            <View style={[styles.dot, (on || current) && styles.dotOn]}>
              <Text style={[styles.num, (on || current) && styles.numOn]}>{i + 1}</Text>
            </View>
            <Text style={[styles.label, (on || current) && styles.labelOn]} numberOfLines={2}>
              {t(step.label)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 4 },
  step: { flex: 1, alignItems: "center", gap: 4 },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  dotOn: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  num: { fontSize: 10, fontWeight: "800", color: "#64748B" },
  numOn: { color: "#FFFFFF" },
  label: { fontSize: 9, fontWeight: "700", color: "#94A3B8", textAlign: "center" },
  labelOn: { color: colors.flexaGreenDeep },
});
