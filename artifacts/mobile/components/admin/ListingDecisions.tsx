import { Alert } from "@/lib/actionAlert";
import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { hasMinRole, isAdminAccessSuspended } from "@/lib/adminAccess";
import { apiRequest } from "@/lib/request";
import { controlCopy } from "@/locales/controlCopy";

type Props = {
  id: number;
  title: string;
  rejected?: boolean;
  disabled?: boolean;
  onComplete: () => void;
};

export function ListingDecisions({ id, title, rejected, disabled, onComplete }: Props) {
  const { user, token } = useAuth();
  const { lang } = useLanguage();
  const labels = controlCopy(lang);
  const phase = useRef<"idle" | "confirming" | "sending">("idle");
  const [busy, setBusy] = useState(false);
  if (
    !token ||
    !hasMinRole(user, "admin") ||
    isAdminAccessSuspended(user) ||
    !Number.isSafeInteger(id) ||
    id <= 0
  )
    return null;

  const confirm = (remove: boolean) => {
    if (phase.current !== "idle" || disabled) return;
    phase.current = "confirming";
    const label = remove ? labels.del : labels.reject;
    Alert.alert(label + " #" + id, title + "\n\n" + (remove ? labels.deletePrompt : labels.rejectPrompt), [
      {
        text: labels.cancel,
        style: "cancel",
        onPress: () => {
          phase.current = "idle";
        },
      },
      {
        text: label,
        style: "destructive",
        onPress: async () => {
          if (phase.current !== "confirming") return;
          phase.current = "sending";
          setBusy(true);
          try {
            if (remove) {
              await apiRequest(`/listings/${id}`, { method: "DELETE", token });
            } else {
              await apiRequest(`/admin/moderation/${id}/reject`, {
                method: "POST",
                token,
                body: { reason: labels.reason },
              });
            }
            onComplete();
            Alert.alert(labels.success, title);
          } catch (error) {
            Alert.alert(labels.failure, error instanceof Error ? error.message : "");
          } finally {
            phase.current = "idle";
            setBusy(false);
          }
        },
      },
    ]);
  };
  return (
    <View style={styles.row}>
      {!rejected && (
        <Pressable
          testID={`admin-reject-${id}`}
          accessibilityRole="button"
          disabled={busy || disabled}
          style={styles.action}
          onPress={() => confirm(false)}
        >
          <Text style={styles.label}>{labels.reject}</Text>
        </Pressable>
      )}
      <Pressable
        testID={`admin-delete-${id}`}
        accessibilityRole="button"
        disabled={busy || disabled}
        style={[styles.action, styles.danger]}
        onPress={() => confirm(true)}
      >
        <Text style={[styles.label, { color: "#fff" }]}>{labels.del}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  action: {
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#B91C1C",
    alignItems: "center",
    flex: 1,
    borderRadius: 11,
    minHeight: 46,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  danger: { backgroundColor: "#9F231C" },
  label: { fontSize: 14, fontWeight: "700", color: "#991B1B" },
});
