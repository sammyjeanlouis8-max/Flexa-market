/**
 * Support tickets list — GET/POST /api/support/threads
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, formatWhen } from "@/lib/request";
import { useScreenText } from "@/hooks/useScreenText";
import { controlLabel } from "@/lib/controlDesign";
import { useLanguage } from "@/context/LanguageContext";

type Thread = {
  id: number;
  ticketRef?: string;
  subject: string;
  status: string;
  priority?: string;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadByUser?: number;
  createdAt?: string;
};

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;

const FAQ_TILES = [
  { icon: "shopping-bag" as const, label: "Orders", subject: "Order & delivery help" },
  { icon: "credit-card" as const, label: "Payments", subject: "Payment or refund question" },
  { icon: "user" as const, label: "Account", subject: "Account access help" },
  { icon: "message-circle" as const, label: "FlexaBot", route: "/chatbot" as const },
];

export default function SupportListScreen() {
  const tr = useScreenText();
  const { lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [compose, setCompose] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const openCount = useMemo(
    () =>
      (threads ?? []).filter((t) => t.status !== "closed").length,
    [threads],
  );

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setError(null);
      try {
        const data = await apiRequest<Thread[]>("/support/threads", { token });
        setThreads(Array.isArray(data) ? data : []);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load tickets"));
        setThreads((prev) => prev ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const openCompose = (presetSubject?: string) => {
    if (presetSubject) setSubject(presetSubject);
    setCompose(true);
  };

  const createTicket = async () => {
    if (!token || !subject.trim() || !message.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await apiRequest<{ id: number }>("/support/threads", {
        token,
        method: "POST",
        body: { subject: subject.trim(), message: message.trim() },
      });
      setCompose(false);
      setSubject("");
      setMessage("");
      router.push(`/support/${res.id}`);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : tr("Could not create ticket"));
    } finally {
      setCreating(false);
    }
  };

  const statusColor = (s: string) => {
    switch (s) {
      case "open":
        return "#2563EB";
      case "in_progress":
        return colors.flexaOrange;
      case "waiting_customer":
        return "#CA8A04";
      case "closed":
        return "#64748B";
      default:
        return FOREST;
    }
  };

  const listHeader = (
    <View style={styles.heroBlock}>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>{tr("Help center")}</Text>
        <Text style={styles.heroTitle}>{tr("Support")}</Text>
        <Text style={styles.heroSub}>
          {threads
            ? tr("{0} open ticket(s)", openCount)
            : tr("We reply in-app — usually within one business day.")}
        </Text>
      </View>

      <View style={styles.faqRow}>
        {FAQ_TILES.map((tile) => (
          <Pressable
            key={tile.label}
            style={styles.faqTile}
            onPress={() => {
              if ("route" in tile && tile.route) router.push(tile.route);
              else openCompose(tile.subject);
            }}
          >
            <Feather name={tile.icon} size={18} color={FOREST} />
            <Text style={styles.faqLabel}>{tr(tile.label)}</Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{error}</Text>
          <Pressable testID="auto-support-cd494252" onPress={() => void load("initial")}>
            <Text style={styles.retry}>{tr("Retry")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader
        title={tr("Support")}
        showBack
        rightExtra={
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Add")} hitSlop={4} testID="auto-support-9c3e7ef3" style={styles.headerBtn} onPress={() => openCompose()}>
            <Feather name="plus" size={20} color="#fff" />
          </Pressable>
        }
      />
      {threads === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <>
          <FlatList
            data={threads ?? []}
            keyExtractor={(t) => String(t.id)}
            ListHeaderComponent={listHeader}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void load("refresh")}
                tintColor={FOREST}
              />
            }
            contentContainerStyle={
              !(threads && threads.length)
                ? { flexGrow: 1, paddingHorizontal: 16, paddingBottom: insets.bottom + 88 }
                : { paddingHorizontal: 16, paddingBottom: insets.bottom + 88 }
            }
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrap}>
                  <Feather name="life-buoy" size={28} color={FOREST} />
                </View>
                <Text style={styles.emptyTitle}>{tr("No support tickets yet")}</Text>
                <Text style={styles.emptySub}>
                  {tr("Open a ticket and our team will reply in-app.")}
                </Text>
                <Pressable
                  testID="auto-support-e534a2d7"
                  style={styles.ctaPrimary}
                  onPress={() => openCompose()}
                >
                  <Text style={styles.ctaPrimaryText}>{tr("New ticket")}</Text>
                </Pressable>
                <Pressable testID="auto-support-cabfb5fc" onPress={() => router.push("/chatbot")}>
                  <Text style={styles.link}>{tr("Or ask FlexaBot")}</Text>
                </Pressable>
              </View>
            }
            renderItem={({ item }) => (
              <Pressable
                testID="auto-support-6ccd487c"
                style={styles.row}
                onPress={() => router.push(`/support/${item.id}`)}
              >
                <View style={styles.rowAccent} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.rowTop}>
                    <Text style={styles.ref}>#{item.ticketRef || item.id}</Text>
                    <View style={[styles.badge, { backgroundColor: `${statusColor(item.status)}22` }]}>
                      <Text style={[styles.badgeText, { color: statusColor(item.status) }]}>
                        {controlLabel(lang, item.status, item.status.replace(/_/g, " "))}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.subject} numberOfLines={1}>
                    {item.subject}
                  </Text>
                  {item.lastMessage ? (
                    <Text style={styles.preview} numberOfLines={1}>
                      {item.lastMessage}
                    </Text>
                  ) : null}
                  <Text style={styles.when}>
                    {formatWhen(item.lastMessageAt || item.createdAt)}
                  </Text>
                </View>
                {(item.unreadByUser ?? 0) > 0 ? (
                  <View style={styles.unread}>
                    <Text style={styles.unreadText}>{item.unreadByUser}</Text>
                  </View>
                ) : (
                  <Feather name="chevron-right" size={18} color="#94A3B8" />
                )}
              </Pressable>
            )}
          />

          {threads && threads.length > 0 ? (
            <View style={[styles.stickyCta, { paddingBottom: insets.bottom + 10 }]}>
              <Pressable style={styles.ctaPrimaryWide} onPress={() => openCompose()}>
                <Feather name="plus" size={18} color="#fff" />
                <Text style={styles.ctaPrimaryText}>{tr("New ticket")}</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}

      <Modal visible={compose} animationType="slide" onRequestClose={() => setCompose(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: colors.light.background }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.modal, { flexGrow: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}
          >
            <View style={styles.modalBar}>
              <Pressable testID="auto-support-7c3d262c" onPress={() => setCompose(false)}>
                <Text style={styles.cancel}>{tr("Cancel")}</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{tr("New ticket")}</Text>
              <Pressable testID="auto-support-88a39fee" onPress={() => void createTicket()} disabled={creating}>
                <Text style={[styles.send, creating && { opacity: 0.5 }]}>
                  {creating ? "…" : tr("Send")}
                </Text>
              </Pressable>
            </View>
            <TextInput
              style={styles.input}
              placeholder={tr("Subject")}
              placeholderTextColor="#94A3B8"
              value={subject}
              onChangeText={setSubject}
              maxLength={120}
            />
            <TextInput
              style={[styles.input, styles.message]}
              placeholder={tr("Describe your issue…")}
              placeholderTextColor="#94A3B8"
              value={message}
              onChangeText={setMessage}
              multiline
              textAlignVertical="top"
              maxLength={4000}
            />
            {createError ? <Text style={styles.err}>{createError}</Text> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  heroBlock: { gap: 12, paddingTop: 4, paddingBottom: 8 },
  hero: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: FOREST,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  faqRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  faqTile: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    backgroundColor: MINT,
    padding: 12,
    gap: 8,
  },
  faqLabel: { fontSize: 13, fontWeight: "800", color: FOREST_DEEP },
  emptyCard: {
    alignItems: "center",
    padding: 24,
    gap: 8,
    borderRadius: 20,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    marginTop: 8,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: colors.light.text, marginTop: 4 },
  emptySub: { textAlign: "center", color: colors.light.mutedForeground, marginBottom: 4 },
  ctaPrimary: {
    marginTop: 8,
    backgroundColor: FOREST,
    paddingHorizontal: 18,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaPrimaryWide: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: FOREST,
    height: 48,
    borderRadius: 16,
    paddingHorizontal: 18,
  },
  ctaPrimaryText: { color: "#fff", fontWeight: "800" },
  link: { marginTop: 12, color: FOREST, fontWeight: "700" },
  banner: {
    backgroundColor: "#FEF2F2",
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  bannerText: { color: "#B91C1C", fontSize: 13 },
  retry: { color: FOREST, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    marginBottom: 10,
    overflow: "hidden",
  },
  rowAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: FOREST,
  },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  ref: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "800", textTransform: "capitalize" },
  subject: { fontSize: 15, fontWeight: "700", color: colors.light.text },
  preview: { marginTop: 2, fontSize: 13, color: "#64748B" },
  when: { marginTop: 4, fontSize: 11, color: "#94A3B8" },
  unread: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  unreadText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  stickyCta: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 0,
    paddingTop: 8,
    backgroundColor: "rgba(248,250,252,0.94)",
  },
  modal: { flex: 1, backgroundColor: colors.light.background, paddingHorizontal: 16 },
  modalBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  modalTitle: { fontSize: 16, fontWeight: "800", color: colors.light.text },
  cancel: { color: "#64748B", fontWeight: "600" },
  send: { color: FOREST, fontWeight: "800" },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.light.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.light.text,
    marginBottom: 10,
  },
  message: { minHeight: 160 },
  err: { color: colors.light.destructive, marginTop: 4 },
});