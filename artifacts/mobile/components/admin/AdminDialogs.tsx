import { Alert } from "@/lib/actionAlert";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";
import { REASON_MAX, reasonReady } from "@/lib/adminReason";
import { ControlSheet, useControlUI } from "./ControlUI";

type Ask = { title: string; onSubmit: (reason: string) => void };

/** Confirmation and written-reason prompts shared by the admin screens. */
export function useAdminDialogs(busy = false) {
  const tr = useScreenText();
  const c = useControlUI();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");

  const confirm = useCallback(
    (message: string, onConfirm: () => void) =>
      Alert.alert(tr("Confirm"), message, [
        { text: tr("Cancel"), style: "cancel" },
        { text: tr("Continue"), style: "destructive", onPress: onConfirm },
      ]),
    [tr],
  );
  const askReason = useCallback((title: string, onSubmit: (reason: string) => void) => {
    setReason("");
    setAsk({ title, onSubmit });
  }, []);
  const closeReason = useCallback(() => setAsk(null), []);

  const ready = !busy && reasonReady(reason);
  const reasonSheet = ask ? (
    <ControlSheet compact title={tr("Reason")} close={() => { if (!busy) closeReason(); }}>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: "700" }}>{ask.title}</Text>
      <Text style={{ color: c.muted, lineHeight: 20 }}>
        {tr("Write a clear reason. The person concerned or the team may read it.")}
      </Text>
      <TextInput
        testID="admin-reason-input"
        accessibilityLabel={tr("Reason")}
        placeholder={tr("Reason")}
        placeholderTextColor={c.muted}
        style={[s.input, { color: c.text, borderColor: c.border, backgroundColor: c.input }]}
        multiline
        maxLength={REASON_MAX}
        editable={!busy}
        value={reason}
        onChangeText={setReason}
      />
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[s.button, { backgroundColor: c.chip }]}
          onPress={closeReason}
        >
          <Text style={[s.label, { color: c.text }]}>{tr("Cancel")}</Text>
        </Pressable>
        <Pressable
          testID="admin-reason-submit"
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          style={[s.button, s.danger, !ready && { opacity: 0.45 }]}
          onPress={() => ask.onSubmit(reason.trim())}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={[s.label, { color: "#fff" }]}>{tr("Confirm")}</Text>}
        </Pressable>
      </View>
    </ControlSheet>
  ) : null;

  return { confirm, askReason, closeReason, reasonSheet };
}

const s = StyleSheet.create({
  input: { minHeight: 96, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  danger: { backgroundColor: "#B42318" },
  label: { fontSize: 15, fontWeight: "700" },
});
