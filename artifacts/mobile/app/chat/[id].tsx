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
  markVoiceListened,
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
import { musicEnabled } from "@/lib/musicFeature";
import {
  enqueueVoiceRecording,
  removeVoiceOutbox,
  updateVoiceOutbox,
} from "@/lib/voiceOutbox";
import {
  cancelVoiceRecording,
  checkMicPermissionForHold,
  micPermissionMessage,
  pauseVoiceRecording,
  probeVoiceDurationMs,
  restorePlaybackSession,
  resumeVoiceRecording,
  setVoiceMeterListener,
  startVoiceRecording,
  stopVoiceRecording,
  type VoiceRecordingResult,
} from "@/lib/voiceRecorder";
import {
  hydrateVoiceDurations,
  loadVoiceDurationCache,
  rememberVoiceDuration,
} from "@/lib/voiceDurationCache";
import {
  createVoiceSession,
  nextVoiceNote,
  VOICE_MAX_MS,
  type VoiceSessionState,
} from "@/lib/voiceGesture";
import { useScreenText } from "@/hooks/useScreenText";

/** Static markers for permissionsNative / phase3cChatNotifications audits. */
const CHAT_VOICE_MARKERS = "chat-voice-record startVoiceRecording uploadChatAudio";
void CHAT_VOICE_MARKERS;

const PLAYBACK_RATES = [1, 1.5, 2] as const;
function resolveVoiceUri(uri: string) {
  return uri.startsWith("/") ? `https://flexamarket.com${uri}` : uri;
}

export default function ChatThreadScreen() {
  const tr = useScreenText();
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
  const [voiceState, setVoiceState] = useState<VoiceSessionState>("idle");
  const recording = voiceState === "starting" || voiceState === "holding" || voiceState === "locked" || voiceState === "paused";
  const recordLocked = voiceState === "locked" || voiceState === "paused";
  const [recordMs, setRecordMs] = useState(0);
  const [meterLevels, setMeterLevels] = useState<number[]>([]);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [voicePreview, setVoicePreview] = useState<VoiceRecordingResult | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  /** Keeps progress/seek target when paused or finished (bar stays at 100%). */
  const [activeAudioId, setActiveAudioId] = useState<number | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [metaReady, setMetaReady] = useState(false);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [stickToBottom, setStickToBottom] = useState(true);

  const listRef = useRef<FlatList<ChatMessage>>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const userScrolledUp = useRef(false);
  const uploadsRef = useRef(new Map<string, AbortController>());
  const outboxIdsRef = useRef(new Map<string, string>());
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  const probedVoiceIds = useRef(new Set<string>());
  const probeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const mountedRef = useRef(true);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const playbackRef = useRef({ id: null as number | null, playing: false, finished: false, rate: 1, loading: false });
  const pendingSeekRef = useRef(new Map<number, number>());
  const listenedRef = useRef(new Set<number>());
  messagesRef.current = messages ?? [];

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

  // Use the server-owned conversation type, not the peer name or avatar.
  const isSystemThread = meta?.id === convId && meta.conversationType === "system_notifications";
  const canCompose = meta?.id === convId && !isSystemThread;
  const voiceAllowed = metaReady && canCompose && !isSupportChat && !restricted;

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
          setError(e instanceof Error ? e.message : tr("Could not load chat"));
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
      if (mountedRef.current) setMessages((prev) => (prev ? hydrateVoiceDurations(prev, prev) : prev));
    });
  }, [convId]);

  useEffect(() => {
    const missing = (messages ?? [])
      .filter((m) => {
        const raw = m.mediaUrl || m.imageUrl;
        return m.messageType === "audio" && !m.isDeleted && !m.durationMs && raw && !m.uploadStatus && !probedVoiceIds.current.has(raw);
      })
      .slice(-20)
      .reverse();
    for (const msg of missing) {
      const raw = (msg.mediaUrl || msg.imageUrl) as string;
      probedVoiceIds.current.add(raw);
      probeQueueRef.current = probeQueueRef.current.then(async () => {
        if (!mountedRef.current) return;
        const ms = await probeVoiceDurationMs(resolveVoiceUri(raw));
        if (!(ms > 0)) return;
        rememberVoiceDuration(msg, ms);
        if (!mountedRef.current) return;
        setMessages((prev) => (prev ?? []).map((row) => (row.id === msg.id ? { ...row, durationMs: ms } : row)));
      });
    }
  }, [messages]);

  const releaseChatVoiceFocus = async (reason: string) => {
    if (musicEnabled()) {
      await applyMusicAudioSession().catch(() => {});
      await resumeMusicAfterFocus(reason).catch(() => {});
      return;
    }
    await restorePlaybackSession(reason);
  };

  useEffect(() => {
    mountedRef.current = true;
    const uploads = uploadsRef.current;
    return () => {
      mountedRef.current = false;
      void cancelVoiceRecording();
      setVoiceMeterListener(null);
      if (hintTimer.current) clearTimeout(hintTimer.current);
      uploads.forEach((abort) => abort.abort());
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
      // Leaving chat while a voice note held music — resume if user still wanted play.
      void releaseChatVoiceFocus("chat-unmount");
    };
  }, []);

  const onChangeDraft = (text: string) => {
    if (!canCompose || restricted) return;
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
    if (!token || !user || !Number.isFinite(convId) || !canCompose || restricted) return;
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
      if (!applyRestrictionError(e)) Alert.alert(tr("Send failed"), e instanceof Error ? e.message : tr("Could not send"));
    } finally {
      setSending(false);
    }
  };

  type VoiceDelivery = {
    localUri: string;
    contentType: string;
    fileName: string;
    durationMs: number;
    waveform: number[];
    clientMessageId?: string;
    optimisticId?: number;
    replyToMessageId?: number;
  };

  const deliverVoiceMessage = (input: VoiceDelivery) => {
    if (!token || !user || !Number.isFinite(convId) || !canCompose || restricted) return;
    const clientMessageId =
      input.clientMessageId || `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (uploadsRef.current.has(clientMessageId)) return;
    const optimisticId = input.optimisticId ?? -Date.now();
    const abort = new AbortController();
    uploadsRef.current.set(clientMessageId, abort);
    const patch = (next: Partial<ChatMessage>) =>
      setMessages((prev) => (prev ?? []).map((m) => (m.clientMessageId === clientMessageId ? { ...m, ...next } : m)));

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
      replyToMessageId: input.replyToMessageId ?? null,
      createdAt: new Date().toISOString(),
      uploadStatus: "uploading",
      uploadProgress: 0,
      durationMs: input.durationMs,
      waveform: input.waveform,
    };
    rememberVoiceDuration(optimistic, input.durationMs);
    setMessages((prev) => {
      const list = prev ?? [];
      return list.some((m) => m.clientMessageId === clientMessageId)
        ? list.map((m) => (m.clientMessageId === clientMessageId ? { ...m, uploadStatus: "uploading", uploadProgress: 0 } : m))
        : [...list, optimistic];
    });
    setStickToBottom(true);
    userScrolledUp.current = false;

    const outboxReady = (async () => {
      const known = outboxIdsRef.current.get(clientMessageId);
      if (known) return known;
      try {
        const item = await enqueueVoiceRecording({
          conversationId: convId,
          sourceUri: input.localUri,
          mimeType: input.contentType,
        });
        outboxIdsRef.current.set(clientMessageId, item.id);
        return item.id;
      } catch {
        return undefined;
      }
    })();

    // Send voice notes one after another so a second note never cancels the first.
    uploadQueueRef.current = uploadQueueRef.current.then(async () => {
      const outboxId = await outboxReady;
      try {
        if (abort.signal.aborted) throw new Error("Upload cancelled");
        if (outboxId) await updateVoiceOutbox(outboxId, { status: "uploading", attempts: 1 }).catch(() => {});
        const url = await uploadChatAudio(input.localUri, {
          token,
          contentType: input.contentType,
          fileName: input.fileName,
          signal: abort.signal,
          timeoutMs: 60_000,
          onProgress: (p) => patch({ uploadProgress: p.percent }),
        });
        if (abort.signal.aborted) throw new Error("Upload cancelled");
        if (outboxId) await updateVoiceOutbox(outboxId, { status: "sending", mediaUrl: url }).catch(() => {});
        rememberVoiceDuration({ clientMessageId, mediaUrl: url }, input.durationMs);
        const saved = await sendMessage(
          convId,
          { content: "", messageType: "audio", mediaUrl: url, clientMessageId, replyToMessageId: input.replyToMessageId },
          { token, signal: abort.signal },
        );
        rememberVoiceDuration({ ...saved, clientMessageId }, input.durationMs);
        patch({
          ...saved,
          durationMs: input.durationMs,
          waveform: input.waveform,
          uploadStatus: null,
          uploadProgress: undefined,
          localUri: undefined,
        });
        if (outboxId) await removeVoiceOutbox(outboxId).catch(() => {});
        outboxIdsRef.current.delete(clientMessageId);
      } catch (e) {
        if (abort.signal.aborted && mountedRef.current) {
          if (outboxId) await removeVoiceOutbox(outboxId).catch(() => {});
          outboxIdsRef.current.delete(clientMessageId);
          return;
        }
        patch({ uploadStatus: "failed", localUri: input.localUri });
        if (outboxId) {
          await updateVoiceOutbox(outboxId, {
            status: "failed",
            lastError: e instanceof Error ? e.message : "Upload failed",
          }).catch(() => {});
        }
        if (mountedRef.current) applyRestrictionError(e);
      } finally {
        uploadsRef.current.delete(clientMessageId);
      }
    });
  };

  const sendTake = (take: VoiceRecordingResult) => {
    const replyToMessageId = replyTo?.id && replyTo.id > 0 ? replyTo.id : undefined;
    setReplyTo(null);
    deliverVoiceMessage({
      localUri: take.uri,
      contentType: take.contentType,
      fileName: take.fileName,
      durationMs: take.durationMs,
      waveform: take.waveform,
      replyToMessageId,
    });
  };

  const showVoiceHint = () => {
    setVoiceHint(t("chat_holdToRecord"));
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setVoiceHint(null), 2200);
  };

  const pausePlayback = async (reason: string) => {
    const sound = soundRef.current;
    if (!sound || !playbackRef.current.playing) return;
    playbackRef.current.playing = false;
    setPlayingId(null);
    await sound.pauseAsync().catch(() => {});
    await releaseChatVoiceFocus(reason);
  };

  const voiceDeps = useRef({ sendTake, showVoiceHint, pausePlayback });
  voiceDeps.current = { sendTake, showVoiceHint, pausePlayback };
  const voiceSessionRef = useRef<ReturnType<typeof createVoiceSession<VoiceRecordingResult>> | null>(null);
  voiceSessionRef.current ??= createVoiceSession<VoiceRecordingResult>({
    prepare: async () => {
      const permission = await checkMicPermissionForHold();
      if (permission === "denied") Alert.alert(tr("Microphone"), micPermissionMessage());
      if (permission !== "granted") return false;
      await voiceDeps.current.pausePlayback("chat-voice-playback-pause");
      return true;
    },
    start: async () => {
      setVoiceMeterListener((sample) => {
        setRecordMs(sample.durationMs);
        setMeterLevels((prev) => [...prev.slice(-23), sample.metering]);
        if (sample.durationMs >= VOICE_MAX_MS) void voiceSessionRef.current?.interrupt();
      });
      await startVoiceRecording();
    },
    stop: () => stopVoiceRecording(),
    cancel: () => cancelVoiceRecording(),
    pause: () => pauseVoiceRecording(),
    resume: () => resumeVoiceRecording(),
    onState: (state) => {
      setVoiceState(state);
      if (state === "starting" || state === "idle") {
        setRecordMs(0);
        setMeterLevels([]);
      }
      if (state === "starting") setVoiceHint(null);
    },
    onSend: (take) => voiceDeps.current.sendTake(take),
    onPreview: (take) => setVoicePreview(take),
    onTooShort: () => voiceDeps.current.showVoiceHint(),
    onError: (e) => Alert.alert(tr("Microphone"), e instanceof Error ? e.message : tr("Could not record voice message")),
  });
  const voiceSession = voiceSessionRef.current;

  useEffect(() => {
    voiceSession.attach();
    return () => voiceSession.dispose();
  }, [voiceSession]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      // Always release the mic when backgrounding; keep the take for review.
      void voiceSession.interrupt();
      void voiceDeps.current.pausePlayback("chat-voice-playback-pause");
    });
    return () => sub.remove();
  }, [voiceSession]);

  useEffect(() => {
    if ((restricted || isSystemThread) && recording) void voiceSession.cancel();
  }, [restricted, isSystemThread, recording, voiceSession]);

  const discardPreview = () => setVoicePreview(null);
  const sendPreview = () => {
    if (!voicePreview || !canCompose || restricted) return;
    setVoicePreview(null);
    sendTake(voicePreview);
  };

  const retryVoiceMessage = (msg: ChatMessage) => {
    if (!msg.localUri || !canCompose || restricted) return;
    deliverVoiceMessage({
      localUri: msg.localUri,
      contentType: "audio/mp4",
      fileName: `voice-retry-${Date.now()}.m4a`,
      durationMs: msg.durationMs || 0,
      waveform: msg.waveform || [],
      clientMessageId: msg.clientMessageId || undefined,
      optimisticId: msg.id,
      replyToMessageId: msg.replyToMessageId ?? undefined,
    });
  };

  const cancelVoiceUpload = (msg: ChatMessage) => {
    if (!msg.clientMessageId) return;
    uploadsRef.current.get(msg.clientMessageId)?.abort();
    setMessages((prev) => (prev ?? []).filter((m) => m.clientMessageId !== msg.clientMessageId));
  };

  const beginRecording = (locked = false) => {
    if (!token || !user || !Number.isFinite(convId) || sending || !voiceAllowed || voicePreview) return;
    void voiceSession.press({ locked });
  };
  const onMicPressIn = () => beginRecording();
  const onMicPressOut = () => void voiceSession.release();

  const markListened = (msg: ChatMessage) => {
    if (!token || msg.id <= 0 || msg.senderId === user?.id || msg.isListened || listenedRef.current.has(msg.id)) return;
    listenedRef.current.add(msg.id);
    setMessages((prev) => (prev ?? []).map((m) => (m.id === msg.id ? { ...m, isListened: true } : m)));
    void markVoiceListened(convId, msg.id, { token }).catch(() => listenedRef.current.delete(msg.id));
  };

  const playAudio = async (msg: ChatMessage) => {
    const uri = msg.mediaUrl || msg.imageUrl || msg.localUri;
    const pb = playbackRef.current;
    if (!uri || msg.uploadStatus === "uploading" || pb.loading || voiceSession.state !== "idle") return;
    const absolute = resolveVoiceUri(uri);
    try {
      if (pb.id === msg.id && soundRef.current) {
        if (pb.playing) {
          await pausePlayback("chat-voice-playback-pause");
          return;
        }
        const st = await soundRef.current.getStatusAsync();
        if (st.isLoaded) {
          await pauseMusicForFocus("chat-voice-playback").catch(() => {});
          if (pb.finished) {
            await soundRef.current.setPositionAsync(0);
            setPlaybackProgress(0);
            pb.finished = false;
          }
          pb.playing = true;
          setPlayingId(msg.id);
          await soundRef.current.playAsync();
          markListened(msg);
          return;
        }
      }

      pb.loading = true;
      if (soundRef.current) {
        const previous = soundRef.current;
        soundRef.current = null;
        previous.setOnPlaybackStatusUpdate(null);
        await previous.unloadAsync().catch(() => {});
      }
      const startAt = pendingSeekRef.current.get(msg.id) ?? 0;
      pendingSeekRef.current.clear();
      pb.id = msg.id;
      pb.finished = false;
      pb.playing = true;
      setActiveAudioId(msg.id);
      setPlaybackProgress(startAt);
      setPlayingId(msg.id);
      await pauseMusicForFocus("chat-voice-playback").catch(() => {});
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });
      let known = msg.durationMs || 0;
      const { sound, status } = await Audio.Sound.createAsync(
        { uri: absolute },
        { shouldPlay: false, rate: pb.rate, shouldCorrectPitch: true, progressUpdateIntervalMillis: 80 },
        (s) => {
          if (!s.isLoaded || pb.id !== msg.id) return;
          if (s.durationMillis && s.durationMillis > 0 && !known) {
            known = s.durationMillis;
            rememberVoiceDuration(msg, known);
            setMessages((prev) => (prev ?? []).map((row) => (row.id === msg.id ? { ...row, durationMs: known } : row)));
          }
          const dur = s.durationMillis || known || 1;
          if (s.didJustFinish) {
            pb.playing = false;
            pb.finished = true;
            setPlayingId(null);
            setPlaybackProgress(0);
            const next = nextVoiceNote(messagesRef.current, msg.id);
            if (next) void playAudioRef.current(next);
            else void releaseChatVoiceFocus("chat-voice-playback-end");
            return;
          }
          if (pb.finished) return;
          setPlaybackProgress(Math.min(1, (s.positionMillis || 0) / dur));
        },
      );
      if (!mountedRef.current || voiceSession.state !== "idle") {
        await sound.unloadAsync().catch(() => {});
        pb.id = null;
        pb.playing = false;
        setPlayingId(null);
        setActiveAudioId(null);
        return;
      }
      soundRef.current = sound;
      if (startAt > 0 && status.isLoaded && status.durationMillis) {
        await sound.setPositionAsync(Math.floor(status.durationMillis * startAt));
      }
      await sound.playAsync();
      markListened(msg);
    } catch (e) {
      pb.playing = false;
      setPlayingId(null);
      await releaseChatVoiceFocus("chat-voice-playback-error");
      Alert.alert(tr("Playback failed"), e instanceof Error ? e.message : tr("Could not play voice message"));
    } finally {
      pb.loading = false;
    }
  };
  const playAudioRef = useRef(playAudio);
  playAudioRef.current = playAudio;

  const seekAudio = async (msg: ChatMessage, fraction: number) => {
    const clamped = Math.max(0, Math.min(0.98, fraction));
    const pb = playbackRef.current;
    if (pb.id !== msg.id || !soundRef.current) {
      if (pb.loading) return;
      if (soundRef.current) {
        const previous = soundRef.current;
        soundRef.current = null;
        previous.setOnPlaybackStatusUpdate(null);
        void previous.unloadAsync().catch(() => {});
        if (pb.playing) void releaseChatVoiceFocus("chat-voice-playback-pause");
      }
      pendingSeekRef.current.clear();
      pendingSeekRef.current.set(msg.id, clamped);
      pb.id = msg.id;
      pb.playing = false;
      pb.finished = false;
      setPlayingId(null);
      setActiveAudioId(msg.id);
      setPlaybackProgress(clamped);
      return;
    }
    pb.finished = false;
    setPlaybackProgress(clamped);
    try {
      const st = await soundRef.current.getStatusAsync();
      if (!st.isLoaded || !st.durationMillis) return;
      await soundRef.current.setPositionAsync(Math.floor(st.durationMillis * clamped));
    } catch {
      /* ignore */
    }
  };

  const cycleSpeed = async () => {
    const pb = playbackRef.current;
    const idx = PLAYBACK_RATES.indexOf(pb.rate as (typeof PLAYBACK_RATES)[number]);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    pb.rate = next;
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
    if (!token || !user || !Number.isFinite(convId) || sending || !canCompose || restricted) return;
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
      if (!applyRestrictionError(e)) Alert.alert(tr("Upload failed"), e instanceof Error ? e.message : tr("Could not send media"), [
        { text: tr("OK") },
      ]);
    } finally {
      setSending(false);
    }
  };

  const onOpenGallery = async () => {
    if (!canCompose || restricted) return;
    const assets = await pickFromLibrary({ mediaTypes: ["images", "videos"], quality: 0.85 });
    if (!assets[0]) return;
    await sendMediaAsset(assets[0]);
  };

  const onOpenCamera = async () => {
    if (!canCompose || restricted) return;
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
      Alert.alert(tr("Translate"), tr("Translation is unavailable right now."));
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
        text: tr("Copy"),
        onPress: () => {
          if (!msg.content) return;
          void Share.share({ message: msg.content }).catch(() => {});
        },
      },
    ];
    if (canCompose && !restricted) buttons.push({
      text: tr("Reply"),
      onPress: () => setReplyTo(msg),
    });
    if (msg.messageType === "text" && msg.content && msg.senderId !== user?.id) {
      buttons.push({
        text: translations[msg.id] ? tr("Hide translation") : tr("Translate"),
        onPress: () => void onTranslate(msg),
      });
    }
    buttons.push({ text: tr("Cancel"), style: "cancel" });
    Alert.alert(tr("Message"), undefined, buttons);
  };

  const myId = user?.id;
  // The avatar/title helpers may use legacy branding hints; write access does not.
  const isSystemBrand = isMessageSystemConversation(meta || {});
  const title = resolveChatHeaderTitle(meta || { otherUserName: "Chat" });
  const subtitle = isSystemBrand
    ? MESSAGE_SYSTEM_SUBTITLE
    : meta?.sourceLabel
      || (String(meta?.conversationType || "").toLowerCase() === "autoparts" ? tr("From Auto Parts") : null)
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
    Alert.alert(tr("Safety"), undefined, [
      {
        text: tr("Report user"),
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: otherUserId, reason: "Chat abuse" },
            token,
          )
            .then(() =>
              Alert.alert(tr("Reported"), tr("Thanks — our team will review this user.")),
            )
            .catch((e: unknown) =>
              Alert.alert(tr("Report failed"), e instanceof Error ? e.message : tr("Try again")),
            ),
      },
      {
        text: tr("Block user"),
        style: "destructive",
        onPress: () =>
          void blockUser(otherUserId, token)
            .then(() => router.back())
            .catch((e: unknown) =>
              Alert.alert(tr("Block failed"), e instanceof Error ? e.message : tr("Try again")),
            ),
      },
      { text: tr("Cancel"), style: "cancel" },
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
        avatarUrl={isSystemBrand ? null : meta?.otherUserAvatar}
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
              <Text style={styles.retryText}>{tr("Retry")}</Text>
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
              <Text style={styles.empty}>{tr("Say hello — this chat is empty.")}</Text>
            }
            ListFooterComponent={
              peerTyping ? (
                <Text style={styles.typing}>{tr("typing…")}</Text>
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
                  item.uploadStatus === "failed" && canCompose && !restricted
                    ? () => retryVoiceMessage(item)
                    : undefined
                }
                onCancelUpload={item.uploadStatus === "uploading" ? () => cancelVoiceUpload(item) : undefined}
                onSeekAudio={(fraction) => void seekAudio(item, fraction)}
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
          <Text style={{ color: "#fff", fontWeight: "800" }}>{tr("Envoyer un devis")}</Text>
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
        {isSystemThread ? (
          <Text testID="chat-system-read-only" style={[styles.readOnlyNotice, { paddingBottom: composerBottomInset }]}>
            {tr("Official notifications — replies are disabled.")}
          </Text>
        ) : !canCompose ? (
          metaReady ? (
            <Pressable accessibilityRole="button" onPress={() => void loadMeta()}>
              <Text style={[styles.readOnlyNotice, { paddingBottom: composerBottomInset }]}>{tr("Retry")}</Text>
            </Pressable>
          ) : <ActivityIndicator style={{ paddingVertical: 12, marginBottom: composerBottomInset }} />
        ) : restricted && !recording ? (
          <AccountRestrictionNotice state={restrictionState} language={lang} onSupport={() => router.push("/support")} bottomInset={composerBottomInset} />
        ) : recordLocked ? (
          <VoiceRecordingOverlay
            visible
            durationMs={recordMs}
            locked
            paused={voiceState === "paused"}
            levels={meterLevels}
            onCancel={() => void voiceSession.cancel()}
            onStop={() => void voiceSession.togglePause()}
            onSend={() => void voiceSession.send()}
            bottomInset={composerBottomInset}
          />
        ) : voicePreview ? (
          <VoicePreviewBar
            uri={voicePreview.uri}
            durationMs={voicePreview.durationMs}
            levels={voicePreview.waveform}
            onDelete={discardPreview}
            onSend={sendPreview}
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
            onMicAccessibleStart={voiceAllowed ? () => beginRecording(true) : undefined}
            onLockRecording={() => voiceSession.lock()}
            onCancelRecording={() => void voiceSession.cancel()}
            sending={sending}
            recording={recording}
            recordMs={recordMs}
            voiceHint={voiceHint}
            voiceAllowed={voiceAllowed}
            galleryTestID="auto-id-a275fa8f"
            sendTestID="auto-id-c2381167"
            bottomInset={composerBottomInset}
            replyPreview={
              replyTo
                ? replyTo.content ||
                  (replyTo.messageType === "image"
                    ? tr("Photo")
                    : replyTo.messageType === "audio"
                      ? tr("Voice message")
                      : tr("Message"))
                : null
            }
            onCancelReply={() => setReplyTo(null)}
          />
        )}
      </View>

      <Modal visible={!!viewerUri} transparent animationType="fade" onRequestClose={() => setViewerUri(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="chat-viewer-close" style={styles.viewer} onPress={() => setViewerUri(null)}>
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
  readOnlyNotice: { textAlign: "center", color: T.muted, fontSize: 13, fontWeight: "600", paddingTop: 12, paddingHorizontal: 16 },
  composerWrap: {
    backgroundColor: T.composerBg,
    zIndex: 5,
    overflow: "visible",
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
