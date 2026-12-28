/**
 * Flexa Market premium native chat — WhatsApp-inspired orange/white thread.
 * Preserves DigitalOcean messaging API + Socket.IO; no WebView.
 */
import { confirmAiSharing } from "@/lib/aiConsent";
import { Audio } from "expo-av";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Modal,
  Platform,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ChatProductPreview } from "@/lib/chatProductCard";
import { ChatBackground } from "@/components/chat/ChatBackground";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { AccountRestrictionNotice } from "@/components/chat/AccountRestrictionNotice";
import { activeRestriction, restrictionFromError, type RestrictionState } from "@/lib/restrictionNotice";
import { ChatKeyboardFrame } from "@/components/chat/ChatKeyboardFrame";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { DigitalPaymentRequestBar } from "@/components/chat/DigitalPaymentRequestBar";
import { ProductContextBar } from "@/components/chat/ProductContextBar";
import { VoicePreviewBar } from "@/components/chat/VoicePreviewBar";
import { VoiceRecordingOverlay } from "@/components/chat/VoiceRecordingOverlay";
import { chatTheme as T } from "@/components/chat/chatTheme";
import { takeServiceDraft } from "@/lib/serviceChatDraft";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  isMessageSystemConversation,
  MESSAGE_SYSTEM_NAME,
  MESSAGE_SYSTEM_SUBTITLE,
  resolveChatAvatarSource,
  resolveChatHeaderTitle,
} from "@/lib/messageSystemAvatar";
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
import { startBeautyConversation } from "@/lib/beautyApi";
import { readBeautyNavContext } from "@/lib/beautyNavContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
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
  pauseForInterruption as pauseMusicForFocus,
  resumeAfterInterruption as resumeMusicAfterFocus,
  applyMusicAudioSession,
} from "@/lib/musicPlayer";
import {
  enqueueVoiceRecording,
  removeVoiceOutbox,
  updateVoiceOutbox,
} from "@/lib/voiceOutbox";
import {
  cancelVoiceRecording,
  probeVoiceDurationMs,
  setVoiceMeterListener,
  startVoiceRecording,
  stopVoiceRecording,
} from "@/lib/voiceRecorder";
import {
  hydrateVoiceDurations,
  loadVoiceDurationCache,
  rememberVoiceDuration,
} from "@/lib/voiceDurationCache";

/** Static markers for permissionsNative / phase3cChatNotifications audits. */
const CHAT_VOICE_MARKERS = "chat-voice-record startVoiceRecording uploadChatAudio";
void CHAT_VOICE_MARKERS;

const PLAYBACK_RATES = [1, 1.5, 2] as const;
const VOICE_MIN_MS = 1000;
const VOICE_TAP_LOCK_MS = 240;

function resolveVoiceUri(uri: string) {
  return uri.startsWith("/") ? `https://flexamarket.com${uri}` : uri;
}

export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const convId = Number(id);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user, isLoading: authLoading, refreshUser } = useAuth();
  const { lang, t } = useLanguage();
  const [restrictionOverride, setRestrictionOverride] = useState<{ userId: number; state: RestrictionState } | null>(null);
  const [restrictionNow, setRestrictionNow] = useState(Date.now);
  const activeOverride = restrictionOverride?.userId === user?.id ? restrictionOverride?.state : null;
  const restrictionState: RestrictionState = activeOverride ? {
    isRestricted: true,
    restrictionReason: activeOverride.restrictionReason !== undefined ? activeOverride.restrictionReason : user?.restrictionReason,
    restrictedUntil: activeOverride.restrictedUntil !== undefined ? activeOverride.restrictedUntil : user?.restrictedUntil,
  } : user ?? {};
  const restricted = activeRestriction(restrictionState, restrictionNow);
  useEffect(() => { setRestrictionOverride(null); }, [user?.id, user?.isRestricted, user?.restrictedUntil, user?.restrictionReason]);
  useEffect(() => {
    if (!token) return;
    void refreshUser();
    const sub = AppState.addEventListener("change", state => { if (state === "active") void refreshUser(); });
    return () => sub.remove();
  }, [token, convId, refreshUser]);
  useEffect(() => {
    if (!restrictionState.isRestricted) return;
    setRestrictionNow(Date.now());
    const timer = setInterval(() => setRestrictionNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [restrictionState.isRestricted, restrictionState.restrictedUntil]);
  function applyRestrictionError(error: unknown): boolean {
    const state = restrictionFromError(error);
    if (!state || !user?.id) return false;
    setRestrictionOverride({ userId: user.id, state });
    setRestrictionNow(Date.now());
    void refreshUser();
    return true;
  }

  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [meta, setMeta] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  useEffect(() => {
    if (!user?.id) return;
    const initial = takeServiceDraft(Number(user.id), convId);
    if (initial) setDraft((current) => current || initial);
  }, [convId, user?.id]);
  const [sending, setSending] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [recording, setRecording] = useState(false);
  const [recordLocked, setRecordLocked] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [meterLevels, setMeterLevels] = useState<number[]>([]);
  const [voicePreview, setVoicePreview] = useState<{
    uri: string;
    durationMs: number;
    contentType: string;
    fileName: string;
    waveform: number[];
  } | null>(null);
  const [voiceSending, setVoiceSending] = useState(false);
  const [playingId, setPlayingId] = useState<number | null>(null);
  /** Keeps progress/seek target when paused or finished (bar stays at 100%). */
  const [activeAudioId, setActiveAudioId] = useState<number | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [playbackFinished, setPlaybackFinished] = useState(false);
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
  const holdActiveRef = useRef(false);
  const recordLockedRef = useRef(false);
  const recordingActiveRef = useRef(false);
  const pendingHoldReleaseRef = useRef(false);
  const finishingVoiceRef = useRef(false);
  const slideCancelRef = useRef(0);
  const userScrolledUp = useRef(false);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const probedVoiceIds = useRef(new Set<string>());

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

  const voiceAllowed = metaReady && !isSupportChat && !restricted;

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
        setMessages((prev) => {
          const hydrated = hydrateVoiceDurations(rows, prev);
          const pending = (prev ?? []).filter(
            (m) =>
              m.id < 0 &&
              (m.uploadStatus === "uploading" || m.uploadStatus === "failed" || m.localUri),
          );
          if (!pending.length) return hydrated;
          const merged = [...hydrated];
          for (const p of pending) {
            if (
              p.clientMessageId &&
              merged.some((m) => m.clientMessageId === p.clientMessageId)
            ) {
              continue;
            }
            merged.push(p);
          }
          return merged.sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
          );
        });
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
            m.clientMessageId === msg.clientMessageId
              ? {
                  ...m,
                  ...msg,
                  durationMs: m.durationMs || msg.durationMs,
                  waveform: m.waveform || msg.waveform,
                }
              : m,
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
    void loadVoiceDurationCache().then(() => {
      setMessages((prev) => (prev ? hydrateVoiceDurations(prev, prev) : prev));
    });
  }, [convId]);

  useEffect(() => {
    const missing = (messages ?? []).filter((m) => {
      const key = String(m.clientMessageId || m.id);
      return (
        m.messageType === "audio" &&
        !(m.durationMs && m.durationMs > 0) &&
        (m.mediaUrl || m.imageUrl || m.localUri) &&
        m.uploadStatus !== "uploading" &&
        !probedVoiceIds.current.has(key)
      );
    });
    if (!missing.length) return;
    let cancelled = false;
    void (async () => {
      for (const msg of missing.slice(0, 12)) {
        if (cancelled) return;
        const raw = msg.mediaUrl || msg.imageUrl || msg.localUri;
        if (!raw) continue;
        probedVoiceIds.current.add(String(msg.clientMessageId || msg.id));
        const ms = await probeVoiceDurationMs(resolveVoiceUri(raw));
        if (cancelled || !(ms > 0)) continue;
        rememberVoiceDuration(msg, ms);
        setMessages((prev) =>
          (prev ?? []).map((row) =>
            row.id === msg.id || (msg.clientMessageId && row.clientMessageId === msg.clientMessageId)
              ? { ...row, durationMs: ms }
              : row,
          ),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [messages]);

  const releaseChatVoiceFocus = async (reason: string) => {
    try {
      await applyMusicAudioSession();
      await resumeMusicAfterFocus(reason);
    } catch {
      /* music optional */
    }
  };

  useEffect(() => {
    return () => {
      void cancelVoiceRecording();
      setVoiceMeterListener(null);
      if (recordTimer.current) clearInterval(recordTimer.current);
      uploadAbortRef.current?.abort();
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
      // Leaving chat while a voice note held music — resume if user still wanted play.
      void releaseChatVoiceFocus("chat-unmount");
    };
  }, []);

  const onChangeDraft = (text: string) => {
    setDraft(text);
    if (!user?.id || !Number.isFinite(convId) || restricted) return;
    emitTyping(convId, user.id);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      emitStopTyping(convId, user.id);
    }, 1200);
  };

  const beautyCardSeedAttempted = useRef(false);

  /** If buyer selected a beauty model before opening chat, seed its card before text. */
  const ensureBeautySelectedModelCard = useCallback(async () => {
    if (!token || !Number.isFinite(convId) || restricted) return;
    const type = String(meta?.conversationType || "").toLowerCase();
    const businessId = Number(meta?.beautyBusinessId);
    if (type !== "beauty" || !Number.isFinite(businessId) || businessId <= 0) return;
    const already = (messages ?? []).some(
      (m) => String(m.messageType || "").toLowerCase() === "beauty_card",
    );
    if (already) {
      beautyCardSeedAttempted.current = true;
      return;
    }
    if (beautyCardSeedAttempted.current) return;
    beautyCardSeedAttempted.current = true;
    const ctx = await readBeautyNavContext();
    const serviceId = Number(ctx?.serviceId);
    if (
      !ctx
      || Number(ctx.businessId) !== businessId
      || !Number.isFinite(serviceId)
      || serviceId <= 0
    ) {
      return;
    }
    try {
      await startBeautyConversation({ businessId, serviceId }, { token });
      await loadMessages("silent");
    } catch {
      /* non-blocking — text send still proceeds */
    }
  }, [token, convId, meta?.conversationType, meta?.beautyBusinessId, messages, loadMessages, restricted]);

  useEffect(() => {
    beautyCardSeedAttempted.current = false;
  }, [convId]);

  useEffect(() => {
    if (!meta || messages == null) return;
    void ensureBeautySelectedModelCard();
  }, [meta, messages, ensureBeautySelectedModelCard]);

  const onSend = async () => {
    if (!token || !user || !Number.isFinite(convId) || restricted) return;
    const content = draft.trim();
    if (!content || sending) return;
    await ensureBeautySelectedModelCard();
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
      if (!applyRestrictionError(e)) Alert.alert("Send failed", e instanceof Error ? e.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  const clearRecordingUi = () => {
    recordingActiveRef.current = false;
    recordLockedRef.current = false;
    holdActiveRef.current = false;
    pendingHoldReleaseRef.current = false;
    slideCancelRef.current = 0;
    setRecording(false);
    setRecordLocked(false);
    setRecordMs(0);
    setMeterLevels([]);
    setVoiceMeterListener(null);
    if (recordTimer.current) {
      clearInterval(recordTimer.current);
      recordTimer.current = null;
    }
  };

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      if (!recording) return;
      // Always release the mic when backgrounding — locked or not — to avoid
      // long-lived recording sessions that inflate Anonymous RSS on Android.
      void (async () => {
        try {
          if (recordLocked) {
            clearRecordingUi();
            await cancelVoiceRecording();
            return;
          }
          const result = await stopVoiceRecording();
          clearRecordingUi();
          if (result && result.durationMs >= VOICE_MIN_MS) {
            setVoicePreview({
              uri: result.uri,
              durationMs: result.durationMs,
              contentType: result.contentType,
              fileName: result.fileName,
              waveform: result.waveform,
            });
          }
        } catch {
          clearRecordingUi();
          await cancelVoiceRecording();
        }
      })();
    });
    return () => sub.remove();
  }, [recording, recordLocked]);

  const beginRecording = async () => {
    if (!token || !user || !Number.isFinite(convId) || sending || voiceSending || !voiceAllowed) {
      return;
    }
    if (recording || voicePreview) return;
    try {
      // Soft-pause is handled inside startVoiceRecording (keeps resume latch).
      setVoiceMeterListener((sample) => {
        setRecordMs(sample.durationMs || Date.now() - recordStartedAt.current);
        setMeterLevels((prev) => {
          const next = [...prev, sample.metering];
          return next.length > 48 ? next.slice(-48) : next;
        });
      });
      await startVoiceRecording();
      recordingActiveRef.current = true;
      setRecording(true);
      setRecordLocked(false);
      recordLockedRef.current = false;
      setVoicePreview(null);
      recordStartedAt.current = Date.now();
      setRecordMs(0);
      setMeterLevels([]);
      recordTimer.current = setInterval(() => {
        setRecordMs(Date.now() - recordStartedAt.current);
      }, 250);
      if (pendingHoldReleaseRef.current) {
        pendingHoldReleaseRef.current = false;
        // Finger already lifted (permission sheet / tap) — lock so the take is not lost.
        recordLockedRef.current = true;
        setRecordLocked(true);
      }
    } catch (e) {
      clearRecordingUi();
      Alert.alert(
        "Microphone",
        e instanceof Error ? e.message : "Microphone permission is required",
      );
    }
  };

  const cancelRecording = async () => {
    if (!recording && !recordingActiveRef.current) return;
    clearRecordingUi();
    await cancelVoiceRecording();
  };

  const stopToPreview = async () => {
    if (!recording) return;
    clearRecordingUi();
    try {
      const result = await stopVoiceRecording();
      if (!result || result.durationMs < VOICE_MIN_MS) {
        Alert.alert("Voice message", "Hold a bit longer to record.");
        return;
      }
      setVoicePreview({
        uri: result.uri,
        durationMs: result.durationMs,
        contentType: result.contentType,
        fileName: result.fileName,
        waveform: result.waveform,
      });
    } catch (e) {
      Alert.alert(
        "Recording failed",
        e instanceof Error ? e.message : "Could not finalize recording",
      );
    }
  };

  useEffect(() => {
    if (restricted && recording) void stopToPreview();
  }, [restricted, recording]);

  const discardPreview = () => {
    setVoicePreview(null);
  };

  const deliverVoiceMessage = async (input: {
    localUri: string;
    contentType: string;
    fileName: string;
    durationMs: number;
    waveform: number[];
    clientMessageId?: string;
    outboxId?: string;
    optimisticId?: number;
  }) => {
    if (!token || !user || !Number.isFinite(convId) || restricted) return;
    const clientMessageId =
      input.clientMessageId || `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticId = input.optimisticId ?? -Date.now();

    let outboxId = input.outboxId;
    if (!outboxId) {
      try {
        const item = await enqueueVoiceRecording({
          conversationId: convId,
          sourceUri: input.localUri,
          mimeType: input.contentType,
        });
        outboxId = item.id;
      } catch {
        /* outbox is best-effort; upload can still proceed from source uri */
      }
    }

    const optimistic: ChatMessage = {
      id: optimisticId,
      conversationId: convId,
      senderId: user.id,
      senderName: user.name,
      senderAvatar: user.avatarUrl ?? null,
      content: "",
      messageType: "audio",
      mediaUrl: null,
      imageUrl: null,
      localUri: input.localUri,
      isRead: false,
      clientMessageId,
      createdAt: new Date().toISOString(),
      uploadStatus: "uploading",
      uploadProgress: 0,
      durationMs: input.durationMs,
      waveform: input.waveform,
    };
    rememberVoiceDuration(optimistic, input.durationMs);

    setMessages((prev) => {
      const list = prev ?? [];
      if (list.some((m) => m.clientMessageId === clientMessageId || m.id === optimisticId)) {
        return list.map((m) =>
          m.clientMessageId === clientMessageId || m.id === optimisticId
            ? { ...m, ...optimistic, uploadStatus: "uploading", uploadProgress: 0 }
            : m,
        );
      }
      return [...list, optimistic];
    });
    setStickToBottom(true);
    userScrolledUp.current = false;
    setVoiceSending(true);

    const abort = new AbortController();
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = abort;

    try {
      if (outboxId) {
        await updateVoiceOutbox(outboxId, { status: "uploading", attempts: 1 });
      }
      const url = await uploadChatAudio(input.localUri, {
        token,
        contentType: input.contentType,
        fileName: input.fileName,
        signal: abort.signal,
        timeoutMs: 60_000,
        onProgress: (p) => {
          setMessages((prev) =>
            (prev ?? []).map((m) =>
              m.clientMessageId === clientMessageId
                ? { ...m, uploadProgress: p.percent, uploadStatus: "uploading" }
                : m,
            ),
          );
        },
      });

      setMessages((prev) =>
        (prev ?? []).map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, mediaUrl: url, uploadProgress: 100 }
            : m,
        ),
      );

      if (outboxId) {
        await updateVoiceOutbox(outboxId, { status: "sending", mediaUrl: url });
      }

      const saved = await sendMessage(
        convId,
        { content: "", messageType: "audio", mediaUrl: url, clientMessageId },
        { token, signal: abort.signal },
      );
      rememberVoiceDuration(
        { ...saved, clientMessageId, mediaUrl: url, localUri: input.localUri },
        input.durationMs,
      );
      setMessages((prev) =>
        (prev ?? []).map((m) =>
          m.clientMessageId === clientMessageId
            ? {
                ...saved,
                durationMs: input.durationMs,
                waveform: input.waveform,
                uploadStatus: null,
                uploadProgress: undefined,
                localUri: undefined,
              }
            : m,
        ),
      );
      if (outboxId) await removeVoiceOutbox(outboxId);
      setVoicePreview(null);
    } catch (e) {
      const cancelled =
        abort.signal.aborted ||
        (e instanceof Error && /cancel|abort|timed out/i.test(e.message));
      setMessages((prev) =>
        (prev ?? []).map((m) =>
          m.clientMessageId === clientMessageId
            ? {
                ...m,
                uploadStatus: "failed",
                localUri: input.localUri,
              }
            : m,
        ),
      );
      if (outboxId) {
        await updateVoiceOutbox(outboxId, {
          status: "failed",
          lastError: e instanceof Error ? e.message : "Upload failed",
        }).catch(() => {});
      }
      if (!applyRestrictionError(e) && !cancelled) {
        Alert.alert(
          "Voice message failed",
          e instanceof Error ? e.message : "Could not send voice message. Tap Retry on the bubble.",
        );
      }
    } finally {
      setVoiceSending(false);
      if (uploadAbortRef.current === abort) uploadAbortRef.current = null;
    }
  };

  const sendPreview = async () => {
    if (!voicePreview || voiceSending || restricted) return;
    const preview = voicePreview;
    setVoicePreview(null);
    await deliverVoiceMessage({
      localUri: preview.uri,
      contentType: preview.contentType,
      fileName: preview.fileName,
      durationMs: preview.durationMs,
      waveform: preview.waveform,
    });
  };

  const retryVoiceMessage = async (msg: ChatMessage) => {
    if (!msg.localUri || voiceSending || restricted) return;
    await deliverVoiceMessage({
      localUri: msg.localUri,
      contentType: "audio/mp4",
      fileName: `voice-retry-${Date.now()}.m4a`,
      durationMs: msg.durationMs || 0,
      waveform: msg.waveform || [],
      clientMessageId: msg.clientMessageId || undefined,
      optimisticId: msg.id,
    });
  };

  const lockRecording = () => {
    if (!recordingActiveRef.current && !recording) return;
    recordLockedRef.current = true;
    setRecordLocked(true);
  };

  const finishAndSendVoice = async () => {
    if (finishingVoiceRef.current) return;
    if (!recordingActiveRef.current && !recording) return;
    finishingVoiceRef.current = true;
    clearRecordingUi();
    try {
      const result = await stopVoiceRecording();
      if (!result || result.durationMs < VOICE_MIN_MS) {
        Alert.alert("Voice message", "Hold a bit longer to record.");
        return;
      }
      await deliverVoiceMessage({
        localUri: result.uri,
        contentType: result.contentType,
        fileName: result.fileName,
        durationMs: result.durationMs,
        waveform: result.waveform,
      });
    } catch (e) {
      Alert.alert(
        "Recording failed",
        e instanceof Error ? e.message : "Could not finalize recording",
      );
    } finally {
      finishingVoiceRef.current = false;
    }
  };

  const onMicPressIn = () => {
    holdActiveRef.current = true;
    pendingHoldReleaseRef.current = false;
    slideCancelRef.current = 0;
    void beginRecording();
  };

  const onMicPressOut = () => {
    if (!holdActiveRef.current) return;
    holdActiveRef.current = false;
    // Let slide-lock / slide-cancel settle before treating release as send.
    setTimeout(() => {
      if (recordLockedRef.current) return;
      if (slideCancelRef.current >= 0.85) return;
      if (!recordingActiveRef.current) {
        pendingHoldReleaseRef.current = true;
        return;
      }
      const heldMs = Date.now() - recordStartedAt.current;
      if (heldMs < VOICE_TAP_LOCK_MS) {
        lockRecording();
        return;
      }
      void finishAndSendVoice();
    }, 60);
  };

  const onMicPress = () => {
    lockRecording();
    void beginRecording();
  };

  const playAudio = async (msg: ChatMessage) => {
    const uri = msg.mediaUrl || msg.imageUrl || msg.localUri;
    if (!uri || msg.uploadStatus === "uploading") return;
    const absolute = resolveVoiceUri(uri);
    try {
      // Pause current playing bubble — keep position; release music soft-hold.
      if (playingId === msg.id && soundRef.current) {
        const st = await soundRef.current.getStatusAsync();
        if (st.isLoaded && st.isPlaying) {
          await soundRef.current.pauseAsync();
          setPlayingId(null);
          await releaseChatVoiceFocus("chat-voice-playback-pause");
          return;
        }
      }

      // Resume same bubble from paused position (not finished).
      if (
        activeAudioId === msg.id &&
        soundRef.current &&
        !playbackFinished &&
        playingId !== msg.id
      ) {
        const st = await soundRef.current.getStatusAsync();
        if (st.isLoaded) {
          await pauseMusicForFocus("chat-voice-playback").catch(() => {});
          await soundRef.current.playAsync();
          setPlayingId(msg.id);
          return;
        }
      }

      // Finished → restart from beginning on next Play.
      if (activeAudioId === msg.id && soundRef.current && playbackFinished) {
        const st = await soundRef.current.getStatusAsync();
        if (st.isLoaded) {
          await pauseMusicForFocus("chat-voice-playback").catch(() => {});
          await soundRef.current.setPositionAsync(0);
          setPlaybackProgress(0);
          setPlaybackFinished(false);
          await soundRef.current.playAsync();
          setPlayingId(msg.id);
          return;
        }
      }

      // Switch to a different message — unload previous (music stays soft-held
      // until the next voice starts, or we release if start fails below).
      if (soundRef.current) {
        await soundRef.current.stopAsync().catch(() => {});
        await soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }

      await pauseMusicForFocus("chat-voice-playback").catch(() => {});
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });
      setActiveAudioId(msg.id);
      setPlaybackProgress(0);
      setPlaybackFinished(false);
      const { sound } = await Audio.Sound.createAsync(
        { uri: absolute },
        { shouldPlay: true, rate: playbackRate, shouldCorrectPitch: true },
        (status) => {
          if (!status.isLoaded) return;
          const dur = status.durationMillis || msg.durationMs || 1;
          if (status.durationMillis && status.durationMillis > 0 && !(msg.durationMs && msg.durationMs > 0)) {
            rememberVoiceDuration(msg, status.durationMillis);
            setMessages((prev) =>
              (prev ?? []).map((row) =>
                row.id === msg.id ? { ...row, durationMs: status.durationMillis } : row,
              ),
            );
          }
          const next = Math.min(1, (status.positionMillis || 0) / dur);
          setPlaybackProgress(next);
          if (status.didJustFinish) {
            setPlayingId(null);
            setPlaybackProgress(1);
            setPlaybackFinished(true);
            void releaseChatVoiceFocus("chat-voice-playback-end");
          }
        },
      );
      soundRef.current = sound;
      setPlayingId(msg.id);
    } catch (e) {
      setPlayingId(null);
      await releaseChatVoiceFocus("chat-voice-playback-error");
      Alert.alert(
        "Playback failed",
        e instanceof Error ? e.message : "Could not play voice message",
      );
    }
  };

  const seekAudio = async (fraction: number) => {
    const clamped = Math.max(0, Math.min(1, fraction));
    setPlaybackProgress(clamped);
    setPlaybackFinished(clamped >= 0.999);
    if (!soundRef.current) return;
    try {
      const st = await soundRef.current.getStatusAsync();
      if (!st.isLoaded || !st.durationMillis) return;
      await soundRef.current.setPositionAsync(Math.floor(st.durationMillis * clamped));
      if (clamped < 0.999) setPlaybackFinished(false);
    } catch {
      /* ignore */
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
    if (!token || !user || !Number.isFinite(convId) || sending || restricted) return;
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
      if (!applyRestrictionError(e)) Alert.alert("Upload failed", e instanceof Error ? e.message : "Could not send media", [
        { text: "OK" },
      ]);
    } finally {
      setSending(false);
    }
  };

  const onOpenGallery = async () => {
    if (restricted) return;
    const assets = await pickFromLibrary({ mediaTypes: ["images", "videos"], quality: 0.85 });
    if (!assets[0]) return;
    await sendMediaAsset(assets[0]);
  };

  const onOpenCamera = async () => {
    if (restricted) return;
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
    if (!await confirmAiSharing(lang, "translation")) return;
    const result = await translateMessage(msg.id, lang, { token, aiConsent: "translation-v1" });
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
  const isSystemThread = isMessageSystemConversation(meta || {});
  const title = resolveChatHeaderTitle(meta || { otherUserName: "Chat" });
  const subtitle = isSystemThread
    ? MESSAGE_SYSTEM_SUBTITLE
    : meta?.sourceLabel
      || (String(meta?.conversationType || "").toLowerCase() === "autoparts" ? "From Auto Parts" : null)
      || (meta?.listingTitle
        && meta.listingTitle !== title
        && meta.listingTitle !== meta.otherUserName
          ? meta.listingTitle
          : null);
  const avatarSource = resolveChatAvatarSource(meta || { otherUserName: title });
  const data = useMemo(() => messages ?? [], [messages]);
  const openProduct = useCallback(() => {
    if (!meta?.listingId) return;
    if (meta.listingIsVideoOnly) {
      router.push(`/videos/watch?video=${meta.listingId}` as any);
      return;
    }
    router.push(`/listing/${meta.listingId}`);
  }, [meta?.listingId, meta?.listingIsVideoOnly, router]);

  const onChatMore = useCallback(() => {
    const otherUserId = meta?.otherUserId;
    if (!otherUserId || isSystemThread || !token) return;
    Alert.alert("Safety", undefined, [
      {
        text: "Report user",
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: otherUserId, reason: "Chat abuse" },
            token,
          )
            .then(() =>
              Alert.alert("Reported", "Thanks — our team will review this user."),
            )
            .catch((e: unknown) =>
              Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
      {
        text: "Block user",
        style: "destructive",
        onPress: () =>
          void blockUser(otherUserId, token)
            .then(() => router.back())
            .catch((e: unknown) =>
              Alert.alert("Block failed", e instanceof Error ? e.message : "Try again"),
            ),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  }, [meta?.otherUserId, isSystemThread, token, router]);

  const composerBottomInset = Platform.OS === "android" ? 8 : Math.max(insets.bottom, 8);

  const openProductCard = useCallback(
    (card: ChatProductPreview) => {
      router.push(card.href as any);
    },
    [router],
  );

  return (
    <ChatKeyboardFrame top={insets.top} bottom={insets.bottom} backgroundColor={T.cream}>
      <StatusBar barStyle="dark-content" backgroundColor={T.cream} translucent={Platform.OS === "android"} />
      <ChatHeader
        title={title}
        subtitle={subtitle}
        avatarSource={avatarSource}
        avatarUrl={isSystemThread ? null : meta?.otherUserAvatar}
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace("/(tabs)/inbox")
        }
        onOpenProduct={meta?.listingId && !isSystemThread ? openProduct : null}
        onMore={
          meta?.otherUserId && !isSystemThread ? onChatMore : undefined
        }
        backTestID="auto-id-14d95ea2"
        productTestID="auto-id-537aea90"
      />

      {meta?.listingId ? (
        <ProductContextBar
          product={{
            listingId: meta.listingId,
            listingTitle: meta.listingTitle,
            listingImage: meta.listingImage,
            listingPrice: meta.listingPrice,
            listingIsVideoOnly: meta.listingIsVideoOnly,
          }}
          onOpen={openProduct}
          testID="chat-product-context"
        />
      ) : null}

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
            onLayout={() => {
              if (stickToBottom && !userScrolledUp.current) {
                listRef.current?.scrollToEnd({ animated: false });
              }
            }}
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
                playbackProgress={activeAudioId === item.id ? playbackProgress : 0}
                playbackRate={playbackRate}
                onLongPress={() => onLongPressMessage(item)}
                onPressImage={(uri) => setViewerUri(uri)}
                onPressAudio={() => void playAudio(item)}
                onCycleSpeed={() => void cycleSpeed()}
                onRetryUpload={
                  item.uploadStatus === "failed" && !restricted
                    ? () => void retryVoiceMessage(item)
                    : undefined
                }
                onSeekAudio={(fraction) => void seekAudio(fraction)}
                onPressProduct={openProductCard}
              />
            )}
          />
        )}
      </View>

      {String(meta?.conversationType || "") === "wholesale" && meta?.myRole === "seller" && token && !restricted ? (
        <Pressable
          onPress={() => router.push(`/wholesale/devis?conversationId=${convId}&buyerId=${meta.otherUserId || ""}&client=${encodeURIComponent(meta.otherUserName || "")}` as any)}
          style={{ alignSelf: "flex-start", marginLeft: 12, marginBottom: 6, backgroundColor: "#0B3D32", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}
          testID="wholesale-send-quote"
        >
          <Text style={{ color: "#fff", fontWeight: "800" }}>Envoyer un devis</Text>
        </Pressable>
      ) : null}
      {String(meta?.conversationType || "") === "services_digital" && meta?.myRole === "seller" && token && !restricted ? (
        <DigitalPaymentRequestBar
          conversationId={convId}
          token={token}
          onSent={() => void loadMessages("initial")}
        />
      ) : null}

      <View style={styles.composerWrap}>
        {restricted && !recording ? (
          <AccountRestrictionNotice state={restrictionState} language={lang} onSupport={() => router.push("/support")} bottomInset={composerBottomInset} />
        ) : recording && recordLocked ? (
          <VoiceRecordingOverlay
            visible
            durationMs={recordMs}
            locked
            levels={meterLevels}
            onCancel={() => void cancelRecording()}
            onStop={() => void stopToPreview()}
            onSend={() => void finishAndSendVoice()}
            onLock={lockRecording}
            lockedLabel={t("chat_recordingLocked") || "Recording locked"}
            bottomInset={composerBottomInset}
          />
        ) : voicePreview ? (
          <VoicePreviewBar
            uri={voicePreview.uri}
            durationMs={voicePreview.durationMs}
            levels={voicePreview.waveform}
            sending={voiceSending}
            onDelete={discardPreview}
            onSend={() => void sendPreview()}
            bottomInset={composerBottomInset}
          />
        ) : (
          <ChatComposer
            draft={draft}
            onChangeDraft={onChangeDraft}
            onSend={() => void onSend()}
            onOpenGallery={() => void onOpenGallery()}
            onOpenCamera={() => void onOpenCamera()}
            onMicPressIn={voiceAllowed ? onMicPressIn : undefined}
            onMicPressOut={voiceAllowed ? onMicPressOut : undefined}
            onMicPress={voiceAllowed ? onMicPress : undefined}
            onLockRecording={lockRecording}
            onCancelRecording={() => void cancelRecording()}
            onSlideCancelProgress={(p) => {
              slideCancelRef.current = p;
              if (p >= 1) void cancelRecording();
            }}
            sending={sending || voiceSending}
            recording={recording}
            recordLocked={recordLocked}
            recordMs={recordMs}
            voiceAllowed={voiceAllowed}
            galleryTestID="auto-id-a275fa8f"
            sendTestID="auto-id-c2381167"
            bottomInset={composerBottomInset}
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
        )}
      </View>

      <Modal visible={!!viewerUri} transparent animationType="fade" onRequestClose={() => setViewerUri(null)}>
        <Pressable testID="chat-viewer-close" style={styles.viewer} onPress={() => setViewerUri(null)}>
          {viewerUri ? (
            <Image source={{ uri: viewerUri }} style={styles.viewerImg} contentFit="contain" />
          ) : null}
        </Pressable>
      </Modal>
    </ChatKeyboardFrame>
  );
}

const styles = StyleSheet.create({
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
