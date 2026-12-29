import React from "react";
import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useControlUI } from "./ControlUI";

export function ModuleMetric({ label, value, icon = "grid", pending, active, onPress, testID }: {
  label: string; value: unknown; icon?: React.ComponentProps<typeof Feather>["name"]; pending?: boolean; active?: boolean; onPress?: () => void; testID?: string;
}) {
  const c = useControlUI();
  const display = typeof value === "number" ? value.toLocaleString() : typeof value === "string" ? value : "—";
  const tone = pending ? c.amber : c.green;
  const tint = pending ? (c.isDark ? "#43321A" : "#FFF1D8") : c.mint;
  const content = <>
    <View style={[styles.icon, { backgroundColor: tint }]}><Feather name={icon} size={17} color={tone}/></View>
    <View style={{ flex: 1, gap: 1 }}>
      <Text style={[styles.value, { color: tone }]} numberOfLines={1} adjustsFontSizeToFit>{display}</Text>
      <Text style={[styles.label, { color: c.muted }]} numberOfLines={2}>{label}</Text>
    </View>
    {onPress && <Feather name="chevron-right" size={15} color={c.muted}/>}
  </>;
  const style = [styles.tile, { backgroundColor: active ? c.mint : c.card, borderColor: active ? c.green : c.border }];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${display}`} testID={testID} style={style} onPress={onPress}>{content}</Pressable>
    : <View testID={testID} style={style}>{content}</View>;
}
const styles = StyleSheet.create({
  tile: { width: "48%", flexGrow: 1, minHeight: 68, borderRadius: 14, borderWidth: 1, padding: 10, gap: 9, flexDirection: "row", alignItems: "center" },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 12, lineHeight: 15, fontWeight: "600" },
  value: { fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
