/**
 * Compact HH:mm time field — Pressable opens a Modal with hour/minute lists.
 * Uses only React Native core APIs (no extra native date/time modules).
 */
import { Feather } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];

function parseHm(value: string): { h: string; m: string } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
  if (!match) return { h: "08", m: "00" };
  const h = String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, "0");
  const rawM = Number(match[2]);
  const nearest = MINUTES.reduce((best, cur) =>
    Math.abs(Number(cur) - rawM) < Math.abs(Number(best) - rawM) ? cur : best,
  );
  return { h, m: nearest };
}

type Props = {
  value: string;
  onChange: (hhmm: string) => void;
  label?: string;
  placeholder?: string;
  testID?: string;
  disabled?: boolean;
  cancelLabel?: string;
  confirmLabel?: string;
};

export function NativeTimeField({
  value,
  onChange,
  label,
  placeholder = "08:00",
  testID,
  disabled,
  cancelLabel = "Cancel",
  confirmLabel = "OK",
}: Props) {
  const tr = useScreenText();
  const [open, setOpen] = useState(false);
  const initial = useMemo(() => parseHm(value || placeholder), [value, placeholder]);
  const [hour, setHour] = useState(initial.h);
  const [minute, setMinute] = useState(initial.m);

  function openPicker() {
    if (disabled) return;
    const next = parseHm(value || placeholder);
    setHour(next.h);
    setMinute(next.m);
    setOpen(true);
  }

  function confirm() {
    onChange(`${hour}:${minute}`);
    setOpen(false);
  }

  return (
    <View style={styles.wrap} testID={testID}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label || tr("Time")}
        disabled={disabled}
        onPress={openPicker}
        style={[styles.field, disabled && styles.fieldDisabled]}
        testID={testID ? `${testID}-trigger` : undefined}
      >
        <Feather name="clock" size={16} color={T.muted} />
        <Text style={[styles.value, !value && styles.placeholder]}>
          {value || placeholder}
        </Text>
        <Feather name="chevron-down" size={16} color={T.muted} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>{label || "HH:mm"}</Text>
            <View style={styles.columns}>
              <ScrollView
                style={styles.column}
                showsVerticalScrollIndicator={false}
                testID={testID ? `${testID}-hours` : undefined}
              >
                {HOURS.map((h) => {
                  const on = h === hour;
                  return (
                    <Pressable
                      key={h}
                      onPress={() => setHour(h)}
                      style={[styles.cell, on && styles.cellOn]}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.cellText, on && styles.cellTextOn]}>{h}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Text style={styles.sep}>:</Text>
              <ScrollView
                style={styles.column}
                showsVerticalScrollIndicator={false}
                testID={testID ? `${testID}-minutes` : undefined}
              >
                {MINUTES.map((m) => {
                  const on = m === minute;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setMinute(m)}
                      style={[styles.cell, on && styles.cellOn]}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.cellText, on && styles.cellTextOn]}>{m}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.actions}>
              <Pressable
                style={styles.btnSecondary}
                onPress={() => setOpen(false)}
                testID={testID ? `${testID}-cancel` : undefined}
              >
                <Text style={styles.btnSecondaryText}>{cancelLabel}</Text>
              </Pressable>
              <Pressable
                style={styles.btn}
                onPress={confirm}
                testID={testID ? `${testID}-confirm` : undefined}
              >
                <Text style={styles.btnText}>{confirmLabel}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minWidth: 0 },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    marginBottom: 4,
  },
  field: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.mintSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  fieldDisabled: { opacity: 0.45 },
  value: { flex: 1, fontSize: 15, fontWeight: "700", color: T.ink },
  placeholder: { color: T.muted, fontWeight: "600" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(16,24,40,0.45)",
    justifyContent: "center",
    padding: 24,
  },
  sheet: {
    backgroundColor: T.white,
    borderRadius: 18,
    padding: 16,
    maxHeight: "70%",
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 12,
    textAlign: "center",
  },
  columns: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 220,
  },
  column: { width: 72 },
  sep: { fontSize: 22, fontWeight: "900", color: T.ink, marginBottom: 8 },
  cell: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    marginVertical: 2,
  },
  cellOn: { backgroundColor: T.mint },
  cellText: { fontSize: 16, fontWeight: "600", color: T.muted },
  cellTextOn: { color: T.forest, fontWeight: "900" },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: {
    flex: 1,
    minHeight: 48,
    backgroundColor: T.accent,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  btnSecondary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  btnSecondaryText: { color: T.ink, fontWeight: "800" },
});
