/**
 * FlexaBot — POST /api/chatbot/message
 */
import { confirmAiSharing } from "@/lib/aiConsent";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChatKeyboardFrame } from "@/components/chat/ChatKeyboardFrame";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { mapWebPathToNative } from "@/lib/nativePath";
import { apiRequest } from "@/lib/request";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

type Msg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  deepLinks?: string[];
};

export default function ChatbotScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { lang, t } = useLanguage();
  const { token, isLoading: authLoading } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: "hi",
      role: "assistant",
      content: "",
    },
  ]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const listRef = useRef<FlatList<Msg>>(null);

  useEffect(() => {
    apiRequest<{ configured?: boolean; mode?: string }>("/chatbot/status")
      .then((s) => setStatus(s.configured ? tr("Online") : tr("Limited")))
      .catch(() => setStatus(tr("Unavailable")));
  }, []);

  const openLink = (path: string) => {
    const mapped = mapWebPathToNative(path);
    if (mapped == null) {
      // Off-site absolute URL — open in system browser
      if (/^https?:\/\//i.test(path)) {
        Linking.openURL(path).catch(() => {});
      }
      return;
    }
    router.push(mapped as any);
  };

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || sending) return;
      if (!token) {
        router.push("/auth/login");
        return;
      }
      if (!await confirmAiSharing(lang, "chat")) return;
      setDraft("");
      const userMsg: Msg = { id: `u-${Date.now()}`, role: "user", content };
      setMessages((prev) => [...prev, userMsg]);
      setSending(true);
      try {
        const history = [...messages.filter((m) => m.id !== "hi"), userMsg]
          .slice(-16)
          .map((m) => ({ role: m.role, content: m.content }));
        const res = await apiRequest<{
          content?: string;
          deepLinks?: string[];
          escalateSuggested?: boolean;
        }>("/chatbot/message", {
          token,
          method: "POST",
          body: { messages: history, aiConsent: "chat-v1" },
        });
        const links = Array.isArray(res.deepLinks) ? res.deepLinks : [];
        if (res.escalateSuggested && !links.includes("/support")) links.push("/support");
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: res.content || "I couldn't find a verified answer. Try Support.",
            deepLinks: links,
          },
        ]);
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: e instanceof Error ? e.message : "FlexaBot is unavailable right now.",
            deepLinks: ["/support"],
          },
        ]);
      } finally {
        setSending(false);
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
      }
    },
    [messages, sending, token, router, lang],
  );

  if (!authLoading && !token) {
    return (
      <View style={styles.root}>
        <AppHeader title="FlexaBot" showBack showCart={false} />
        <View style={styles.center}>
          <View style={styles.emptyIcon}>
            <Feather name="cpu" size={28} color={FOREST} />
          </View>
          <Text style={styles.emptyTitle}>{t("guest_bot")}</Text>
          <Pressable testID="auto-chatbot-1eeb54c8" style={styles.cta} onPress={() => router.push("/auth/login")}>
            <Text style={styles.ctaText}>{t("guest_signIn")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const statusDot =
    status === "Online" ? "#34D399" : status === "Limited" ? "#FBBF24" : "#F87171";

  return (
    <View style={styles.root}>
      <AppHeader
        title="FlexaBot"
        showBack
        showCart={false}
        rightExtra={
          status ? (
            <View style={styles.statusPill}>
              <View style={[styles.statusDot, { backgroundColor: statusDot }]} />
              <Text style={styles.status}>{status === "Online" ? t("guest_online") : status === "Limited" ? t("guest_limited") : t("guest_offline")}</Text>
            </View>
          ) : null
        }
      />
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.shell}
      >
        <View style={styles.shellIcon}>
          <Feather name="cpu" size={20} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.shellTitle}>FlexaBot</Text>
          <Text style={styles.shellSub}>{t("guest_botSub")}</Text>
        </View>
      </LinearGradient>
      <ChatKeyboardFrame top={0} bottom={insets.bottom} backgroundColor="#F8FAFC">
        <FlatList
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 8 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          renderItem={({ item }) =>
            item.role === "user" ? (
              <LinearGradient
                colors={[FOREST, FOREST_DARK]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.bubble, styles.user]}
              >
                <Text style={[styles.text, { color: "#fff" }]}>{item.content}</Text>
              </LinearGradient>
            ) : (
              <View style={[styles.bubble, styles.bot]}>
                <View style={styles.botHead}>
                  <View style={styles.botAvatar}>
                    <Feather name="cpu" size={14} color={FOREST} />
                  </View>
                  <Text style={styles.botLabel}>FlexaBot</Text>
                </View>
                <Text style={[styles.text, { color: colors.light.text }]}>{item.id === "hi" ? t("guest_intro") : item.content}</Text>
                {item.deepLinks?.length ? (
                  <View style={styles.links}>
                    {item.deepLinks.map((l) => (
                      <Pressable testID="auto-chatbot-cec0b0ae" key={l} style={styles.linkChip} onPress={() => openLink(l)}>
                        <Feather name="arrow-right" size={12} color={FOREST_DARK} />
                        <Text style={styles.linkText}>{l}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            )
          }
          ListFooterComponent={
            sending ? (
              <View style={styles.typing}>
                <ActivityIndicator color={FOREST} size="small" />
                <Text style={styles.typingText}>{t("guest_thinking")}</Text>
              </View>
            ) : null
          }
        />
        <View style={[styles.composer, { paddingBottom: Platform.OS === "android" ? 8 : Math.max(insets.bottom, 10) }]}>
          <TextInput
            testID="flexabot-input"
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={t("guest_askBot")}
            placeholderTextColor="#94A3B8"
            multiline
            maxLength={2000}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Send")}
            hitSlop={2}
            testID="auto-chatbot-f96931d9"
            style={[styles.send, (!draft.trim() || sending) && { opacity: 0.5 }]}
            onPress={() => void send(draft)}
            disabled={!draft.trim() || sending}
          >
            <Feather name="send" size={18} color="#fff" />
          </Pressable>
        </View>
      </ChatKeyboardFrame>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyTitle: { fontWeight: "800", fontSize: 16, color: "#0F172A", textAlign: "center" },
  cta: {
    backgroundColor: FOREST,
    height: 48,
    paddingHorizontal: 24,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  ctaText: { color: "#fff", fontWeight: "800" },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginRight: 4,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  status: { color: "#fff", fontSize: 11, fontWeight: "700" },
  shell: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    padding: 14,
    borderRadius: 18,
  },
  shellIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  shellTitle: { fontSize: 16, fontWeight: "900", color: "#fff" },
  shellSub: { fontSize: 12, color: "rgba(255,255,255,0.85)", marginTop: 2 },
  bubble: { maxWidth: "92%", borderRadius: 18, padding: 12 },
  user: { alignSelf: "flex-end" },
  bot: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  botHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  botAvatar: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  botLabel: { fontSize: 11, fontWeight: "800", color: FOREST_DARK, textTransform: "uppercase" },
  text: { fontSize: 15, lineHeight: 22 },
  links: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  linkChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: MINT,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  linkText: { color: FOREST_DARK, fontSize: 12, fontWeight: "700" },
  typing: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  typingText: { color: "#64748B", fontSize: 13 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    backgroundColor: "#fff",
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.light.text,
    backgroundColor: "#F8FAFC",
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
  },
});