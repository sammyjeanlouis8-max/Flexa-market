/**
 * Visible owner management action strip — Add / Edit / Delete / Publish / …
 * Only renders buttons the parent wires; ownership checks stay in the caller.
 */
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

export type OwnerManageAction =
  | "add"
  | "edit"
  | "delete"
  | "publish"
  | "unpublish"
  | "activate"
  | "deactivate"
  | "preview"
  | "photos"
  | "archive"
  | "restore"
  | "sold_out"
  | "available";

const LABELS: Record<OwnerManageAction, string> = {
  add: "Add",
  edit: "Edit",
  delete: "Delete",
  publish: "Publish",
  unpublish: "Unpublish",
  activate: "Activate",
  deactivate: "Deactivate",
  preview: "Preview",
  photos: "Manage Photos",
  archive: "Archive",
  restore: "Restore",
  sold_out: "Sold out",
  available: "Available",
};

type Props = {
  actions: Array<{
    key: OwnerManageAction;
    onPress: () => void;
    disabled?: boolean;
    label?: string;
  }>;
  busy?: boolean;
  accent?: string;
  danger?: string;
};

export function OwnerManageBar({
  actions,
  busy,
  accent = "#146C43",
  danger = "#B91C1C",
}: Props) {
  if (!actions.length) return null;
  return (
    <View style={styles.wrap}>
      {busy ? <ActivityIndicator color={accent} style={{ marginRight: 6 }} /> : null}
      {actions.map((a) => {
        const isDanger = a.key === "delete" || a.key === "sold_out";
        return (
          <Pressable
            key={a.key}
            style={[
              styles.chip,
              { borderColor: isDanger ? danger : accent },
              a.disabled || busy ? { opacity: 0.45 } : null,
            ]}
            disabled={a.disabled || busy}
            onPress={a.onPress}
            accessibilityRole="button"
            accessibilityLabel={a.label || LABELS[a.key]}
          >
            <Text style={[styles.chipText, { color: isDanger ? danger : accent }]}>
              {a.label || LABELS[a.key]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "#fff",
  },
  chipText: {
    fontWeight: "800",
    fontSize: 12,
  },
});
