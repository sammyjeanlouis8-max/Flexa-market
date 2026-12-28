import React from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { restrictionNotice, type RestrictionState } from "@/lib/restrictionNotice";

export function AccountRestrictionNotice({ state, language, onSupport, bottomInset }: { state: RestrictionState; language: string; onSupport: () => void; bottomInset: number }) {
  const notice = restrictionNotice(state, language);
  return <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]} testID="chat-account-restriction" accessibilityLiveRegion="polite">
    <View style={styles.card}>
      <View style={styles.titleRow}><Feather name="alert-circle" size={18} color="#92400e" /><Text style={styles.title}>{notice.title}</Text></View>
      <Text style={styles.text}>{notice.action}</Text>
      <Text testID="chat-account-restriction-reason" style={[styles.text, styles.reason]}>{notice.reason}</Text>
      {notice.expires ? <Text style={styles.text}>{notice.expires}</Text> : null}
      <Pressable accessibilityRole="button" onPress={onSupport} style={styles.button} testID="chat-account-restriction-support"><Text style={styles.buttonText}>{notice.support}</Text></Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: "#fff", padding: 8 },
  card: { padding: 12, borderWidth: 1, borderColor: "#facc75", backgroundColor: "#fffbeb", borderRadius: 16, gap: 7 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  title: { fontSize: 15, fontWeight: "700", color: "#92400e", flex: 1 },
  text: { fontSize: 13, lineHeight: 19, color: "#92400e" },
  reason: { fontWeight: "600" },
  button: { minHeight: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#d97706", borderRadius: 10, padding: 8 },
  buttonText: { fontWeight: "700", color: "#92400e", textAlign: "center" },
});
