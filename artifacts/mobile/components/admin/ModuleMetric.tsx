import React from "react";
import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";
import { TileIcon, useControlUI } from "./ControlUI";

export function ModuleMetric({ label: rawLabel, value, icon = "grid", pending, onPress, testID }: {
  label: string; value: unknown; icon?: React.ComponentProps<typeof Feather>["name"]; pending?: boolean; onPress?: () => void; testID?: string;
}) {
  const c = useControlUI();
  const tr = useScreenText();
  const label = tr(rawLabel);
  const display = typeof value === "number" || typeof value === "string" ? String(value) : "—";
  const content = <>
    <View style={styles.top}><TileIcon name={icon} amber={pending}/>{onPress && <Feather name="chevron-right" size={18} color={c.muted}/>}</View>
    <Text style={[styles.label,{color:c.muted}]} numberOfLines={2}>{label}</Text>
    <Text style={[styles.value,{color:pending ? c.amber : c.green}]} numberOfLines={1} adjustsFontSizeToFit>{display}</Text>
  </>;
  const style=[styles.tile,{backgroundColor:c.card,borderColor:c.border}];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${display}`} testID={testID} style={style} onPress={onPress}>{content}</Pressable>
    : <View testID={testID} style={style}>{content}</View>;
}
const styles=StyleSheet.create({
  tile:{width:"47%",flexGrow:1,minHeight:108,borderRadius:14,borderWidth:1,padding:12,gap:6},
  top:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  label:{fontSize:12,fontWeight:"700"},value:{fontSize:25,fontWeight:"900"},
});
