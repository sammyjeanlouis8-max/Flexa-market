import { useControlUI } from "@/components/admin/ControlUI";
import { Avatar, Status } from "@/components/admin/ControlRecords";
import { Thumb, usePhrase } from "@/components/admin/AdminPreview";
/**
 * Flexa Control — administrative support ticket detail.
 * Uses staff support APIs; stays inside /admin (does not open customer /support).
 */
import { Feather } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams } from "expo-router";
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
import { adminPathAllowed } from "@/lib/adminModules";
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
  senderAvatar?: string | null;
  mediaUrl?: string | null;
  mediaMime?: string | null;
  createdAt: string;
};

type Thread = {
  id: number;
  ticketRef?: string;
  subject: string;
  status: string;
  priority?: string;
  category?: string;
  userName?: string;
  userAvatar?: string | null;
  messages: Message[];
};

export default function AdminSupportTicketScreen() {
  const {role,phase,can,me}=useAdminControl();
  const {id}=useLocalSearchParams<{id:string}>();
  if(phase==="allowed"&&!adminPathAllowed("/admin/support",role,can))return <Redirect href="/admin"/>;
  return <FlexaControlShell activeTab="more"><Ticket key={String(me?.id)+":"+id}/></FlexaControlShell>;
}

function Ticket(){
  const styles=useStyles();
  const ph=usePhrase();
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = Number(id);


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
      Alert.alert(ph("Action failed"), e instanceof Error ? e.message : ph("Try again"));
    } finally {
      setSending(false);
    }
  };

  const runStaffAction = async (path: string, label: string, body?: Record<string, unknown>) => {
    if (!token || busy) return;
    setBusy(true);
    try {
      await apiRequest(path, { token, method: "POST", body: body ?? {} });
      Alert.alert(ph(label), ph("Action completed."));
      await load();
    } catch (e) {
      Alert.alert(ph(label), e instanceof Error ? e.message : ph("Action failed"));
    } finally {
      setBusy(false);
    }
  };

  const staffOk = isAdmin || can("supportTickets");

  return (
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={80}
      >
        <View style={styles.head}>
          {thread?.userName ? <Avatar name={thread.userName} uri={thread.userAvatar} /> : <View style={styles.backBtn}><Feather name="message-square" size={20} color="#0C9761" /></View>}
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {thread?.userName || thread?.ticketRef || `#${threadId}`}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {[thread?.subject, thread?.ticketRef].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {!!thread?.status && <Status value={thread.status} />}
        </View>

        {!thread && !error ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.flexaGreen} />
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.error}>{error}</Text>
            <Pressable testID="auto-id-5a778130" onPress={() => void load()}>
              <Text style={styles.retry}>{ph("Retry")}</Text>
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
                <Text style={styles.chipText}>{ph("Claim")}</Text>
              </Pressable>
              <Pressable testID="auto-id-86dadc85"
                style={[styles.chip, !staffOk && styles.chipDisabled]}
                disabled={!staffOk || busy}
                onPress={() =>
                  void runStaffAction(`/support/threads/${threadId}/close`, "Close")
                }
              >
                <Text style={styles.chipText}>{ph("Close")}</Text>
              </Pressable>
              <Pressable testID="auto-id-4e25ff76"
                style={[styles.chip, !staffOk && styles.chipDisabled]}
                disabled={!staffOk || busy}
                onPress={() =>
                  void runStaffAction(`/support/threads/${threadId}/reopen`, "Reopen")
                }
              >
                <Text style={styles.chipText}>{ph("Reopen")}</Text>
              </Pressable>
            </View>

            <FlatList
              ref={listRef}
              data={thread?.messages ?? []}
              keyExtractor={(m) => String(m.id)}
              contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
              ListEmptyComponent={<Text style={styles.muted}>{ph("No messages yet.")}</Text>}
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.bubble,
                    item.isAdminReply ? styles.bubbleAdmin : styles.bubbleUser,
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Avatar name={item.senderName || "?"} uri={item.senderAvatar} size={22} />
                    <Text style={[styles.bubbleMeta, { flexShrink: 1 }]}>
                      {item.senderName || ph(item.isAdminReply ? "Team member" : "Customer")} · {formatWhen(item.createdAt)}
                    </Text>
                  </View>
                  {!!item.mediaUrl && String(item.mediaMime || "").startsWith("image/") && <Thumb uri={item.mediaUrl} size={180} icon="image" zoom />}
                  {!!item.content && <Text style={styles.bubbleText}>{item.content}</Text>}
                </View>
              )}
            />

            <View style={[styles.composer, { paddingBottom: 12 }]}>
              <TextInput
                style={styles.input}
                value={draft}
                onChangeText={setDraft}
                placeholder={ph("Write a reply…")}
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
  );
}

function useStyles(){
  const ui=useControlUI();
  return React.useMemo(()=>StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: ui.border,
    backgroundColor: ui.card,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ui.chip,
  },
  title: { fontSize: 20, fontWeight: "800", color: ui.text },
  sub: { fontSize: 12, color: ui.muted, marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  error: { color: "#B91C1C", textAlign: "center", paddingHorizontal: 24 },
  retry: { color: colors.flexaGreen, fontWeight: "700" },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: ui.bg,
    borderBottomWidth: 1,
    borderBottomColor: ui.border,
  },
  chip: {
    backgroundColor: ui.mint,
    borderWidth: 1,
    borderColor: ui.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,minHeight:44,justifyContent:"center",
  },
  chipDisabled: { opacity: 0.4 },
  chipText: { color: ui.green, fontWeight: "700", fontSize: 12 },
  bubble: {
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    maxWidth: "86%",
  },
  bubbleAdmin: {
    alignSelf: "flex-end",
    backgroundColor: ui.mint,
    borderWidth: 1,
    borderColor: ui.border,
  },
  bubbleUser: {
    alignSelf: "flex-start",
    backgroundColor: ui.chip,
    borderWidth: 1,
    borderColor: ui.border,
  },
  bubbleMeta: { fontSize: 12, color: ui.muted, marginBottom: 4 },
  bubbleText: { color: ui.text, fontSize: 16, lineHeight: 22 },
  muted: { color: ui.muted, textAlign: "center", marginTop: 24 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: ui.border,
    backgroundColor: ui.card,
  },
  input: {
    flex: 1,
    minHeight: 46,fontSize:16,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: ui.text,
    backgroundColor: ui.bg,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 21,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
}),[ui.isDark]);
}
