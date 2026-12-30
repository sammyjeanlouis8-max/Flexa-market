import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";

/** An error message that always comes with a way to try again. */
export function RetryError({ message, onRetry }: { message: string; onRetry: () => unknown }) {
  const tr = useScreenText();
  return (
    <View style={styles.wrap} accessibilityRole="alert">
      <Text style={styles.text}>{message}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={tr("Retry")} style={styles.button} onPress={() => void onRetry()}>
        <Text style={styles.label}>{tr("Retry")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: 10, padding: 16 },
  text: { color: "#B91C1C", fontSize: 14, lineHeight: 20, textAlign: "center" },
  button: { minHeight: 44, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, borderColor: "#146C43", justifyContent: "center" },
  label: { color: "#146C43", fontSize: 14, fontWeight: "700" },
});
