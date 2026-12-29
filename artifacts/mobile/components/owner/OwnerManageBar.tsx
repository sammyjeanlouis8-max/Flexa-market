/**
 * Visible owner management action strip — Add / Edit / Delete / Publish / …
 * Only renders buttons the parent wires; ownership checks stay in the caller.
 */
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { useScreenText } from "@/hooks/useScreenText";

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

const FALLBACK_LABELS: Record<OwnerManageAction, string> = {
  add: "Add",
  edit: "Edit",
  delete: "Delete",
  publish: "Publish",
  unpublish: "Unpublish",
  activate: "Activate",
  deactivate: "Deactivate",
  preview: "Preview",
  photos: "Manage photos",
  archive: "Archive",
  restore: "Restore",
  sold_out: "Sold out",
  available: "Available",
};

const I18N_KEYS: Record<OwnerManageAction, string> = {
  add: "ownerManage_add",
  edit: "ownerManage_edit",
  delete: "ownerManage_delete",
  publish: "ownerManage_publish",
  unpublish: "ownerManage_unpublish",
  activate: "ownerManage_activate",
  deactivate: "ownerManage_deactivate",
  preview: "ownerManage_preview",
  photos: "ownerManage_photos",
  archive: "ownerManage_archive",
  restore: "ownerManage_restore",
  sold_out: "ownerManage_soldOut",
  available: "ownerManage_available",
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
  const tr = useScreenText();
  const { t } = useLanguage();
  if (!actions.length) return null;

  const labelFor = (key: OwnerManageAction, override?: string) => {
    if (override) return override;
    const translated = t(I18N_KEYS[key]);
    if (translated && translated !== I18N_KEYS[key]) return translated;
    return tr(FALLBACK_LABELS[key]);
  };

  return (
    <View style={styles.wrap}>
      {busy ? <ActivityIndicator color={accent} style={{ marginRight: 6 }} /> : null}
      {actions.map((a) => {
        const isDanger = a.key === "delete" || a.key === "sold_out";
        const label = labelFor(a.key, a.label);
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
            accessibilityLabel={label}
          >
            <Text style={[styles.chipText, { color: isDanger ? danger : accent }]}>{label}</Text>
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
