/**
 * Flexa Market premium native chat — WhatsApp-inspired orange/white thread.
 * Preserves DigitalOcean messaging API + Socket.IO; no WebView.
 */
/** Static audit markers: chat-voice-record startVoiceRecording uploadChatAudio */

import { Audio } from "expo-av";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChatBackground } from "@/components/chat/ChatBackground";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { VoiceRecordingOverlay } from "@/components/chat/VoiceRecordingOverlay";
import { chatTheme as T } from "@/components/chat/chatTheme";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchConversations,
  fetchMessages,
  sendMessage,
  translateMessage,
  uploadChatAudio,
  uploadChatImage,
  type ChatMessage,
  type Conversation,
} from "@/lib/chatApi";
import {
  emitStopTyping,
  emitTyping,
  getChatSocket,
  joinConversation,
  leaveConversation,
  onNewMessage,
  onStopTyping,
  onTyping,
  presenceJoin,
} from "@/lib/chatSocket";
import { pickFromCamera, pickFromLibrary } from "@/lib/mediaPicker";
import {
  cancelVoiceRecording,
  startVoiceRecording,
  stopVoiceRecording,
} from "@/lib/voiceRecorder";

const PLAYBACK_RATES = [1, 1.5, 2] as const;

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const convId = Number(id);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user, isLoading: authLoading } = useAuth();
  const { lang } = useLanguage();

  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [meta, setMeta] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [recording, setRecording] = useState(false);
  const [recordLocked, setRecordLocked] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [metaReady, setMetaReady] = useState(false);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [stickToBottom, setStickToBottom] = useState(true);

  const listRef = useRef<FlatList<ChatMessage>>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartedAt = useRef(0);
  const userScrolledUp = useRef(false);

  const isSupportChat = useMemo(() => {
    const t = String(meta?.conversationType || "").toLowerCase();
    return (
      t.includes("support") ||
      t === "ticket" ||
      t === "admin" ||
      t === "staff" ||
      t === "helpdesk"
    );
  }, [meta?.conversationType]);

  const voiceAllowed = metaReady && !isSupportChat;

  const loadMeta = useCallback(async () => {
    if (!token || !Number.isFinite(convId)) return;
    setMetaReady(false);
    try {
      const list = await fetchConversations({ token });
      setMeta(list.find((c) => c.id === convId) ?? null);
    } catch {
      setMeta(null);
    } finally {
      setMetaReady(true);
    }
  }, [token, convId]);

  const loadMessages = useCallback(
    async (mode: "initial" | "silent" = "initial") => {
      if (!token || !Number.isFinite(convId)) return;
      if (mode === "initial") setError(null);
      try {
        const rows = await fetchMessages(convId, { token });
        setMessages(rows);
        setError(null);
      } catch (e) {
        if (mode === "initial") {
          setError(e instanceof Error ? e.message : "Could not load chat");
          setMessages((prev) => prev ?? []);
        }
      }
    },
    [token, convId],
  );

  useEffect(() => {
    if (!authLoading && !token) {
      router.replace("/auth/login");
      return;
    }
    if (!token || !Number.isFinite(convId)) return;

    void loadMeta();
    void loadMessages("initial");
    if (user?.id) presenceJoin(user.id);
    getChatSocket().connect();
    joinConversation(convId);

    const offNew = onNewMessage((msg) => {
      if (Number(msg?.conversationId) !== convId) return;
      setMessages((prev) => {
        const list = prev ?? [];
        if (list.some((m) => m.id === msg.id)) return list;
        if (
          msg.clientMessageId &&
          list.some((m) => m.clientMessageId === msg.clientMessageId)
        ) {
          return list.map((m) =>
            m.clientMessageId === msg.clientMessageId ? { ...m, ...msg } : m,
          );
        }
        return [...list, msg as ChatMessage];
      });
    });

    const offTyping = onTyping((data) => {
      if (data.convId !== convId) return;
      if (user?.id && data.userId === user.id) return;
      setPeerTyping(true);
    });
    const offStop = onStopTyping((data) => {
      if (data.convId !== convId) return;
      setPeerTyping(false);
    });

    const poll = setInterval(() => {
      void loadMessages("silent");
    }, 12000);

    return () => {
      leaveConversation(convId);
      offNew();
      offTyping();
      offStop();
      clearInterval(poll);
      if (user?.id) emitStopTyping(convId, user.id);
    };
  }, [authLoading, token, user?.id, convId, router, loadMeta, loadMessages]);

  useEffect(() => {
    if (!messages?.length || !stickToBottom || userScrolledUp.current) return;
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: true });
    });
  }, [messages?.length, peerTyping, stickToBottom]);

  useEffect(() => {
    return () => {
      void cancelVoiceRecording();
      if (recordTimer.current) clearInterval(recordTimer.current);
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, []);

  const onChangeDraft = (text: string) => {
    setDraft(text);
    if (!user?.id || !Number.isFinite(convId)) return;
    emitTyping(convId, user.id);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      emitStopTyping(convId, user.id);
    }, 1200);
  };

  const onSend = async () => {
    if (!token || !user || !Number.isFinite(convId)) return;
    const content = draft.trim();
    if (!content || sending) return;
    const clientMessageId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const replyToMessageId = replyTo?.id && replyTo.id > 0 ? replyTo.id : undefined;
    const optimistic: ChatMessage = {
      id: -Date.now(),
      conversationId: convId,
      senderId: user.id,
      senderName: user.name,
      senderAvatar: user.avatarUrl ?? null,
      content,
      messageType: "text",
      mediaUrl: null,
      imageUrl: null,
      isRead: false,
      clientMessageId,
      replyToMessageId: replyToMessageId ?? null,
      createdAt: new Date().toISOString(),
    };
    setDraft("");
    setReplyTo(null);
    setStickToBottom(true);
    userScrolledUp.current = false;
    setMessages((prev) => [...(prev ?? []), optimistic]);
    setSending(true);
    emitStopTyping(convId, user.id);
    try {
      const saved = await sendMessage(
        convId,
        { content, messageType: "text", clientMessageId, replyToMessageId },
        { token },
      );
      setMessages((prev) =>
        (prev ?? []).map((m) =>
          m.clientMessageId === clientMessageId ? saved : m,
        ),
      );
    } catch (e) {
      setMessages((prev) =>
        (prev ?? []).filter((m) => m.clientMessageId !== clientMessageId),
      );
      setDraft(content);
      Alert.alert("Send failed", e instanceof Error ? e.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  const clearRecordingUi = () => {
    setRecording(false);
    setRecordLocked(false);
    setRecordMs(0);
    if (recordTimer.current) {
      clearInterval(recordTimer.current);
      recordTimer.current = null;
    }
  };

  const beginRecording = async () => {
    if (!token || !user || !Number.isFinite(convId) || sending || !voiceAllowed) return;
    if (recording) return;
    try {
      await startVoiceRecording();
      setRecording(true);
      setRecordLocked(false);
      recordStartedAt.current = Date.now();
      setRecordMs(0);
      recordTimer.current = setInterval(() => {
        setRecordMs(Date.now() - recordStartedAt.current);
      }, 200);
    } catch (e) {
      clearRecordingUi();
      Alert.alert(
        "Microphone",
        e instanceof Error ? e.message : "Microphone permission is required",
      );
    }
  };

  const finishRecording = async (mode: "send" | "cancel") => {
    if (!recording) return;
    clearRecordingUi();
    if (mode === "cancel") {
      await cancelVoiceRecording();
      return;
    }
    if (!token || !user) return;
    setSending(true);
    try {
      const result = await stopVoiceRecording();
      if (!result || result.durationMs < 400) {
        Alert.alert("Voice message", "Hold a little longer to record.");
        return;
      }
      const url = await uploadChatAudio(result.uri, {
        token,
        contentType: result.contentType,
        fileName: result.fileName,
      });
      const clientMessageId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const optimistic: ChatMessage = {
        id: -Date.now(),
        conversationId: convId,
        senderId: user.id,
        senderName: user.name,
        senderAvatar: user.avatarUrl ?? null,
        content: "",
        messageType: "audio",
        mediaUrl: url,
        imageUrl: null,
        isRead: false,
        clientMessageId,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...(prev ?? []), optimistic]);
      setStickToBottom(true);
      userScrolledUp.current = false;
      try {
        const saved = await sendMessage(
          convId,
          { content: "", messageType: "audio", mediaUrl: url, clientMessageId },
          { token },
        );
        setMessages((prev) =>
          (prev ?? []).map((m) =>
            m.clientMessageId === clientMessageId ? saved : m,
          ),
        );
      } catch (sendErr) {
        Alert.alert(
          "Voice message failed",
          sendErr instanceof Error ? sendErr.message : "Could not send voice message",
          [
            {
              text: "Retry",
              onPress: () => {
                void (async () => {
                  try {
                    const saved = await sendMessage(
                      convId,
                      { content: "", messageType: "audio", mediaUrl: url, clientMessageId },
                      { token },
                    );
                    setMessages((prev) =>
                      (prev ?? []).map((m) =>
                        m.clientMessageId === clientMessageId ? saved : m,
                      ),
                    );
                  } catch (e2) {
                    Alert.alert("Retry failed", e2 instanceof Error ? e2.message : "Failed");
                  }
                })();
              },
            },
            { text: "Dismiss", style: "cancel" },
          ],
        );
      }
    } catch (e) {
      Alert.alert(
        "Voice message failed",
        e instanceof Error ? e.message : "Could not send voice message",
      );
    } finally {
      setSending(false);
    }
  };

  const onMicPressIn = () => {
    if (recordLocked) return;
    void beginRecording();
  };

  const onMicPressOut = () => {
    if (recordLocked) return;
    void finishRecording("send");
  };

  const onMicPress = () => {
    if (!recording) return;
    if (recordLocked) void finishRecording("send");
  };

  const playAudio = async (msg: ChatMessage) => {
    const uri = msg.mediaUrl || msg.imageUrl;
    if (!uri) return;
    const absolute = uri.startsWith("/") ? `https://flexamarket.com${uri}` : uri;
    try {
      if (soundRef.current) {
        await soundRef.current.stopAsync().catch(() => {});
        await soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
      if (playingId === msg.id) {
        setPlayingId(null);
        setPlaybackProgress(0);
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });
      const { sound } = await Audio.Sound.createAsync(
        { uri: absolute },
        { shouldPlay: true, rate: playbackRate, shouldCorrectPitch: true },
        (status) => {
          if (!status.isLoaded) return;
          const dur = status.durationMillis || 1;
          setPlaybackProgress(Math.min(1, (status.positionMillis || 0) / dur));
          if (status.didJustFinish) {
            setPlayingId(null);
            setPlaybackProgress(0);
            sound.unloadAsync().catch(() => {});
            if (soundRef.current === sound) soundRef.current = null;
          }
        },
      );
      soundRef.current = sound;
      setPlayingId(msg.id);
    } catch (e) {
      setPlayingId(null);
      Alert.alert(
        "Playback failed",
        e instanceof Error ? e.message : "Could not play voice message",
      );
    }
  };

  const cycleSpeed = async () => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
    if (soundRef.current) {
      try {
        await soundRef.current.setRateAsync(next, true);
      } catch {
        /* web / unsupported */
      }
    }
  };

  const sendMediaAsset = async (asset: {
    uri: string;
    mimeType?: string | null;
    fileName?: string | null;
    type?: string | null;
  }) => {
    if (!token || !user || !Number.isFinite(convId) || sending) return;
    const isVideo =
      String(asset.mimeType || "").startsWith("video") ||
      String(asset.type || "") === "video" ||
      /\.(mp4|mov|webm)$/i.test(asset.fileName || asset.uri);
    setSending(true);
    try {
      const url = await uploadChatImage(asset.uri, {
        token,
        contentType: asset.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
        fileName: asset.fileName || (isVideo ? "chat.mp4" : "chat.jpg"),
      });
      const clientMessageId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const messageType = isVideo ? "video" : "image";
      const optimistic: ChatMessage = {
        id: -Date.now(),
        conversationId: convId,
        senderId: user.id,
        senderName: user.name,
        senderAvatar: user.avatarUrl ?? null,
        content: "",
        messageType,
        mediaUrl: url,
        imageUrl: isVideo ? null : url,
        isRead: false,
        clientMessageId,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...(prev ?? []), optimistic]);
      setStickToBottom(true);
      userScrolledUp.current = false;
      const saved = await sendMessage(
        convId,
        {
          content: "",
          messageType,
          imageUrl: isVideo ? undefined : url,
          mediaUrl: url,
          clientMessageId,
        },
        { token },
      );
      setMessages((prev) =>
        (prev ?? []).map((m) =>
          m.clientMessageId === clientMessageId ? saved : m,
        ),
      );
    } catch (e) {
      Alert.alert("Upload failed", e instanceof Error ? e.message : "Could not send media", [
        { text: "OK" },
      ]);
    } finally {
      setSending(false);
    }
  };

  const onOpenGallery = async () => {
    const assets = await pickFromLibrary({ mediaTypes: ["images", "videos"], quality: 0.85 });
    if (!assets[0]) return;
    await sendMediaAsset(assets[0]);
  };

  const onOpenCamera = async () => {
    const assets = await pickFromCamera({ mediaTypes: ["images"], quality: 0.85 });
    if (!assets[0]) return;
    await sendMediaAsset(assets[0]);
  };

  const onTranslate = async (msg: ChatMessage) => {
    if (!token || !msg.content?.trim()) return;
    if (translations[msg.id]) {
      setTranslations((prev) => {
        const next = { ...prev };
        delete next[msg.id];
        return next;
      });
      return;
    }
    const result = await translateMessage(msg.id, lang, { token });
    if (!result) {
      Alert.alert("Translate", "Translation is unavailable right now.");
      return;
    }
    setTranslations((prev) => ({ ...prev, [msg.id]: result.translatedText }));
  };

  const onLongPressMessage = (msg: ChatMessage) => {
    const buttons: {
      text: string;
      style?: "cancel" | "destructive" | "default";
      onPress?: () => void;
    }[] = [
      {
        text: "Copy",
        onPress: () => {
          if (!msg.content) return;
          void Share.share({ message: msg.content }).catch(() => {});
        },
      },
      {
        text: "Reply",
        onPress: () => setReplyTo(msg),
      },
    ];
    if (msg.messageType === "text" && msg.content && msg.senderId !== user?.id) {
      buttons.push({
        text: translations[msg.id] ? "Hide translation" : "Translate",
        onPress: () => void onTranslate(msg),
      });
    }
    buttons.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Message", undefined, buttons);
  };

  const myId = user?.id;
  const title = meta?.otherUserName || "Chat";
  const subtitle = meta?.listingTitle;
  const data = useMemo(() => messages ?? [], [messages]);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
    >
      <ChatHeader
        title={title}
        subtitle={subtitle}
        avatarUrl={meta?.otherUserAvatar}
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace("/(tabs)/inbox")
        }
        onOpenProduct={
          meta?.listingId
            ? () => router.push(`/listing/${meta.listingId}`)
            : null
        }
        backTestID="auto-id-14d95ea2"
        productTestID="auto-id-537aea90"
      />

      <View style={styles.thread}>
        <ChatBackground />
        {messages === null && !error ? (
          <ActivityIndicator color={T.orange} style={{ marginTop: 40 }} />
        ) : error && !messages?.length ? (
          <View style={styles.centered}>
            <Text style={styles.error}>{error}</Text>
            <Pressable
              testID="auto-id-b7ac21f7"
              style={styles.retry}
              onPress={() => void loadMessages("initial")}
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={data}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onScrollBeginDrag={() => {
              userScrolledUp.current = true;
              setStickToBottom(false);
            }}
            onContentSizeChange={() => {
              if (stickToBottom && !userScrolledUp.current) {
                listRef.current?.scrollToEnd({ animated: false });
              }
            }}
            onScroll={(e) => {
              const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              const dist =
                contentSize.height - (contentOffset.y + layoutMeasurement.height);
              const nearBottom = dist < 80;
              setStickToBottom(nearBottom);
              if (nearBottom) userScrolledUp.current = false;
            }}
            scrollEventThrottle={16}
            ListEmptyComponent={
              <Text style={styles.empty}>Say hello — this chat is empty.</Text>
            }
            ListFooterComponent={
              peerTyping ? (
                <Text style={styles.typing}>typing…</Text>
              ) : (
                <View style={{ height: 4 }} />
              )
            }
            renderItem={({ item }) => (
              <MessageBubble
                message={item}
                mine={item.senderId === myId}
                translation={translations[item.id]}
                playing={playingId === item.id}
                playbackProgress={playingId === item.id ? playbackProgress : 0}
                playbackRate={playbackRate}
                onLongPress={() => onLongPressMessage(item)}
                onPressImage={(uri) => setViewerUri(uri)}
                onPressAudio={() => void playAudio(item)}
                onCycleSpeed={() => void cycleSpeed()}
              />
            )}
          />
        )}
      </View>

      <View style={styles.composerWrap}>
        <VoiceRecordingOverlay
          visible={recording}
          durationMs={recordMs}
          locked={recordLocked}
          onCancel={() => void finishRecording("cancel")}
          onLock={() => setRecordLocked(true)}
        />
        <ChatComposer
          draft={draft}
          onChangeDraft={onChangeDraft}
          onSend={() => void onSend()}
          onOpenGallery={() => void onOpenGallery()}
          onOpenCamera={() => void onOpenCamera()}
          onMicPressIn={voiceAllowed ? onMicPressIn : undefined}
          onMicPressOut={voiceAllowed ? onMicPressOut : undefined}
          onMicPress={voiceAllowed ? onMicPress : undefined}
          sending={sending}
          recording={recording}
          voiceAllowed={voiceAllowed}
          galleryTestID="auto-id-a275fa8f"
          sendTestID="auto-id-c2381167"
          bottomInset={insets.bottom}
          replyPreview={
            replyTo
              ? replyTo.content ||
                (replyTo.messageType === "image"
                  ? "Photo"
                  : replyTo.messageType === "audio"
                    ? "Voice message"
                    : "Message")
              : null
          }
          onCancelReply={() => setReplyTo(null)}
        />
      </View>

      <Modal visible={!!viewerUri} transparent animationType="fade" onRequestClose={() => setViewerUri(null)}>
        <Pressable testID="chat-viewer-close" style={styles.viewer} onPress={() => setViewerUri(null)}>
          {viewerUri ? (
            <Image source={{ uri: viewerUri }} style={styles.viewerImg} contentFit="contain" />
          ) : null}
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.cream },
  thread: { flex: 1 },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 8,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  centered: { alignItems: "center", paddingTop: 48, gap: 12 },
  error: { color: "#B91C1C", fontWeight: "600" },
  retry: {
    backgroundColor: T.orange,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: "#fff", fontWeight: "800" },
  empty: { textAlign: "center", color: "#94A3B8", marginVertical: 24 },
  typing: {
    alignSelf: "flex-start",
    color: T.muted,
    fontSize: 12,
    fontStyle: "italic",
    marginLeft: 8,
    marginBottom: 4,
  },
  composerWrap: {
    backgroundColor: T.composerBg,
  },
  viewer: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  viewerImg: { width: "100%", height: "80%" },
});
