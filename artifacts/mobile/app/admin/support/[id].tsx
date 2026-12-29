import { Alert } from "@/lib/actionAlert";
import { useControlUI } from "@/components/admin/ControlUI";
import { Avatar } from "@/components/admin/ControlRecords";
import { SupportCategory, SupportPriority, SupportStatus, supportSubject, supportWhen } from "@/components/admin/SupportInbox";
import { Person, Thumb, usePhrase } from "@/components/admin/AdminPreview";
/**
 * Flexa Control — administrative support ticket detail.
 * Uses staff support APIs; stays inside /admin (does not open customer /support).
 */
import { Feather } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { apiRequest } from "@/lib/request";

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
  assignedAdminId?: number | null;
  assignedAdminName?: string | null;
  assignedAdminAvatar?: string | null;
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
  const ui=useControlUI();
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
      await load();
    } catch (e) {
      Alert.alert(ph(label), e instanceof Error ? e.message : ph("Action failed"));
    } finally {
      setBusy(false);
    }
  };

  const staffOk = isAdmin || can("supportTickets");
  const closed = thread?.status === "closed";

  return (
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={80}
      >
        <View style={styles.head}>
          {thread?.userName ? <Avatar name={thread.userName} uri={thread.userAvatar} /> : <View style={styles.backBtn}><Feather name="message-square" size={20} color="#0C9761" /></View>}
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{thread?.userName || thread?.ticketRef || `#${threadId}`}</Text>
            <Text style={styles.sub} numberOfLines={1}>{thread?.ticketRef || `#${threadId}`}</Text>
          </View>
          <SupportStatus value={thread?.status} />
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
            <View style={styles.summary}>
              <Text style={styles.subject} numberOfLines={2}>{supportSubject(thread?.subject)}</Text>
              <View style={styles.tags}>
                <SupportCategory value={thread?.category} />
                <SupportPriority value={thread?.priority} />
              </View>
              {!!thread?.assignedAdminName && <Person name={thread.assignedAdminName} avatar={thread.assignedAdminAvatar} role={ph("Assigned to")} />}
              <View style={styles.actions}>
                {!closed && !thread?.assignedAdminId && <Pressable testID="auto-id-5a0c6bdb" accessibilityRole="button"
                  style={[styles.chip, styles.chipPrimary, !staffOk && styles.chipDisabled]}
                  disabled={!staffOk || busy}
                  onPress={() => void runStaffAction(`/support/threads/${threadId}/claim`, "Claim")}>
                  <Feather name="user-check" size={15} color="#fff" />
                  <Text style={[styles.chipText, { color: "#fff" }]}>{ph("Claim")}</Text>
                </Pressable>}
                {!closed && <Pressable testID="auto-id-86dadc85" accessibilityRole="button"
                  style={[styles.chip, !staffOk && styles.chipDisabled]}
                  disabled={!staffOk || busy}
                  onPress={() => void runStaffAction(`/support/threads/${threadId}/close`, "Close")}>
                  <Feather name="check-circle" size={15} color={ui.green} />
                  <Text style={styles.chipText}>{ph("Close ticket")}</Text>
                </Pressable>}
                {closed && <Pressable testID="auto-id-4e25ff76" accessibilityRole="button"
                  style={[styles.chip, !staffOk && styles.chipDisabled]}
                  disabled={!staffOk || busy}
                  onPress={() => void runStaffAction(`/support/threads/${threadId}/reopen`, "Reopen")}>
                  <Feather name="rotate-ccw" size={15} color={ui.green} />
                  <Text style={styles.chipText}>{ph("Reopen")}</Text>
                </Pressable>}
              </View>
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
                      {item.senderName || ph(item.isAdminReply ? "Team member" : "Customer")} · {supportWhen(item.createdAt, ui.lang)}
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
  title: { fontSize: 17, fontWeight: "800", color: ui.text },
  sub: { fontSize: 12, color: ui.muted, marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  error: { color: "#B91C1C", textAlign: "center", paddingHorizontal: 24 },
  retry: { color: colors.flexaGreen, fontWeight: "700" },
  summary: { gap: 8, padding: 14, backgroundColor: ui.card, borderBottomWidth: 1, borderBottomColor: ui.border },
  subject: { fontSize: 16, lineHeight: 21, fontWeight: "700", color: ui.text },
  tags: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: ui.mint,
    paddingHorizontal: 14,
    borderRadius: 11,minHeight:40,justifyContent:"center",
  },
  chipPrimary: { backgroundColor: "#096841" },
  chipDisabled: { opacity: 0.4 },
  chipText: { color: ui.green, fontWeight: "700", fontSize: 13 },
  bubble: {
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    maxWidth: "86%",
    gap: 6,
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
  bubbleMeta: { fontSize: 12, color: ui.muted },
  bubbleText: { color: ui.text, fontSize: 15, lineHeight: 21 },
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
