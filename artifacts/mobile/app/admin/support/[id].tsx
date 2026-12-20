/**
 * Flexa Control — administrative support ticket detail.
 * Uses staff support APIs; stays inside /admin (does not open customer /support).
 */
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useAdminControl } from "@/context/AdminControlContext";
import { apiRequest, formatWhen } from "@/lib/request";

type Message = {
  id: number;
  content: string;
  isAdminReply: boolean;
  senderRole?: string;
  senderName?: string;
  createdAt: string;
};

type Thread = {
  id: number;
  ticketRef?: string;
  subject: string;
  status: string;
  priority?: string;
  category?: string;
  messages: Message[];
};

export default function AdminSupportTicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = Number(id);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const { isAdmin, can } = useAdminControl();
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(threadId)) return;
    try {
      const data = await apiRequest<Thread>(`/support/threads/${threadId}`, { token });
      setThread(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load ticket");
    }
  }, [token, threadId]);

  useEffect(() => {
    if (token) void load();
  }, [token, load]);

  const send = async () => {
    if (!token || !draft.trim() || sending) return;
    setSending(true);
    try {
      await apiRequest(`/support/threads/${threadId}/messages`, {
        token,
        method: "POST",
        body: { content: draft.trim() },
      });
      setDraft("");
      await load();
    } catch (e) {
      Alert.alert("Send failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setSending(false);
    }
  };

  const runStaffAction = async (path: string, label: string, body?: Record<string, unknown>) => {
    if (!token || busy) return;
    setBusy(true);
    try {
      await apiRequest(path, { token, method: "POST", body: body ?? {} });
      Alert.alert(label, "Done.");
      await load();
    } catch (e) {
      Alert.alert(label, e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const staffOk = isAdmin || can("reports");

  return (
    <FlexaControlShell activeTab="more">
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={80}
      >
        <View style={styles.head}>
          <Pressable testID="auto-id-fc9d29a5" onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
            <Feather name="arrow-left" size={20} color="#0F172A" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {thread?.ticketRef || `Ticket #${threadId}`}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {thread?.subject || "Support case"} · {thread?.status || "—"}
            </Text>
          </View>
        </View>

        {!thread && !error ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.flexaGreen} />
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.error}>{error}</Text>
            <Pressable testID="auto-id-5a778130" onPress={() => void load()}>
              <Text style={styles.retry}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.actions}>
              <Pressable testID="auto-id-5a0c6bdb"
                style={[styles.chip, !staffOk && styles.chipDisabled]}
                disabled={!staffOk || busy}
                onPress={() =>
                  void runStaffAction(`/support/threads/${threadId}/claim`, "Claim")
                }
              >
                <Text style={styles.chipText}>Claim</Text>
              </Pressable>
              <Pressable testID="auto-id-86dadc85"
                style={[styles.chip, !staffOk && styles.chipDisabled]}
                disabled={!staffOk || busy}
                onPress={() =>
                  void runStaffAction(`/support/threads/${threadId}/close`, "Close")
                }
              >
                <Text style={styles.chipText}>Close</Text>
              </Pressable>
              <Pressable testID="auto-id-4e25ff76"
                style={[styles.chip, !staffOk && styles.chipDisabled]}
                disabled={!staffOk || busy}
                onPress={() =>
                  void runStaffAction(`/support/threads/${threadId}/reopen`, "Reopen")
                }
              >
                <Text style={styles.chipText}>Reopen</Text>
              </Pressable>
            </View>

            <FlatList
              ref={listRef}
              data={thread?.messages ?? []}
              keyExtractor={(m) => String(m.id)}
              contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
              ListEmptyComponent={<Text style={styles.muted}>No messages yet.</Text>}
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.bubble,
                    item.isAdminReply ? styles.bubbleAdmin : styles.bubbleUser,
                  ]}
                >
                  <Text style={styles.bubbleMeta}>
                    {item.isAdminReply ? item.senderName || "Staff" : item.senderName || "Customer"}{" "}
                    · {formatWhen(item.createdAt)}
                  </Text>
                  <Text style={styles.bubbleText}>{item.content}</Text>
                </View>
              )}
            />

            <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <TextInput
                style={styles.input}
                value={draft}
                onChangeText={setDraft}
                placeholder="Reply as Flexa Control…"
                placeholderTextColor="#94A3B8"
                multiline
              />
              <Pressable hitSlop={3} testID="auto-id-98f3404d"
                style={[styles.send, (!draft.trim() || sending || !staffOk) && { opacity: 0.45 }]}
                disabled={!draft.trim() || sending || !staffOk}
                onPress={() => void send()}
              >
                <Feather name="send" size={18} color="#fff" />
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </FlexaControlShell>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    backgroundColor: "#fff",
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
  },
  title: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  sub: { fontSize: 12, color: "#64748B", marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  error: { color: "#B91C1C", textAlign: "center", paddingHorizontal: 24 },
  retry: { color: colors.flexaGreen, fontWeight: "700" },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#F8FAFC",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  chip: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  chipDisabled: { opacity: 0.4 },
  chipText: { color: "#065F46", fontWeight: "700", fontSize: 12 },
  bubble: {
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    maxWidth: "92%",
  },
  bubbleAdmin: {
    alignSelf: "flex-end",
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  bubbleUser: {
    alignSelf: "flex-start",
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  bubbleMeta: { fontSize: 11, color: "#64748B", marginBottom: 4 },
  bubbleText: { color: "#0F172A", fontSize: 14, lineHeight: 20 },
  muted: { color: "#64748B", textAlign: "center", marginTop: 24 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    backgroundColor: "#fff",
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
});
