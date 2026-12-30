import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useControlUI } from "./ControlUI";
import { Avatar } from "./ControlRecords";
import { usePhrase } from "./AdminPreview";

type Icon = React.ComponentProps<typeof Feather>["name"];

export type SupportThreadRow = {
  id: number;
  ticketRef?: string | null;
  subject?: string | null;
  status?: string | null;
  priority?: string | null;
  category?: string | null;
  userName?: string | null;
  userAvatar?: string | null;
  assignedAdminId?: number | null;
  assignedAdminName?: string | null;
  assignedAdminAvatar?: string | null;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  createdAt?: string | null;
  unreadByAdmin?: number | null;
};

export const SUPPORT_FILTERS = ["all", "open", "in_progress", "waiting_customer", "closed"] as const;

const CATEGORIES: Record<string, [string, Icon]> = {
  orders: ["Orders", "shopping-bag"],
  delivery: ["Delivery", "truck"],
  payments: ["Payments", "credit-card"],
  account: ["Account", "user"],
  listings: ["Listings", "package"],
  subscription: ["Subscription", "star"],
  abuse: ["Abuse", "flag"],
  other: ["General", "help-circle"],
};

/** Drops leading emoji so ticket subjects read consistently in the console. */
export function supportSubject(subject?: string | null) {
  const text = String(subject ?? "").trim();
  return text.replace(/^(?:[\u2190-\u2BFF\uFE0F\u200D]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDC00-\uDFFF]|\s)+/, "") || text;
}

export function supportWhen(iso: string | null | undefined, lang: string) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const locale = lang === "ht" ? "fr" : lang;
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export function SupportStatus({ value }: { value?: string | null }) {
  const c = useControlUI();
  if (!value) return null;
  const tone = value === "closed" ? c.muted : value === "in_progress" ? c.green : value === "waiting_customer" ? (c.isDark ? "#9CC9FF" : "#1D5FA8") : c.amber;
  const bg = value === "closed" ? c.chip : value === "in_progress" ? c.mint : value === "waiting_customer" ? (c.isDark ? "#172A42" : "#E6F0FC") : (c.isDark ? "#43321A" : "#FFF1D8");
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: tone }]} numberOfLines={1}>{c.tr(value, value.replace(/_/g, " "))}</Text>
    </View>
  );
}

export function SupportCategory({ value }: { value?: string | null }) {
  const c = useControlUI();
  const ph = usePhrase();
  const [label, icon] = CATEGORIES[value ?? "other"] ?? CATEGORIES.other;
  return (
    <View style={s.inline}>
      <Feather name={icon} size={12} color={c.muted} />
      <Text style={[s.small, { color: c.muted }]}>{ph(label)}</Text>
    </View>
  );
}

export function SupportPriority({ value }: { value?: string | null }) {
  const c = useControlUI();
  const ph = usePhrase();
  if (value !== "high" && value !== "urgent") return null;
  return (
    <View style={s.inline}>
      <Feather name="alert-circle" size={12} color={c.danger} />
      <Text style={[s.small, { color: c.danger, fontWeight: "700" }]}>{ph(value === "urgent" ? "Urgent" : "High priority")}</Text>
    </View>
  );
}

export function SupportFilters({ rows, value, change, live }: { rows: SupportThreadRow[]; value: string; change: (v: string) => void; live?: boolean }) {
  const c = useControlUI();
  const choices = SUPPORT_FILTERS.filter((f) => !(live && f === "closed"));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
      {choices.map((f) => {
        const active = value === f;
        const count = f === "all" ? rows.length : rows.filter((r) => r.status === f).length;
        return (
          <Pressable key={f} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => change(f)}
            style={[s.filter, { backgroundColor: active ? "#076541" : c.card, borderColor: active ? "#076541" : c.border }]}>
            <Text style={[s.filterText, { color: active ? "#fff" : c.text }]}>{c.tr(f)}</Text>
            <Text style={[s.filterText, { color: active ? "#D7F5E6" : c.muted }]}>{count}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SupportTicketCard({ row, onPress }: { row: SupportThreadRow; onPress: () => void }) {
  const c = useControlUI();
  const ph = usePhrase();
  const name = row.userName || ph("Customer");
  const unread = Number(row.unreadByAdmin) || 0;
  return (
    <Pressable accessibilityRole="button" testID={`admin-support-ticket-${row.id}`} onPress={onPress}
      style={({ pressed }) => [s.card, { backgroundColor: pressed ? c.mint : c.card, borderColor: unread ? c.green : c.border }]}>
      <Avatar name={name} uri={row.userAvatar} size={44} />
      <View style={s.body}>
        <View style={s.line}>
          <Text style={[s.name, { color: c.text }]} numberOfLines={1}>{name}</Text>
          <Text style={[s.small, { color: unread ? c.green : c.muted }]}>{supportWhen(row.lastMessageAt || row.createdAt, c.lang)}</Text>
        </View>
        <Text style={[s.subject, { color: c.text }]} numberOfLines={2}>{supportSubject(row.subject)}</Text>
        {!!row.lastMessage && <Text style={[s.preview, { color: c.muted }]} numberOfLines={1}>{row.lastMessage.replace(/\s+/g, " ")}</Text>}
        <View style={s.tags}>
          <SupportStatus value={row.status} />
          <SupportCategory value={row.category} />
          <SupportPriority value={row.priority} />
        </View>
        <View style={[s.footer, { borderTopColor: c.border }]}>
          <Text style={[s.small, { color: c.muted, flex: 1 }]} numberOfLines={1}>{row.ticketRef || `#${row.id}`}</Text>
          {row.assignedAdminName ? (
            <View style={[s.inline, { flexShrink: 1 }]}>
              <Avatar name={row.assignedAdminName} uri={row.assignedAdminAvatar} size={18} />
              <Text style={[s.small, { color: c.muted, flexShrink: 1 }]} numberOfLines={1}>{row.assignedAdminName}</Text>
            </View>
          ) : row.status !== "closed" ? <Text style={[s.small, { color: c.muted }]}>{ph("Unassigned")}</Text> : null}
          {unread > 0 && <View style={s.unread}><Text style={s.unreadText}>{unread}</Text></View>}
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  filters: { gap: 8, paddingVertical: 2 },
  filter: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1 },
  filterText: { fontSize: 13, fontWeight: "700" },
  card: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 10 },
  body: { flex: 1, minWidth: 0, gap: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: "700" },
  subject: { fontSize: 14, lineHeight: 19, fontWeight: "600" },
  preview: { fontSize: 13, lineHeight: 18 },
  tags: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 4 },
  footer: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  small: { fontSize: 12, fontWeight: "500" },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, flexShrink: 1 },
  pillText: { fontSize: 11, fontWeight: "700" },
  unread: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: "#096841", alignItems: "center", justifyContent: "center" },
  unreadText: { color: "#fff", fontSize: 11, fontWeight: "800" },
});
