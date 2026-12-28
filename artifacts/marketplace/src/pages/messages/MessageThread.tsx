import { requireTrustedUploadPath } from "@workspace/object-storage-web";
import { confirmAiSharing } from "@/lib/aiConsent";
import { DigitalInvoice } from "@/pages/services/digital/DigitalInvoice";
import { DigitalPaymentRequest } from "@/pages/services/digital/DigitalPaymentRequest";
import { digitalPaymentCanPay, parseDigitalPaymentMessage } from "@/lib/digitalPaymentMessage";
import { DigitalDevisChatCard } from "@/pages/messages/DigitalDevisChatCard";
import React, { useState, useEffect, useRef, useCallback, type ReactNode } from "react";
import { useRestriction } from "@/hooks/useRestriction";
import { isRestrictionError } from "@/lib/restrictionNotice";
import { RestrictionBanner } from "@/components/RestrictionBanner";
import { AdminBlockButton } from "@/components/AdminBlockModal";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import {
  Send, MessageCircle, ArrowLeft, Check, CheckCheck,
  Plus, Camera, Image, Smile, X, Play, Mic, Sun, Moon, Copy, Trash2, Globe, Loader2,
  MoreVertical, UserRound, Flag, Ban, ShoppingBag, ChevronRight, BadgeCheck, Scissors,
} from "lucide-react";
import { insertEmojiAtCursor } from "@/components/EmojiPickerButton";
import TikTokEmojiPanel from "@/components/TikTokEmojiPanel";
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  useGetConversations, useGetMessages, useSendMessage,
  getGetMessagesQueryKey, getGetMessagesQueryOptions, getGetConversationsQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@/contexts/auth";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useSocket } from "@/hooks/useSocket";
import { ChatViewport } from "@/components/ChatViewport";
import { ChatDateDivider } from "@/components/ChatDateDivider";
import { buildChatTimeline, formatChatTime, sameChatGroup } from "@/lib/chatTimeline";
import {
  listPendingVoices,
  recoverStalePendingVoices,
  removePendingVoice,
  savePendingVoice,
  updatePendingVoice,
  type PendingVoiceMessage,
} from "@/lib/voiceOutbox";
import {
  listPendingMessages,
  savePendingMessage,
  updatePendingMessage,
  removePendingMessage,
  newClientMessageId,
  type PendingChatMessage,
} from "@/lib/messageOutbox";
import { compressChatImage } from "@/lib/compressChatImage";
import { publicDisplayName } from "@/lib/publicDisplayName";
import {
  musicPauseForInterruption,
  musicResumeAfterInterruption,
} from "@/lib/musicFocus";
import { type ChatTheme, type ChatMessage, type Conversation, type MsgType, T, FLEXA } from "./chatTheme";
import {
  clearPromoChatDraft,
  readPromoChatDraft,
  type PromoChatDraftPayload,
} from "@/lib/promoVideoContact";
import {
  WHOLESALE_CARD_MESSAGE_TYPE,
  WHOLESALE_QUOTE_MESSAGE_TYPE,
  WHOLESALE_PAYMENT_MESSAGE_TYPE,
  parseWholesaleCard,
  parseWholesaleQuoteCard,
  parseWholesalePaymentCard,
} from "@/lib/wholesaleChatCard";
import { formatMoney } from "@/lib/wholesaleApi";
import {
  consumeWholesaleChatReturn,
  peekWholesaleChatReturn,
} from "@/lib/wholesaleNavContext";
import {
  SERVICES_CARD_MESSAGE_TYPE,
  SERVICES_INBOX_LABEL,
  parseServicesCard,
} from "@/lib/servicesChatCard";
import {
  DIGITAL_SERVICES_CARD_MESSAGE_TYPE,
  DIGITAL_SERVICES_INBOX_LABEL,
  digitalServicesCardHref,
  formatDigitalServicesCardPrice,
  parseDigitalServicesCard,
} from "@/lib/digitalServicesChatCard";
import { consumeServicesChatReturn } from "@/lib/servicesNavContext";
import {
  AUTOPARTS_CARD_MESSAGE_TYPE,
  parseAutopartsCard,
} from "@/lib/autopartsChatCard";
import { formatAutopartsPrice } from "@/lib/autopartsApi";
import { consumeAutopartsChatReturn } from "@/lib/autopartsNavContext";
import {
  MARKET_CARD_MESSAGE_TYPE,
  MARKET_SOURCE_LABEL_EN,
  formatMarketCardPrice,
  parseMarketCard,
} from "@/lib/marketChatCard";
import {
  BEAUTY_CARD_MESSAGE_TYPE,
  BEAUTY_SOURCE_LABEL,
  parseBeautyCard,
} from "@/lib/beautyChatCard";
import {
  RESTAURANT_CARD_MESSAGE_TYPE,
  RESTAURANT_SOURCE_LABEL,
  formatRestaurantCardPrice,
  parseRestaurantCard,
} from "@/lib/restaurantChatCard";
import { consumeBeautyChatReturn } from "@/lib/beautyNavContext";
import { formatBeautyPrice } from "@/lib/beautyApi";
import {
  conversationHeaderAvatarUrl,
  conversationHeaderTitle,
} from "@/lib/conversationDisplay";

let _animInjected = false;
function injectChatAnimations() {
  if (_animInjected || typeof document === "undefined") return;
  _animInjected = true;
  const el = document.createElement("style");
  el.textContent = `
    @keyframes msgIn { from { transform: translateY(6px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
    @keyframes menuIn { from { transform: scale(0.92) translateY(4px); opacity: 0; } to { transform: scale(1) translateY(0); opacity: 1; } }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes recordWave { from { transform: scaleY(0.55); } to { transform: scaleY(1); } }
    @keyframes wa-voice-spin {
      from { transform: rotate(-90deg); }
      to { transform: rotate(270deg); }
    }
    .msg-bubble-anim { animation: msgIn 120ms ease-out; }
    .menu-anim { animation: menuIn 100ms ease-out; }
    /* iOS/WebView: long-press must open our menu, not native blue text handles */
    .chat-msg-bubble, .chat-msg-bubble * {
      -webkit-user-select: none !important;
      user-select: none !important;
      -webkit-touch-callout: none !important;
      -webkit-tap-highlight-color: transparent;
    }
  `;
  document.head.appendChild(el);
}
injectChatAnimations();

function formatLastSeen(lastSeenAt: string | null, t: (k: string, o?: any) => string): string {
  if (!lastSeenAt) return "";
  const diff = Math.floor((Date.now() - new Date(lastSeenAt).getTime()) / 1000);
  if (diff < 60) return t("messages.lastSeenJustNow");
  if (diff < 3600) return t("messages.lastSeenMinutes", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("messages.lastSeenHours", { n: Math.floor(diff / 3600) });
  return t("messages.lastSeenDays", { n: Math.floor(diff / 86400) });
}

function normalizeUploadMime(raw: string, fallback: string): string {
  const base = String(raw || "").split(";")[0].trim().toLowerCase();
  // iOS MediaRecorder sometimes labels AAC/M4A voice as video/mp4 or audio/x-m4a.
  if (base === "video/mp4" || base === "audio/x-m4a" || base === "audio/aac") {
    return "audio/mp4";
  }
  if (base === "audio/m4a") return "audio/m4a";
  if (base.startsWith("audio/") || base.startsWith("image/") || base.startsWith("video/")) {
    return base;
  }
  return fallback;
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: string }).name;
  return name === "AbortError" || name === "TimeoutError";
}

function putViaXhr(
  uploadURL: string,
  file: Blob,
  mime: string,
  token: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ url?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      fn();
    };
    const timer = window.setTimeout(() => {
      finish(() => {
        try { xhr.abort(); } catch { /* ignore */ }
        reject(new Error("Upload timed out"));
      });
    }, timeoutMs);

    const onAbort = () => {
      finish(() => {
        try { xhr.abort(); } catch { /* ignore */ }
        reject(new Error("Upload timed out"));
      });
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    xhr.open("PUT", requireTrustedUploadPath(uploadURL));
    xhr.setRequestHeader("Content-Type", mime);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.responseType = "json";
    xhr.onload = () => {
      finish(() => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve((xhr.response ?? {}) as { url?: string });
          return;
        }
        const err =
          (xhr.response && (xhr.response.error || xhr.response.message)) ||
          `Upload failed (${xhr.status})`;
        reject(new Error(String(err)));
      });
    };
    xhr.onerror = () => finish(() => reject(new Error("Upload failed")));
    xhr.onabort = () => finish(() => reject(new Error("Upload timed out")));
    // XHR sets Content-Length for Blob bodies — fetch often omits it on iOS WKWebView.
    xhr.send(file);
  });
}

async function uploadMedia(
  file: Blob,
  contentType: string,
  token: string,
  timeoutMs = 35_000,
): Promise<string> {
  if (!file.size || file.size < 1) {
    throw new Error("Empty media file");
  }
  if (!token) {
    throw new Error("Not signed in");
  }
  const mime = normalizeUploadMime(contentType || file.type, "application/octet-stream");
  const controller = new AbortController();
  let timeoutId = 0;

  // WKWebView / some Android WebViews ignore fetch AbortSignal on body uploads.
  // Promise.race guarantees we always settle so the voice queue cannot jam.
  const hardTimeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      try { controller.abort(); } catch { /* ignore */ }
      reject(new Error("Upload timed out"));
    }, timeoutMs);
  });

  const run = async (): Promise<string> => {
    const presignRes = await fetch("/api/storage/uploads/request-url", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: "media", size: file.size, contentType: mime }),
      signal: controller.signal,
    });
    if (!presignRes.ok) {
      const err = await presignRes.json().catch(() => ({}));
      throw new Error((err as any).error || "Presign failed");
    }
    const { uploadURL, objectPath } = await presignRes.json();
    const data = await putViaXhr(uploadURL, file, mime, token, timeoutMs, controller.signal);
    // The upload proxy returns the real persisted-media URL. Wasabi URLs are
    // same-origin `/api/storage/...` paths, while legacy Cloudinary responses
    // may be absolute HTTPS URLs. Do not discard the Wasabi path and fall back
    // to `objectPath`: that value is only a pre-upload placeholder.
    if (
      typeof data?.url === "string" &&
      (/^https:\/\//i.test(data.url) || data.url.startsWith("/api/storage/"))
    ) {
      return data.url;
    }
    return `/api/storage/objects${(objectPath as string).replace(/^\/objects/, "")}`;
  };

  // Keep a handle so a late AbortError after timeout cannot become unhandled.
  const runPromise = run();
  void runPromise.catch(() => {});

  try {
    return await Promise.race([runPromise, hardTimeout]);
  } catch (error) {
    if (isAbortError(error) || (error instanceof Error && /timed out/i.test(error.message))) {
      throw new Error("Upload timed out");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// ─── Context Menu ─────────────────────────────────────────────────────────────
function BubbleContextMenu({
  isMe, hasText, text, theme, onCopy, onDelete, onClose,
}: {
  isMe: boolean; hasText: boolean; text: string;
  theme: (typeof T)[ChatTheme]; onCopy: () => void; onDelete: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = theme;
  useEffect(() => {
    const h = () => onClose();
    document.addEventListener("pointerdown", h, { capture: true });
    return () => document.removeEventListener("pointerdown", h, { capture: true });
  }, [onClose]);
  return (
    <div
      className="menu-anim"
      onPointerDown={e => e.stopPropagation()}
      style={{
        position: "absolute",
        [isMe ? "right" : "left"]: 0,
        bottom: "calc(100% + 6px)",
        zIndex: 200,
        background: c.contextBg,
        border: `1px solid ${c.contextBorder}`,
        borderRadius: 12,
        overflow: "hidden",
        minWidth: 160,
        boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
      }}
    >
      {hasText && (
        <button
          type="button"
          onClick={onCopy}
          style={{
            display: "flex", alignItems: "center", gap: 10,
            width: "100%", padding: "11px 16px",
            background: "none", border: "none", cursor: "pointer",
            color: c.contextText, fontSize: 14, fontWeight: 500,
          }}
        >
          <Copy style={{ width: 15, height: 15, opacity: 0.7 }} />
          {t("messages.copy")}
        </button>
      )}
      {isMe && (
        <button
          type="button"
          onClick={onDelete}
          style={{
            display: "flex", alignItems: "center", gap: 10,
            width: "100%", padding: "11px 16px",
            background: "none", border: "none", cursor: "pointer",
            color: c.contextDestructive, fontSize: 14, fontWeight: 500,
            borderTop: `1px solid ${c.contextBorder}`,
          }}
        >
          <Trash2 style={{ width: 15, height: 15 }} />
          {t("messages.deleteMsg")}
        </button>
      )}
    </div>
  );
}

// ─── Fullscreen Media Modal ───────────────────────────────────────────────────
function MediaModal({ url, type, onClose }: { url: string; type: "image" | "video"; onClose: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        background: "rgba(0,0,0,0.96)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >
      <button
        onClick={onClose}
        style={{
          position: "absolute", top: 16, left: 16,
          width: 44, height: 44, borderRadius: "50%",
          background: "rgba(255,255,255,0.12)", border: "none",
          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
          color: "#fff", zIndex: 1,
        }}
        aria-label={t("messages.back")}
      >
        <ArrowLeft style={{ width: 22, height: 22 }} />
      </button>
      {type === "image" ? (
        <img
          src={url} alt="" onClick={e => e.stopPropagation()}
          style={{ maxWidth: "95vw", maxHeight: "90vh", objectFit: "contain", borderRadius: 10 }}
        />
      ) : (
        <video
          src={url} controls autoPlay playsInline onClick={e => e.stopPropagation()}
          style={{ maxWidth: "95vw", maxHeight: "90vh", borderRadius: 10, outline: "none" }}
        />
      )}
    </div>
  );
}

// ─── Audio Bubble ─────────────────────────────────────────────────────────────
// The live recording meter keeps its original density.
const WAVE_BARS = [
  0.30,0.55,0.45,0.72,0.48,1.00,0.65,0.85,0.38,0.90,
  0.62,0.45,0.78,0.32,0.95,0.58,0.80,0.42,0.68,0.52,
  0.88,0.35,0.65,0.50,0.75,0.45,0.60,0.30,
];
// Shared across voice bubbles so starting one pauses the previous recording.
let _globalAudioEl: HTMLAudioElement | null = null;

type VoicePendingPhase = "queued" | "uploading" | "sending" | "waiting" | "failed";

const AudioBubble = React.memo(function AudioBubble({
  src, isMe, theme, timestamp, statusIcon, isListened, onListened,
  pendingPhase, onCancelPending, onRetryPending, knownDurationSec,
}: {
  src: string; isMe: boolean; theme: (typeof T)[ChatTheme];
  timestamp: string; statusIcon: React.ReactNode;
  isListened: boolean; onListened?: () => void;
  /** WhatsApp-style pending send: progress+X replaces play; no status text row. */
  pendingPhase?: VoicePendingPhase | null;
  onCancelPending?: () => void;
  onRetryPending?: () => void;
  /** Prefer recorded duration when iOS metadata stays at 0:00. */
  knownDurationSec?: number;
}) {
  const { t } = useTranslation();
  const audioRef     = useRef<HTMLAudioElement>(null);
  const rafRef       = useRef<number | null>(null);
  const playingRef   = useRef(false);                       // used inside rAF loop
  const dotRef       = useRef<HTMLDivElement>(null);
  const timeRef      = useRef<HTMLSpanElement>(null);
  const listenedRef  = useRef(false);
  const stallRef     = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [playing,  setPlaying]  = useState(false);
  const [duration, setDuration] = useState(knownDurationSec && knownDurationSec > 0 ? knownDurationSec : 0);
  const [fracSnap, setFracSnap] = useState(0);
  const [playbackError, setPlaybackError] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const fillRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const inFlight = pendingPhase === "uploading" || pendingPhase === "sending";
  const pendingFailed = pendingPhase === "failed";
  const EMERALD = "#065F46";
  const EMERALD_TRACK = "#D1FAE5";

  useEffect(() => {
    if (knownDurationSec && knownDurationSec > 0 && (!Number.isFinite(duration) || duration <= 0)) {
      setDuration(knownDurationSec);
    }
  }, [knownDurationSec, duration]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  // ── colours ──────────────────────────────────────────────────────────────
  const PLAYED_COLOR = EMERALD;
  const IDLE_COLOR   = theme.isDark ? "rgba(255,255,255,0.18)" : EMERALD_TRACK;
  const iconColor    = "#FFFFFF";
  const timeColor    = isMe ? (theme.isDark ? "#A7F3D0" : "#064E3B") : theme.timeIn;

  // ── direct-DOM linear progress at 60 fps (synced to audio engine) ────────
  const paintFrame = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    const frac = el.duration > 0 ? Math.min(1, el.currentTime / el.duration) : 0;

    if (fillRef.current) fillRef.current.style.width = `${frac * 100}%`;
    if (dotRef.current) {
      dotRef.current.style.left = `calc(${frac * 100}% - 6px)`;
      dotRef.current.style.opacity = frac > 0 || !el.paused ? "1" : "0";
    }

    if (timeRef.current) {
      const cur = el.currentTime;
      const tot = el.duration > 0 ? el.duration : duration;
      const fmt = (s: number) => {
        if (!isFinite(s) || s < 0) return "0:00";
        const m2 = Math.floor(s / 60);
        const s2 = Math.floor(s % 60);
        return `${m2}:${s2.toString().padStart(2, "0")}`;
      };
      timeRef.current.textContent =
        frac > 0.001 || !el.paused
          ? `${fmt(cur)} / ${fmt(tot)}`
          : fmt(tot);
    }
  }, [duration]);

  const startRaf = useCallback(() => {
    playingRef.current = true;
    const tick = () => {
      if (!playingRef.current) return;
      paintFrame();
      rafRef.current = requestAnimationFrame(tick);
    };
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, [paintFrame]);

  const stopRaf = useCallback(() => {
    playingRef.current = false;
    if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
  }, []);

  // Cleanup on unmount — release soft music hold if this bubble owned audio focus.
  useEffect(() => {
    return () => {
      stopRaf();
      const owned = _globalAudioEl === audioRef.current;
      if (owned) {
        _globalAudioEl = null;
        musicResumeAfterInterruption("chat-voice-unmount");
      }
      if (stallRef.current) clearTimeout(stallRef.current);
    };
  }, [stopRaf]);

  // iOS Safari/WKWebView needs an explicit load after the media source changes.
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    setPlaybackError(false);
    el.load();
  }, [src]);

  // ── controls ─────────────────────────────────────────────────────────────
  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playingRef.current) {
      el.pause();
      return;
    }
    if (_globalAudioEl && _globalAudioEl !== el) _globalAudioEl.pause();
    _globalAudioEl = el;
    setPlaybackError(false);
    if (el.error || el.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) el.load();
    // Finished → restart from beginning on next Play.
    if (el.ended || (el.duration > 0 && el.currentTime >= el.duration - 0.05)) {
      el.currentTime = 0;
      setFracSnap(0);
      if (fillRef.current) fillRef.current.style.width = "0%";
    }
    musicPauseForInterruption("chat-voice-playback");
    el.play().catch(() => {
      setPlaying(false);
      setPlaybackError(true);
      if (_globalAudioEl === el) _globalAudioEl = null;
      musicResumeAfterInterruption("chat-voice-playback-error");
    });
  };

  const seekFromClientX = (clientX: number) => {
    const el = audioRef.current;
    const track = trackRef.current;
    if (!el || !track || !(el.duration > 0)) return;
    const rect = track.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    el.currentTime = frac * el.duration;
    setFracSnap(frac);
    paintFrame();
  };

  const handlePlay = () => {
    setPlaying(true);
    startRaf();
    // Ensure latch even if play() raced ahead of toggle's soft-pause.
    musicPauseForInterruption("chat-voice-playback");
    if (!isMe && !isListened && !listenedRef.current) {
      listenedRef.current = true;
      onListened?.();
    }
  };

  const handlePause = () => {
    setPlaying(false);
    stopRaf();
    paintFrame();
    // User paused the voice note (or switched bubbles) — resume music if eligible.
    musicResumeAfterInterruption("chat-voice-playback-pause");
  };

  const handleEnded = () => {
    setPlaying(false);
    stopRaf();
    setFracSnap(1);
    // Keep bar at 100% — do not auto-replay.
    if (fillRef.current) fillRef.current.style.width = "100%";
    if (dotRef.current) {
      dotRef.current.style.left = "calc(100% - 6px)";
      dotRef.current.style.opacity = "1";
    }
    if (timeRef.current && audioRef.current) {
      const d = audioRef.current.duration;
      const fmt = (s: number) => {
        const m2 = Math.floor(s / 60); const s2 = Math.floor(s % 60);
        return `${m2}:${s2.toString().padStart(2, "0")}`;
      };
      timeRef.current.textContent = `${fmt(d)} / ${fmt(d)}`;
    }
    if (_globalAudioEl === audioRef.current) _globalAudioEl = null;
    musicResumeAfterInterruption("chat-voice-playback-end");
  };

  // Stall recovery
  const handleStall = () => {
    const el = audioRef.current;
    if (!el || el.paused) return;
    if (stallRef.current) clearTimeout(stallRef.current);
    stallRef.current = setTimeout(() => {
      if (el && !el.paused && el.readyState < 3) {
        const t = el.currentTime; el.load(); el.currentTime = t; el.play().catch(() => {});
      }
    }, 400);
  };

  // Duration display (shown before playback / after end)
  const fmtSecs = (s: number) => {
    if (!isFinite(s) || s <= 0) return "0:00";
    const m2 = Math.floor(s / 60); const s2 = Math.floor(s % 60);
    return `${m2}:${s2.toString().padStart(2, "0")}`;
  };

  const updateAudioDuration = () => {
    const actualDuration = audioRef.current?.duration;
    if (typeof actualDuration === "number" && Number.isFinite(actualDuration) && actualDuration > 0) {
      setDuration(actualDuration);
    }
  };

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <div
      data-testid="chat-audio-linear"
      style={{
        padding: "8px 10px 6px 8px",
        width: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        background: isMe ? (theme.isDark ? "rgba(6,95,70,0.25)" : "#ECFDF5") : undefined,
        borderRadius: 12,
      }}
    >
      <audio
        ref={audioRef} src={src} preload="auto"
        onPlaying={handlePlay}
        onPause={handlePause}
        onEnded={handleEnded}
        onLoadedMetadata={updateAudioDuration}
        onDurationChange={updateAudioDuration}
        onStalled={handleStall} onSuspend={handleStall}
        onError={() => { setPlaying(false); setPlaybackError(true); stopRaf(); }}
      />

      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 34 }}>

        {/* ── Play / Pause — or WhatsApp upload cancel (progress ring + X) ── */}
        {inFlight ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onCancelPending?.(); }}
            aria-label={t("messages.voiceCancelSend")}
            title={t("messages.voiceCancelSend")}
            style={{
              flexShrink: 0, width: 34, height: 34, borderRadius: "50%",
              background: "transparent", border: "none", cursor: "pointer", padding: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              position: "relative", color: EMERALD,
              WebkitTapHighlightColor: "transparent",
            }}
          >
            <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" style={{ position: "absolute", inset: 0 }}>
              <circle cx="17" cy="17" r="14" fill="none" stroke={IDLE_COLOR} strokeWidth="2.5" />
              <circle
                cx="17" cy="17" r="14" fill="none"
                stroke={EMERALD}
                strokeWidth="2.5" strokeLinecap="round"
                strokeDasharray="66 88" strokeDashoffset="0"
                style={{ transformOrigin: "17px 17px", animation: "wa-voice-spin 1s linear infinite" }}
              />
            </svg>
            <span style={{
              width: 22, height: 22, borderRadius: "50%",
              background: EMERALD,
              display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1,
              color: "#fff",
            }}>
              <X style={{ width: 13, height: 13 }} strokeWidth={2.75} />
            </span>
          </button>
        ) : (
          <button
            type="button" onClick={toggle}
            data-testid="chat-audio-play"
            aria-label={t(playing ? "messages.voicePause" : "messages.voicePlay")}
            style={{
              flexShrink: 0, width: 34, height: 34, borderRadius: "50%",
              background: EMERALD,
              border: "none", cursor: "pointer", padding: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              color: iconColor, transition: "background 0.15s",
              WebkitTapHighlightColor: "transparent",
            }}
          >
            {playing ? (
              <span style={{ display: "flex", gap: 2.5, alignItems: "center" }}>
                <span style={{ width: 3, height: 11, borderRadius: 1.5, background: "currentColor", display: "block" }} />
                <span style={{ width: 3, height: 11, borderRadius: 1.5, background: "currentColor", display: "block" }} />
              </span>
            ) : (
              <svg width="11" height="13" viewBox="0 0 13 15" fill="currentColor" style={{ marginLeft: 2 }}>
                <path d="M0 0 L13 7.5 L0 15 Z" />
              </svg>
            )}
          </button>
        )}

        {/* ── Linear progress bar (no waveform) ── */}
        <div
          ref={trackRef}
          data-testid="chat-audio-progress"
          role="slider"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fracSnap * 100)}
          onClick={(e) => { e.stopPropagation(); seekFromClientX(e.clientX); }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            seekFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons !== 1) return;
            seekFromClientX(e.clientX);
          }}
          style={{
            flex: 1, minWidth: 48, position: "relative", height: 22,
            display: "flex", alignItems: "center", cursor: "pointer",
          }}
        >
          <div style={{
            width: "100%", height: 4, borderRadius: 2, background: IDLE_COLOR,
            position: "relative", overflow: "visible",
          }}>
            <div
              ref={fillRef}
              style={{
                position: "absolute", left: 0, top: 0, bottom: 0,
                width: `${fracSnap * 100}%`, borderRadius: 2, background: PLAYED_COLOR,
              }}
            />
            <div
              ref={dotRef}
              style={{
                position: "absolute", top: "50%", transform: "translateY(-50%)",
                left: "calc(0% - 6px)", opacity: 0,
                width: 12, height: 12, borderRadius: "50%",
                background: "#fff", border: `2px solid ${PLAYED_COLOR}`,
                pointerEvents: "none", boxSizing: "border-box",
              }}
            />
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {!inFlight && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPlaybackRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 2 : 1));
              }}
              aria-label={t("messages.playbackSpeed", { defaultValue: "Playback speed" })}
              style={{
                border: "none", cursor: "pointer", borderRadius: 8,
                padding: "2px 5px", fontSize: 10, fontWeight: 800,
                background: EMERALD_TRACK,
                color: "#064E3B", minWidth: 28, minHeight: 22,
              }}
            >
              {playbackRate === 1 ? "1x" : playbackRate === 1.5 ? "1.5x" : "2x"}
            </button>
          )}
          <span
            ref={timeRef}
            style={{ fontSize: 10, color: timeColor, fontVariantNumeric: "tabular-nums", minWidth: 44, fontWeight: 700 }}
          >
            {fmtSecs(duration)}
          </span>
          <span style={{ fontSize: 10, color: timeColor, whiteSpace: "nowrap" }}>{timestamp}</span>
          {pendingFailed ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRetryPending?.(); }}
              aria-label={t("messages.voiceRetry")}
              title={t("messages.voiceNotSent")}
              style={{
                border: "none", cursor: "pointer", padding: 0,
                width: 16, height: 16, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: theme.isDark ? "#F87171" : "#DC2626",
                color: "#fff", fontSize: 11, fontWeight: 800, lineHeight: 1,
              }}
            >
              !
            </button>
          ) : statusIcon ? (
            <span style={{ display: "flex", alignItems: "center" }}>{statusIcon}</span>
          ) : null}
        </div>
      </div>
      {playbackError && (
        <p style={{
          margin: "2px 0 0 38px", fontSize: 10,
          color: theme.isDark ? "#FCA5A5" : "#991B1B",
        }}>
          {t("messages.voicePlaybackError")}
        </p>
      )}
    </div>
  );
});

function PendingVoiceBubble({
  item,
  theme,
  isSending,
  onRetry,
  onCancel,
}: {
  item: PendingVoiceMessage;
  theme: (typeof T)[ChatTheme];
  isSending: boolean;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [src, setSrc] = useState("");
  const [staleUpload, setStaleUpload] = useState(false);
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  const status = item.status
    || (isSending ? (item.mediaUrl ? "sending" : "uploading") : item.lastError ? "failed" : offline ? "waiting_connection" : "queued");
  // If a WebView upload never settles, surface retry instead of eternal in-flight UI.
  useEffect(() => {
    if (status !== "uploading" && status !== "sending") {
      setStaleUpload(false);
      return;
    }
    const timer = window.setTimeout(() => setStaleUpload(true), 50_000);
    return () => window.clearTimeout(timer);
  }, [status, item.id, item.createdAt]);
  const failed = (status === "failed" && !isSending) || staleUpload;
  const waiting = status === "waiting_connection" || (offline && !isSending && !failed);
  const phase: VoicePendingPhase = failed
    ? "failed"
    : status === "uploading"
      ? "uploading"
      : status === "sending" || isSending
        ? "sending"
        : waiting
          ? "waiting"
          : "queued";
  const statusLabel = t(
    failed ? "messages.voiceNotSent"
      : phase === "uploading" || phase === "sending" ? "messages.voiceSending"
        : waiting ? "messages.voiceWaitingConnection"
          : "messages.voiceWaiting",
  );

  useEffect(() => {
    const objectUrl = URL.createObjectURL(new Blob([item.bytes], { type: item.mimeType }));
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [item.bytes, item.mimeType]);

  // WhatsApp clock while pending — never "Sending…" / "Cancel send" text under the bubble.
  const clockIcon = (
    <span
      title={statusLabel}
      aria-label={statusLabel}
      role="status"
      style={{
        width: 14, height: 14, borderRadius: "50%",
        border: `1.5px solid ${theme.timeOut}`,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        position: "relative", boxSizing: "border-box",
      }}
    >
      <span style={{
        position: "absolute", width: 1.5, height: 4, background: theme.timeOut,
        top: 2.5, left: "50%", marginLeft: -0.75, borderRadius: 1, transformOrigin: "50% 100%",
      }} />
      <span style={{
        position: "absolute", width: 3.5, height: 1.5, background: theme.timeOut,
        top: 5.5, left: "50%", marginLeft: -0.5, borderRadius: 1,
      }} />
    </span>
  );

  return (
    <div
      className="msg-bubble-anim chat-msg-bubble"
      style={{ display: "flex", alignItems: "flex-end", width: "100%", overflow: "hidden" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div style={{ flex: 1 }} />
      <div style={{
        width: "min(200px, 85%)",
        maxWidth: "min(200px, 85%)",
        minWidth: 0,
        borderRadius: "12px 12px 4px 12px",
        background: theme.bubbleOut,
        border: (theme as any).bubbleOutBorder ? `1px solid ${(theme as any).bubbleOutBorder}` : undefined,
        boxShadow: !theme.isDark ? "0 3px 10px rgba(34,55,41,0.055)" : undefined,
        overflow: "hidden",
        WebkitUserSelect: "none",
        userSelect: "none",
      }}>
        {src && (
          <AudioBubble
            src={src}
            isMe
            theme={theme}
            timestamp={formatChatTime(item.createdAt, i18n.language)}
            statusIcon={failed ? null : clockIcon}
            isListened={false}
            pendingPhase={phase}
            onCancelPending={onCancel}
            onRetryPending={onRetry}
            knownDurationSec={item.durationSec}
          />
        )}
      </div>
    </div>
  );
}

// ─── Message Bubble ───────────────────────────────────────────────────────────
function MsgBubble({
  msg, isMe, isLastInGroup, isLastSentByMe, onMediaTap, theme, onAudioListened,
  translation, isTranslating, onTranslate, onDeleteMsg,
}: {
  msg: ChatMessage; isMe: boolean; isLastInGroup: boolean; isLastSentByMe: boolean;
  onMediaTap: (url: string, type: "image" | "video") => void;
  onAudioListened?: (msgId: number) => void;
  onDeleteMsg?: (msgId: number) => void;
  theme: (typeof T)[ChatTheme];
  translation?: { translatedText: string; detectedLanguage: string } | null;
  isTranslating?: boolean;
  onTranslate?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const c = theme;
  const [showMenu, setShowMenu] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (msg.isDeleted) {
    return (
      <div style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "2px 8px" }}>
        <span style={{ fontSize: 12, color: theme.timeOut, fontStyle: "italic", opacity: 0.55 }}>
          {t("messages.deletedMessage")} · {formatChatTime(msg.createdAt, i18n.language)}
        </span>
      </div>
    );
  }

  const msgTypeRaw = String(msg.messageType || "");
  const servicesCard =
    msgTypeRaw === SERVICES_CARD_MESSAGE_TYPE || msgTypeRaw === "services_card"
      ? parseServicesCard(msg.content)
      : null;

  if (servicesCard) {
    const img = servicesCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      servicesCard.price != null && servicesCard.price > 0 && servicesCard.currency
        ? `${formatMoney(servicesCard.price, servicesCard.currency)}${
            servicesCard.priceType === "hourly" ? " / hr" : ""
          }`
        : servicesCard.priceType === "quote"
          ? "Quote"
          : null;
    const locationLabel =
      servicesCard.serviceLocation === "at_customer"
        ? "At customer"
        : servicesCard.serviceLocation === "at_business"
          ? "At business"
          : servicesCard.serviceLocation === "both"
            ? "At business or customer"
            : null;
    const viewHref = servicesCard.offeringId
      ? `/services/service/${servicesCard.offeringId}`
      : `/services/${servicesCard.businessId}`;
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="services-offering-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#F1F5F4" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: c.listSub }}>
                <ShoppingBag style={{ width: 28, height: 28 }} />
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.greenMid }}>
              {SERVICES_INBOX_LABEL}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {servicesCard.title}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
              {servicesCard.businessName}
            </p>
            {priceLabel && (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: FLEXA.orange }}>
                {priceLabel}
                {servicesCard.priceType && servicesCard.priceType !== "quote" && servicesCard.priceType !== "hourly"
                  ? ` · ${servicesCard.priceType}`
                  : ""}
              </p>
            )}
            {locationLabel && (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>{locationLabel}</p>
            )}
            <Link href={viewHref} style={{ textDecoration: "none" }}>
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: `1.5px solid ${FLEXA.orange}`,
                  color: FLEXA.orange,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                View Service
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const digitalPayment = parseDigitalPaymentMessage(msgTypeRaw, msg.content);
  if (digitalPayment) {
    const canPay = digitalPayment.kind === "request" && digitalPaymentCanPay(digitalPayment.status) && !isMe;
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
      >
        <DigitalDevisChatCard payment={digitalPayment} canPay={canPay} />
      </div>
    );
  }

  const digitalServicesCard =
    msgTypeRaw === DIGITAL_SERVICES_CARD_MESSAGE_TYPE ||
    msgTypeRaw === "digital_services_card" ||
    msgTypeRaw === "digital_service_card"
      ? parseDigitalServicesCard(msg.content)
      : parseDigitalServicesCard(
          msgTypeRaw === "text" && msg.content?.includes('"digital_service_card"')
            ? msg.content
            : null,
        );

  if (digitalServicesCard) {
    const img = digitalServicesCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      digitalServicesCard.price != null && digitalServicesCard.price > 0
        ? formatDigitalServicesCardPrice(
            digitalServicesCard.price,
            digitalServicesCard.currency,
          )
        : null;
    const viewHref = digitalServicesCardHref(digitalServicesCard);
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="digital-service-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#F1F5F4" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: c.listSub }}>
                <ShoppingBag style={{ width: 28, height: 28 }} />
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.greenMid }}>
              {DIGITAL_SERVICES_INBOX_LABEL}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {digitalServicesCard.title}
            </p>
            {digitalServicesCard.sellerName ? (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
                {digitalServicesCard.sellerName}
              </p>
            ) : null}
            {priceLabel ? (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: FLEXA.orange }}>
                {priceLabel}
              </p>
            ) : null}
            <Link href={viewHref} style={{ textDecoration: "none" }}>
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: `1.5px solid ${FLEXA.orange}`,
                  color: FLEXA.orange,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {t("services.viewGig", { defaultValue: "View gig" })}
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const restaurantCard =
    msgTypeRaw === RESTAURANT_CARD_MESSAGE_TYPE || msgTypeRaw === "restaurant_card"
      ? parseRestaurantCard(msg.content)
      : parseRestaurantCard(
          msgTypeRaw === "text" && msg.content?.includes('"restaurant_product_card"')
            ? msg.content
            : null,
        );

  if (restaurantCard) {
    const img = restaurantCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      restaurantCard.price > 0
        ? formatRestaurantCardPrice(restaurantCard.price, restaurantCard.currency)
        : null;
    const metaBits = [restaurantCard.restaurantName, restaurantCard.city].filter(Boolean);
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="restaurant-product-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#ECFDF5" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#146C43" }}>
                <span style={{ fontSize: 28, fontWeight: 800 }}>R</span>
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#146C43" }}>
              {RESTAURANT_SOURCE_LABEL}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {restaurantCard.title}
            </p>
            {metaBits.length > 0 && (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
                {metaBits.join(" · ")}
              </p>
            )}
            {priceLabel && (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: "#146C43" }}>
                {priceLabel}
              </p>
            )}
            <Link href={`/restaurant/${restaurantCard.restaurantId}`} style={{ textDecoration: "none" }}>
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: "1.5px solid #146C43",
                  color: "#146C43",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                View restaurant
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const beautyCard =
    msgTypeRaw === BEAUTY_CARD_MESSAGE_TYPE || msgTypeRaw === "beauty_card"
      ? parseBeautyCard(msg.content)
      : parseBeautyCard(
          msgTypeRaw === "text" && msg.content?.includes("[beauty-service:")
            ? msg.content
            : null,
        );

  if (beautyCard) {
    const img = beautyCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      beautyCard.priceMinor > 0
        ? formatBeautyPrice(beautyCard.priceMinor / 100, beautyCard.currency)
        : null;
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="beauty-service-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#FDF2F8" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#9D174D" }}>
                <Scissors style={{ width: 28, height: 28 }} />
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#9D174D" }}>
              {BEAUTY_SOURCE_LABEL}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {beautyCard.title}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
              {beautyCard.businessName}
              {beautyCard.professionalName ? ` · ${beautyCard.professionalName}` : ""}
            </p>
            {priceLabel && (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: "#9D174D" }}>
                {priceLabel}
              </p>
            )}
            <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
              {beautyCard.durationMinutes} min
            </p>
            <Link href={`/beauty/service/${beautyCard.serviceId}`} style={{ textDecoration: "none" }}>
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: "1.5px solid #9D174D",
                  color: "#9D174D",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {t("beauty.viewService", { defaultValue: "View Service" })}
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const marketCard =
    msgTypeRaw === MARKET_CARD_MESSAGE_TYPE || msgTypeRaw === "market_listing_card"
      ? parseMarketCard(msg.content)
      : parseMarketCard(msg.content);

  if (marketCard) {
    const img = marketCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      marketCard.price > 0
        ? formatMarketCardPrice(marketCard.price, marketCard.currency)
        : null;
    const metaBits = [
      marketCard.condition,
      marketCard.city,
      marketCard.sellerName,
    ].filter(Boolean);
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="market-product-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#F1F5F4" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: c.listSub }}>
                <ShoppingBag style={{ width: 28, height: 28 }} />
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.orange }}>
              {t("market.fromFlexaMarket", { defaultValue: MARKET_SOURCE_LABEL_EN })}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {marketCard.title}
            </p>
            {priceLabel && (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: FLEXA.orange }}>
                {priceLabel}
              </p>
            )}
            {metaBits.length > 0 && (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
                {metaBits.join(" · ")}
              </p>
            )}
            <Link href={`/listings/${marketCard.listingId}`} style={{ textDecoration: "none" }}>
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: `1.5px solid ${FLEXA.orange}`,
                  color: FLEXA.orange,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {t("market.viewListing", { defaultValue: "View listing" })}
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const autopartsCard =
    msgTypeRaw === AUTOPARTS_CARD_MESSAGE_TYPE || msgTypeRaw === "autoparts_card"
      ? parseAutopartsCard(msg.content)
      : null;

  if (autopartsCard) {
    const img = autopartsCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      autopartsCard.price > 0
        ? formatAutopartsPrice(autopartsCard.price, autopartsCard.currency)
        : null;
    const metaBits = [
      autopartsCard.brand,
      autopartsCard.oem ? `OEM ${autopartsCard.oem}` : null,
      autopartsCard.condition,
      autopartsCard.storeName,
    ].filter(Boolean);
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="autoparts-product-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#F1F5F4" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: c.listSub }}>
                <ShoppingBag style={{ width: 28, height: 28 }} />
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.greenMid }}>
              {t("autoparts.fromAutoParts", { defaultValue: "From Auto Parts" })}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {autopartsCard.title}
            </p>
            {priceLabel && (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: FLEXA.orange }}>
                {priceLabel}
              </p>
            )}
            {metaBits.length > 0 && (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
                {metaBits.join(" · ")}
              </p>
            )}
            <Link
              href={`/autoparts/product/${autopartsCard.listingId}`}
              style={{ textDecoration: "none" }}
            >
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: `1.5px solid ${FLEXA.orange}`,
                  color: FLEXA.orange,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {t("autoparts.viewProduct", { defaultValue: "View Product" })}
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const wholesaleQuoteCard =
    msgTypeRaw === WHOLESALE_QUOTE_MESSAGE_TYPE || msgTypeRaw === "wholesale_quote"
      ? parseWholesaleQuoteCard(msg.content)
      : parseWholesaleQuoteCard(msg.content);
  if (wholesaleQuoteCard && (msgTypeRaw === WHOLESALE_QUOTE_MESSAGE_TYPE || wholesaleQuoteCard.kind === "wholesale_quote_card")) {
    const firstImg = wholesaleQuoteCard.items[0]?.imageUrl || msg.imageUrl || "";
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="wholesale-quote-card"
      >
        <div
          style={{
            width: "min(300px, 90%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            padding: 12,
          }}
        >
          <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.greenMid }}>
            Wholesale quotation
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 14, fontWeight: 800 }}>{wholesaleQuoteCard.publicRef}</p>
          {wholesaleQuoteCard.supplierName && (
            <p style={{ margin: "2px 0 0", fontSize: 12, color: c.listSub }}>{wholesaleQuoteCard.supplierName}</p>
          )}
          {firstImg ? (
            <img src={firstImg} alt="" style={{ marginTop: 8, width: "100%", height: 100, objectFit: "cover", borderRadius: 8 }} />
          ) : null}
          <ul style={{ margin: "8px 0 0", padding: 0, listStyle: "none" }}>
            {wholesaleQuoteCard.items.slice(0, 4).map((it, idx) => (
              <li key={`${it.title}-${idx}`} style={{ fontSize: 12, marginTop: 4, display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span>{it.quantity}× {it.title}</span>
                <span style={{ fontWeight: 700 }}>{formatMoney(it.lineSubtotal, wholesaleQuoteCard.currency)}</span>
              </li>
            ))}
          </ul>
          <div style={{ marginTop: 8, fontSize: 12, color: c.listSub }}>
            <div>Subtotal {formatMoney(wholesaleQuoteCard.subtotal, wholesaleQuoteCard.currency)}</div>
            {wholesaleQuoteCard.discountAmount > 0 && <div>Discount −{formatMoney(wholesaleQuoteCard.discountAmount, wholesaleQuoteCard.currency)}</div>}
            {wholesaleQuoteCard.shippingCost > 0 && <div>Shipping {formatMoney(wholesaleQuoteCard.shippingCost, wholesaleQuoteCard.currency)}</div>}
            {wholesaleQuoteCard.taxAmount > 0 && <div>Tax {formatMoney(wholesaleQuoteCard.taxAmount, wholesaleQuoteCard.currency)}</div>}
          </div>
          <p style={{ margin: "8px 0 0", fontSize: 16, fontWeight: 800, color: FLEXA.orange }}>
            Total {formatMoney(wholesaleQuoteCard.total, wholesaleQuoteCard.currency)}
          </p>
          {wholesaleQuoteCard.expiresAt && (
            <p style={{ margin: "4px 0 0", fontSize: 11, color: c.listSub }}>
              Expires {new Date(wholesaleQuoteCard.expiresAt).toLocaleString()}
            </p>
          )}
          <Link href={`/wholesale/quotes/${wholesaleQuoteCard.quotationId}`} style={{ textDecoration: "none" }}>
            <span
              style={{
                marginTop: 10,
                display: "inline-flex",
                alignItems: "center",
                minHeight: 36,
                padding: "0 12px",
                borderRadius: 999,
                border: `1.5px solid ${FLEXA.orange}`,
                color: FLEXA.orange,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Open quotation
            </span>
          </Link>
        </div>
      </div>
    );
  }

  const wholesalePaymentCard =
    msgTypeRaw === WHOLESALE_PAYMENT_MESSAGE_TYPE || msgTypeRaw === "wholesale_payment_request"
      ? parseWholesalePaymentCard(msg.content)
      : parseWholesalePaymentCard(msg.content);
  if (
    wholesalePaymentCard &&
    (msgTypeRaw === WHOLESALE_PAYMENT_MESSAGE_TYPE || wholesalePaymentCard.kind === "wholesale_payment_request_card")
  ) {
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="wholesale-payment-card"
      >
        <div
          style={{
            width: "min(300px, 90%)",
            borderRadius: 14,
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            padding: 12,
          }}
        >
          <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.greenMid }}>
            Payment request
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 14, fontWeight: 800 }}>{wholesalePaymentCard.publicRef}</p>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: c.listSub }}>
            Quote {wholesalePaymentCard.quotationRef}
            {wholesalePaymentCard.orderRef ? ` · Order ${wholesalePaymentCard.orderRef}` : ""}
          </p>
          <p style={{ margin: "10px 0 0", fontSize: 18, fontWeight: 800, color: FLEXA.orange }}>
            {formatMoney(wholesalePaymentCard.amount, wholesalePaymentCard.currency)}
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
            Status: {wholesalePaymentCard.status}
          </p>
          <Link href={`/wholesale/payments/${wholesalePaymentCard.paymentRequestId}`} style={{ textDecoration: "none" }}>
            <span
              style={{
                marginTop: 10,
                display: "inline-flex",
                alignItems: "center",
                minHeight: 36,
                padding: "0 12px",
                borderRadius: 999,
                background: FLEXA.orange,
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Pay Now
            </span>
          </Link>
        </div>
      </div>
    );
  }

  const wholesaleCard =
    msgTypeRaw === WHOLESALE_CARD_MESSAGE_TYPE || msgTypeRaw === "wholesale_card"
      ? parseWholesaleCard(msg.content)
      : parseWholesaleCard(
          msgTypeRaw === "text" && msg.content?.includes("[wholesale:")
            ? msg.content
            : null,
        );

  if (wholesaleCard) {
    const img = wholesaleCard.image || msg.imageUrl || msg.mediaUrl || "";
    const priceLabel =
      wholesaleCard.unitPrice > 0
        ? `${formatMoney(wholesaleCard.unitPrice, wholesaleCard.currency)} / ${wholesaleCard.wholesaleUnitType}`
        : null;
    return (
      <div
        className="msg-bubble-anim"
        style={{ display: "flex", justifyContent: isMe ? "flex-end" : "flex-start", padding: "4px 8px", width: "100%" }}
        data-testid="wholesale-product-card"
      >
        <div
          style={{
            width: "min(280px, 86%)",
            borderRadius: 14,
            overflow: "hidden",
            background: c.isDark ? "#1e293b" : "#fff",
            border: `1px solid ${c.isDark ? "#334155" : "#E2E8F0"}`,
            boxShadow: !c.isDark ? "0 4px 14px rgba(15,23,42,0.06)" : undefined,
          }}
        >
          <div style={{ height: 132, background: c.isDark ? "#0f172a" : "#F1F5F4" }}>
            {img ? (
              <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: c.listSub }}>
                <ShoppingBag style={{ width: 28, height: 28 }} />
              </div>
            )}
          </div>
          <div style={{ padding: "10px 12px 12px" }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: FLEXA.greenMid }}>
              {t("wholesale.cardEyebrow", { defaultValue: "Flexa Wholesale" })}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: c.isDark ? "#F8FAFC" : "#0F172A", lineHeight: 1.25 }}>
              {wholesaleCard.title}
            </p>
            {priceLabel && (
              <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800, color: FLEXA.orange }}>
                {priceLabel}
              </p>
            )}
            <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
              {t("wholesale.moqLabel", {
                qty: wholesaleCard.minOrderQty,
                unit: wholesaleCard.wholesaleUnitType,
                defaultValue: `MOQ ${wholesaleCard.minOrderQty} ${wholesaleCard.wholesaleUnitType}`,
              })}
              {wholesaleCard.qty
                ? ` · ${t("wholesale.quoteQtyLabel", {
                    qty: wholesaleCard.qty,
                    defaultValue: `quote qty ${wholesaleCard.qty}`,
                  })}`
                : ""}
            </p>
            {(wholesaleCard.supplierName || wholesaleCard.warehouseCity || wholesaleCard.warehouseCountry) && (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
                {[wholesaleCard.supplierName, wholesaleCard.warehouseCity, wholesaleCard.warehouseCountry]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {wholesaleCard.stockQuantity != null ? (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: c.listSub }}>
                {t("wholesale.stockLabel", {
                  qty: wholesaleCard.stockQuantity,
                  defaultValue: `Stock ${wholesaleCard.stockQuantity}`,
                })}
              </p>
            ) : null}
            <Link
              href={`/wholesale/products/${wholesaleCard.productId}`}
              style={{ textDecoration: "none" }}
            >
              <span
                style={{
                  marginTop: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  minHeight: 36,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: `1.5px solid ${FLEXA.orange}`,
                  color: FLEXA.orange,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {t("wholesale.viewProduct", { defaultValue: "View product" })}
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const mtype = (msg.messageType as MsgType) || (msg.imageUrl ? "image" : "text");
  const mediaUrl = msg.mediaUrl || msg.imageUrl || "";
  const isAudio = mtype === "audio" && !!mediaUrl;
  const hasMedia = (mtype === "image" || mtype === "video") && !!mediaUrl;
  const hasText = !!msg.content;

  // Compact radii: incoming = 12 12 12 4, outgoing = 12 12 4 12
  const TAIL = 4;
  const br = isMe
    ? `12px 12px ${isLastInGroup ? TAIL : 12}px 12px`
    : `12px 12px 12px ${isLastInGroup ? TAIL : 12}px`;
  const mediaBR = isMe
    ? `12px 12px ${hasText ? 0 : (isLastInGroup ? TAIL : 12)}px ${hasText ? 0 : 12}px`
    : `12px 12px ${hasText ? 0 : 12}px ${hasText ? 0 : (isLastInGroup ? TAIL : 12)}px`;

  const mediaOnly = hasMedia && !hasText;
  // Image/video-only: no orange/cream frame — media fills the bubble edge-to-edge.
  const bubbleBg = mediaOnly ? "transparent" : isMe ? c.bubbleOut : c.bubbleIn;
  const bubbleBorder = mediaOnly ? undefined : (c as any)[isMe ? "bubbleOutBorder" : "bubbleInBorder"];
  const textColor = isMe ? c.textOut : c.textIn;
  const timeColor = isMe ? c.timeOut : c.timeIn;
  const mediaW = "min(220px, 72vw)";
  const bubbleMaxW = isAudio ? "min(200px, 85%)" : mediaOnly ? mediaW : "79%";

  const pressStartRef = useRef<{ x: number; y: number } | null>(null);

  const startLongPress = (e: React.PointerEvent) => {
    pressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressRef.current = setTimeout(() => setShowMenu(true), 420);
  };
  const cancelLongPress = () => {
    pressStartRef.current = null;
    if (longPressRef.current) { clearTimeout(longPressRef.current); longPressRef.current = null; }
  };
  const onMoveCheck = (e: React.PointerEvent) => {
    if (!pressStartRef.current) return;
    const dx = e.clientX - pressStartRef.current.x;
    const dy = e.clientY - pressStartRef.current.y;
    // Any scroll-like movement (≥8 px) cancels the long-press so native scroll stays fluid
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) cancelLongPress();
  };

  const handleCopy = () => {
    if (msg.content) navigator.clipboard.writeText(msg.content).catch(() => {});
    setShowMenu(false);
  };
  const handleDelete = () => {
    setShowMenu(false);
    if (window.confirm(t("messages.confirmDelete"))) {
      onDeleteMsg?.(msg.id);
    }
  };

  // Read / delivered / played — only after server confirmation (positive id).
  const StatusIcon = isMe ? (
    isAudio && msg.isListened
      ? <span title={t("messages.voicePlayed")} aria-label={t("messages.voicePlayed")} style={{ fontSize: 10, fontWeight: 800, color: c.seenColor }}>♪</span>
      : msg.isRead
        ? <CheckCheck style={{ width: 13, height: 13, color: c.seenColor }} aria-label={t("messages.voiceDelivered")} />
        : <Check style={{ width: 13, height: 13, color: timeColor }} aria-label={t("messages.voiceSent")} />
  ) : null;

  return (
    <div
      className="msg-bubble-anim chat-msg-bubble"
      style={{ display: "flex", alignItems: "flex-end", gap: 4, width: "100%", overflow: "hidden", position: "relative" }}
    >
      {isMe && <div style={{ flex: 1 }} />}

      <div
        className="chat-msg-bubble"
        style={{
          position: "relative",
          display: "flex", flexDirection: "column",
          maxWidth: bubbleMaxW, minWidth: 0,
          width: isAudio ? bubbleMaxW : undefined,
          borderRadius: br,
          background: bubbleBg,
          border: bubbleBorder ? `1px solid ${bubbleBorder}` : undefined,
          boxShadow: mediaOnly || c.isDark ? undefined : "0 3px 10px rgba(34,55,41,0.055)",
          overflow: isAudio || mediaOnly ? "hidden" : "visible",
          padding: mediaOnly ? 0 : undefined,
          // Allow native vertical scroll even while long-press timer is running
          touchAction: "pan-y",
          WebkitUserSelect: "none",
          userSelect: "none",
          WebkitTouchCallout: "none",
        } as React.CSSProperties}
        onPointerDown={startLongPress}
        onPointerMove={onMoveCheck}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onContextMenu={e => { e.preventDefault(); setShowMenu(true); }}
        onSelectCapture={e => { e.preventDefault(); }}
      >
        {/* Sender profile name — never internal IDs like ADM-0001 */}
        {!isMe && (
          <div style={{ padding: "5px 8px 0", display: "flex", alignItems: "center", gap: 4 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                lineHeight: 1.2,
                color: c.isDark ? "#4ADE80" : "#15803D",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: "100%",
              }}
              data-testid="message-sender-name"
            >
              {publicDisplayName(msg.senderName, t("common.user", { defaultValue: "User" }))}
            </span>
          </div>
        )}

        {/* Image */}
        {mtype === "image" && mediaUrl && (
          <button
            type="button"
            onClick={() => onMediaTap(mediaUrl, "image")}
            data-testid="chat-image-message"
            style={{
              display: "block", padding: 0, margin: 0, border: "none", cursor: "pointer",
              background: "transparent", width: mediaW, borderRadius: mediaOnly ? br : mediaBR,
              overflow: "hidden", flexShrink: 0, lineHeight: 0,
            } as React.CSSProperties}
          >
            <img
              src={mediaUrl} alt="foto" loading="lazy"
              style={{ display: "block", width: "100%", height: "auto", maxHeight: 260, objectFit: "cover", verticalAlign: "top" }}
            />
          </button>
        )}

        {/* Video */}
        {mtype === "video" && mediaUrl && (
          <button
            type="button" onClick={() => onMediaTap(mediaUrl, "video")}
            style={{
              display: "block", padding: 0, border: "none", cursor: "pointer",
              background: "#000", width: mediaW, borderRadius: 12,
              overflow: "hidden", position: "relative", flexShrink: 0,
              aspectRatio: "16/9",
            } as React.CSSProperties}
          >
            <video
              src={mediaUrl} preload="metadata" playsInline muted
              style={{ display: "block", width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }}
            />
            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.35)" }}>
              <div style={{ width: 40, height: 40, borderRadius: "50%", background: "rgba(255,255,255,0.92)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Play style={{ width: 16, height: 16, color: "#111827", marginLeft: 2 }} />
              </div>
            </div>
          </button>
        )}

        {/* Audio */}
        {mtype === "audio" && mediaUrl && (
          <AudioBubble
            src={mediaUrl} isMe={isMe} theme={c}
            timestamp={formatChatTime(msg.createdAt, i18n.language)}
            statusIcon={StatusIcon}
            isListened={msg.isListened}
            onListened={() => onAudioListened?.(msg.id)}
          />
        )}

        {/* Text */}
        {mtype === "text" && hasText && (
          <div style={{ padding: "5px 6px 5px 8px" }}>
            <div style={{
              fontSize: 13, lineHeight: 1.35, fontWeight: 400,
              wordBreak: "break-word", whiteSpace: "pre-wrap",
              color: textColor,
            }}>
              {(() => {
                const raw = translation && !showOriginal ? translation.translatedText : msg.content;
                const cta = raw.match(/\[([^\]]+)\]\((\/support\/\d+)\)/);
                if (!cta) return raw;
                const without = raw.replace(cta[0], "").trimEnd();
                return (
                  <>
                    {without}
                    <div style={{ marginTop: 10 }}>
                      <a
                        href={cta[2]}
                        style={{
                          display: "inline-block",
                          padding: "8px 14px",
                          borderRadius: 10,
                          background: isMe ? "rgba(255,255,255,0.18)" : "hsl(152,65%,18%)",
                          color: "#fff",
                          fontWeight: 700,
                          fontSize: 12,
                          textDecoration: "none",
                          letterSpacing: "0.02em",
                        }}
                        data-testid="message-system-support-cta"
                      >
                        {cta[1]}
                      </a>
                    </div>
                  </>
                );
              })()}
              {isMe && (
                <span style={{ float: "right", display: "inline-flex", alignItems: "center", gap: 2, marginLeft: 8, marginTop: 4, transform: "translateY(2px)" }}>
                   <span style={{ fontSize: 9.5, color: timeColor, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                     {formatChatTime(msg.createdAt, i18n.language)}
                   </span>
                   {StatusIcon}
                </span>
              )}
            </div>

            {/* Translation controls — only for received text messages */}
            {!isMe && (
              <div style={{ marginTop: 3, display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {translation ? (
                    <>
                      {/* "Translated from X" badge */}
                      <div style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 9.5, color: textColor, opacity: 0.5 }}>
                        <Globe size={9} />
                        <span>{t("messages.translatedFrom", { lang: translation.detectedLanguage })}</span>
                      </div>
                      {/* Toggle original / translation */}
                      <button
                        type="button"
                        onClick={() => setShowOriginal(s => !s)}
                        style={{
                          background: "none", border: "none", cursor: "pointer",
                          color: textColor, opacity: 0.65, fontSize: 9.5,
                          padding: 0, textAlign: "left",
                          display: "inline-flex", alignItems: "center", gap: 3, width: "fit-content",
                        }}
                      >
                        {showOriginal ? t("messages.showTranslation") : t("messages.showOriginal")}
                      </button>
                    </>
                  ) : (
                    /* Translate button */
                    <button
                      type="button"
                      onClick={onTranslate}
                      disabled={isTranslating}
                      style={{
                        background: "none", border: "none",
                        cursor: isTranslating ? "default" : "pointer",
                        color: textColor, opacity: isTranslating ? 0.4 : 0.6, fontSize: 9.5,
                        padding: 0, textAlign: "left",
                        display: "inline-flex", alignItems: "center", gap: 3, width: "fit-content",
                      }}
                    >
                      {isTranslating ? (
                        <>
                          <Loader2 size={9} style={{ animation: "spin 1s linear infinite" }} />
                          <span>{t("messages.translating")}</span>
                        </>
                      ) : (
                        <>
                          <Globe size={9} />
                          <span>{t("messages.translate")}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                   <span style={{ fontSize: 9.5, color: timeColor, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                     {formatChatTime(msg.createdAt, i18n.language)}
                   </span>
                   {StatusIcon}
                </div>
              </div>
            )}
            {isMe && <div style={{ clear: "both" }} />}
          </div>
        )}
        {mtype !== "text" && hasText && (
          <div style={{ padding: "4px 8px 5px" }}>
            <p style={{
              margin: 0, fontSize: 13, lineHeight: 1.35,
              wordBreak: "break-word", color: textColor, opacity: 0.9,
            }}>
              {msg.content}
              {isMe && (
                <span style={{ float: "right", display: "inline-flex", alignItems: "center", gap: 2, marginLeft: 8, marginTop: 4, transform: "translateY(2px)" }}>
                   <span style={{ fontSize: 9.5, color: timeColor, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                     {formatChatTime(msg.createdAt, i18n.language)}
                   </span>
                   {StatusIcon}
                </span>
              )}
            </p>
            {isMe && <div style={{ clear: "both" }} />}
            {!isMe && (
               <div style={{ marginTop: 2, display: "flex", justifyContent: "flex-end" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                     <span style={{ fontSize: 9.5, color: timeColor, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                       {formatChatTime(msg.createdAt, i18n.language)}
                     </span>
                     {StatusIcon}
                  </div>
               </div>
            )}
          </div>
        )}

        {/* Timestamp + status (hidden for audio and text — they render their own) */}
        {!isAudio && !hasText && (
          <div style={{
            position: "absolute", bottom: 4, right: 6,
            display: "flex", alignItems: "center", gap: 3,
            background: "rgba(0,0,0,0.4)", borderRadius: 10, padding: "2px 6px"
          }}>
            <span style={{ fontSize: 9.5, color: "#fff", letterSpacing: 0.1, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
              {formatChatTime(msg.createdAt, i18n.language)}
            </span>
            {StatusIcon}
          </div>
        )}

        {/* Long-press context menu */}
        {showMenu && (
          <BubbleContextMenu
            isMe={isMe}
            hasText={hasText}
            text={msg.content}
            theme={theme}
            onCopy={handleCopy}
            onDelete={handleDelete}
            onClose={() => setShowMenu(false)}
          />
        )}
      </div>

      {!isMe && <div style={{ flex: 1 }} />}
    </div>
  );
}

// ─── Message Thread ───────────────────────────────────────────────────────────

export function MessageThread({ convId, theme, onToggleTheme, onBack }: {
  convId: number;
  theme: (typeof T)[ChatTheme];
  onToggleTheme: () => void;
  onBack?: () => void;
}) {
  const { user, token, isLoading: authLoading, refreshUser } = useAuth();
  const refreshRestrictionRef = useRef(refreshUser);
  refreshRestrictionRef.current = refreshUser;
  const { isRestricted } = useRestriction();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  // ── Hardware / WebView / browser back ──────────────────────────────────────
  // Push a sentinel so dirty WebView history does not trap the user.
  // When chat was opened from Flexa Wholesale, return to that wholesale page
  // (product + filters) instead of the generic inbox.
  useEffect(() => {
    if (onBack) return;
    const sentinel = { _flexaConvBack: convId };
    window.history.pushState(sentinel, "");

    let handled = false;
    const onPop = () => {
      if (handled) return;
      handled = true;
      const beautyReturn = consumeBeautyChatReturn();
      if (beautyReturn) {
        setLocation(beautyReturn);
        return;
      }
      const autopartsReturn = consumeAutopartsChatReturn();
      if (autopartsReturn) {
        setLocation(autopartsReturn);
        return;
      }
      const wholesaleReturn = consumeWholesaleChatReturn();
      if (wholesaleReturn) {
        setLocation(wholesaleReturn);
        return;
      }
      const servicesReturn = consumeServicesChatReturn();
      if (servicesReturn?.href) {
        setLocation(servicesReturn.href);
        return;
      }
      setLocation("/messages");
    };

    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (window.history.state?._flexaConvBack === convId) {
        handled = true;
        window.history.back();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convId, onBack]);

  const [text, setText] = useState("");
  const [promoDraft, setPromoDraft] = useState<PromoChatDraftPayload | null>(null);
  const [showEmojiPanel, setShowEmojiPanel] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [attachMenuPos, setAttachMenuPos] = useState<{ left: number; bottom: number } | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);

  // Prefill composer from promotional-video contact (user reviews before send).
  useEffect(() => {
    const draft = readPromoChatDraft(convId);
    if (!draft) return;
    setPromoDraft(draft);
    setText((prev) => (prev.trim() ? prev : draft.text));
  }, [convId]);

  // Older voice-upload code set the shared `uploading` flag and could leave the
  // composer stuck on "Uploading..." with + disabled. Reset on thread open.
  useEffect(() => {
    setUploading(false);
  }, [convId]);
  const [blockingUser, setBlockingUser] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [typingOther, setTypingOther] = useState(false);
  const [otherOnline, setOtherOnline] = useState<boolean | null>(null);
  const [otherLastSeen, setOtherLastSeen] = useState<string | null>(null);
  const [mediaModal, setMediaModal] = useState<{ url: string; type: "image" | "video" } | null>(null);
  const [isNight, setIsNight] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingPaused, setRecordingPaused] = useState(false);
  const [recordingSecs, setRecordingSecs] = useState(0);
  const [voiceFinalizing, setVoiceFinalizing] = useState(false);
  const [sendingVoiceId, setSendingVoiceId] = useState<string | null>(null);
  const [pendingVoices, setPendingVoices] = useState<PendingVoiceMessage[]>([]);
  const [pendingTexts, setPendingTexts] = useState<PendingChatMessage[]>([]);
  const [translations, setTranslations] = useState<Map<number, { translatedText: string; detectedLanguage: string }>>(new Map());
  const [translatingIds, setTranslatingIds] = useState<Set<number>>(new Set());
  const autoTranslatedRef = useRef<Set<number>>(new Set());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceSessionRef = useRef<{
    recorder: MediaRecorder;
    stream: MediaStream;
    chunks: Blob[];
    recordedMime: string;
    recordedSecs: number;
    cancelled: boolean;
    failed: boolean;
    finalized: boolean;
    finalize: () => Promise<void>;
  } | null>(null);
  const voiceBusyRef = useRef(false);
  const cancelledVoiceIdsRef = useRef<Set<string>>(new Set());
  const voiceFlushGenRef = useRef(0);

  useEffect(() => {
    if (!showEmojiPanel) return;
    const closeWhenTappingOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-emoji-panel], [data-emoji-trigger]")) return;
      setShowEmojiPanel(false);
    };
    document.addEventListener("pointerdown", closeWhenTappingOutside);
    return () => document.removeEventListener("pointerdown", closeWhenTappingOutside);
  }, [showEmojiPanel]);

  useEffect(() => {
    if (!showAttachMenu) return;
    const closeWhenTappingOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-attach-menu], [data-attach-trigger]")) return;
      setShowAttachMenu(false);
      setAttachMenuPos(null);
    };
    document.addEventListener("pointerdown", closeWhenTappingOutside);
    return () => document.removeEventListener("pointerdown", closeWhenTappingOutside);
  }, [showAttachMenu]);

  useEffect(() => {
    if (!showHeaderMenu) return;
    const closeWhenTappingOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-chat-header-menu]")) return;
      setShowHeaderMenu(false);
    };
    document.addEventListener("pointerdown", closeWhenTappingOutside);
    return () => document.removeEventListener("pointerdown", closeWhenTappingOutside);
  }, [showHeaderMenu]);
  const voiceQueueBusyRef = useRef(false);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingBarRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const recordingMeterRafRef = useRef<number | null>(null);
  const recordingAudioContextRef = useRef<AudioContext | null>(null);
  const recordingAnalyserRef = useRef<AnalyserNode | null>(null);
  const recordingSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const msgContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const audioCaptureInputRef = useRef<HTMLInputElement>(null);
  const attachTriggerRef = useRef<HTMLButtonElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const socket = useSocket();
  const c = theme;
  const isAndroidMobile = typeof navigator !== "undefined" && (
    /Android/i.test(navigator.userAgent) ||
    (/FlexaMarket/i.test(navigator.userAgent) && typeof window !== "undefined" && window.innerWidth <= 374)
  );
  // Flexa orange accents for composer actions
  const composerActionColor = c.isDark ? "#FB923C" : FLEXA.orange;

  useEffect(() => {
    const input = chatInputRef.current;
    if (!input) return;
    input.style.height = "0px";
    input.style.height = `${Math.min(Math.max(input.scrollHeight, 24), 120)}px`;
  }, [text]);

  // Detect if night is active by checking pageBg
  const isDarkMode = c.isDark;

  const {
    data: messages,
    isLoading,
    isFetching: messagesFetching,
    isError: messagesError,
    refetch: refetchMessages,
  } = useGetMessages(convId, {
    query: {
      enabled: !!user && !authLoading && Number.isInteger(convId),
      queryKey: getGetMessagesQueryKey(convId),
      staleTime: 15_000,
      // Socket onNewMessage is primary; keep a light safety-net poll.
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      refetchOnMount: true,
      // Retry the first request quietly so the conversation can open without
      // exposing a transient error state to the user.
      retry: 2,
      retryDelay: (attemptIndex: number) => Math.min(400 * 2 ** attemptIndex, 1_500),
    },
    request: { timeoutMs: 6_000 },
  });
  const { data: convs } = useGetConversations({
    query: {
      enabled: !!user && !authLoading,
      queryKey: getGetConversationsQueryKey(),
      // Parent Messages list already polls; avoid a duplicate 5s storm here.
      refetchInterval: false,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: false,
      refetchOnMount: true,
      retry: 0,
    },
    request: { timeoutMs: 6_000 },
  });
  const conv = convs?.find((cv: any) => cv.id === convId) as Conversation | undefined;
  const isSystemNotifications = conv?.conversationType === "system_notifications";
  // Abort hung POSTs so outbox rows can flip to "failed" instead of eternal Sending…
  const { mutate: sendChatMutation } = useSendMessage({ request: { timeoutMs: 20_000 } });
  const { mutateAsync: sendVoiceMutation } = useSendMessage({ request: { timeoutMs: 20_000 } });
  const flushLockRef = useRef(false);
  const inFlightSendIdsRef = useRef(new Set<string>());
  const textEnqueueLockRef = useRef(false);

  const clearPendingByClientId = useCallback((clientMessageId: string | null | undefined) => {
    if (!clientMessageId) return;
    void removePendingMessage(clientMessageId);
    setPendingTexts(cur => {
      if (!cur.some(p => p.id === clientMessageId)) return cur;
      return cur.filter(p => p.id !== clientMessageId);
    });
    inFlightSendIdsRef.current.delete(clientMessageId);
  }, []);

  useEffect(() => {
    socket.joinConv(convId);
    const unsub = socket.onNewMessage((msg: any) => {
      if (msg.conversationId !== convId) return;
      queryClient.setQueryData(getGetMessagesQueryKey(convId), (old: any) => {
        const list: any[] = Array.isArray(old) ? old : [];
        if (list.find((m: any) => m.id === msg.id)) return list;
        return [...list, msg];
      });
      // Socket proof of delivery — clear outbox even if HTTP onSuccess never fired.
      clearPendingByClientId(msg.clientMessageId);
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
      setTimeout(() => scrollToBottom(true), 60);
    });
    const unsubListened = socket.onAudioListened(({ convId: cid, msgId }) => {
      if (cid !== convId) return;
      queryClient.setQueryData(getGetMessagesQueryKey(convId), (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((m: any) => m.id === msgId ? { ...m, isListened: true } : m);
      });
    });
    const unsubDeleted = socket.onMsgDeleted(({ convId: cid, msgId }) => {
      if (cid !== convId) return;
      queryClient.setQueryData(getGetMessagesQueryKey(convId), (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((m: any) => m.id === msgId ? { ...m, isDeleted: true, content: "" } : m);
      });
    });
    const unsubTyping = socket.onTyping(({ convId: cid }) => { if (cid === convId) setTypingOther(true); });
    const unsubStop = socket.onStopTyping(({ convId: cid }) => { if (cid === convId) setTypingOther(false); });
    return () => { socket.leaveConv(convId); unsub(); unsubListened(); unsubDeleted(); unsubTyping(); unsubStop(); };
  }, [clearPendingByClientId, convId, queryClient, socket]);

  useEffect(() => {
    const refreshWhenAvailable = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      queryClient.invalidateQueries({ queryKey: getGetMessagesQueryKey(convId) });
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
    };
    document.addEventListener("visibilitychange", refreshWhenAvailable);
    window.addEventListener("online", refreshWhenAvailable);
    return () => {
      document.removeEventListener("visibilitychange", refreshWhenAvailable);
      window.removeEventListener("online", refreshWhenAvailable);
    };
  }, [queryClient, convId]);

  // ── Presence ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!conv?.otherUserId) return;
    if (user?.id) socket.emitPresenceJoin(user.id);
    const fetchPresence = () => {
      fetch(`/api/users/${conv.otherUserId}/presence`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
        .then(r => r.json())
        .then(d => {
          if (typeof d.isOnline === "boolean") setOtherOnline(d.isOnline);
          if (d.lastSeenAt) setOtherLastSeen(d.lastSeenAt);
        })
        .catch(() => {});
    };
    fetchPresence();
    const unsubPresence = socket.onPresenceStatus(({ userId, isOnline, lastSeenAt }) => {
      if (userId === conv.otherUserId) {
        setOtherOnline(isOnline);
        if (lastSeenAt) setOtherLastSeen(lastSeenAt);
      }
    });
    socket.queryPresence(conv.otherUserId);
    const interval = setInterval(fetchPresence, 30_000);
    return () => { clearInterval(interval); unsubPresence(); };
  }, [conv?.otherUserId, user?.id, token, socket]);

  const isFirstLoadRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  useEffect(() => {
    isFirstLoadRef.current = true;
    prevMsgCountRef.current = 0;
  }, [convId]);

  const scrollToBottom = (smooth = false) => {
    const el = msgContainerRef.current;
    if (!el) { bottomRef.current?.scrollIntoView({ behavior: "auto" }); return; }
    if (smooth && el.scrollHeight - el.scrollTop - el.clientHeight < 400) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    if (!messages) return;
    const count = (messages as any[]).length;
    const isFirst = isFirstLoadRef.current;
    isFirstLoadRef.current = false;
    // Only scroll to bottom on first load or when NEW messages arrive — never on periodic refetches
    if (isFirst || count > prevMsgCountRef.current) {
      scrollToBottom(!isFirst);
    }
    prevMsgCountRef.current = count;
  }, [messages]);

  // ── Translation helpers ────────────────────────────────────────────────────
  const translateMessage = useCallback(async (msgId: number, cachedOnly = false) => {
    if (translatingIds.has(msgId) || translations.has(msgId)) return;
    if (!cachedOnly && !confirmAiSharing(user?.preferredLanguage || document.documentElement.lang || "en", "translation")) return;
    setTranslatingIds(prev => { const n = new Set(prev); n.add(msgId); return n; });
    try {
      const tk = localStorage.getItem("flexamarket_token") ?? "";
      const res = await fetch(`/api/messages/${msgId}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk}` },
        body: JSON.stringify({ targetLanguage: user?.preferredLanguage || "en", aiConsent: cachedOnly ? undefined : "translation-v1" }),
      });
      if (res.ok) {
        const data = await res.json();
        setTranslations(prev => new Map(prev).set(msgId, { translatedText: data.translatedText, detectedLanguage: data.detectedLanguage }));
      }
    } catch { /* silent — user can retry manually */ }
    setTranslatingIds(prev => { const n = new Set(prev); n.delete(msgId); return n; });
  }, [translatingIds, translations, user?.preferredLanguage]);

  const handleTyping = () => {
    if (user) socket.emitTyping(convId, user.id);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (user) socket.emitStopTyping(convId, user.id);
    }, 2000);
  };

  const doSend = useCallback((body: {
    content?: string; messageType?: MsgType; mediaUrl?: string; imageUrl?: string;
    clientMessageId?: string; replyToMessageId?: number;
  }, opts?: { onFail?: (err: string) => void; onSuccess?: () => void }) => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (user) socket.emitStopTyping(convId, user.id);
    sendChatMutation({ id: convId, data: body as any }, {
      onSuccess: () => {
        opts?.onSuccess?.();
        queryClient.invalidateQueries({ queryKey: getGetMessagesQueryKey(convId) });
        queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
        setTimeout(() => scrollToBottom(true), 100);
      },
      onError: (err: any) => {
        if (isRestrictionError(err)) refreshRestrictionRef.current();
        opts?.onFail?.(err?.message ?? "Send failed");
      },
    });
  }, [convId, queryClient, sendChatMutation, socket, user]);

  const flushPendingTexts = useCallback(async () => {
    if (!navigator.onLine || isRestricted) return;
    if (flushLockRef.current) return;
    flushLockRef.current = true;
    try {
      const items = await listPendingMessages(convId).catch(() => [] as PendingChatMessage[]);
      setPendingTexts(items);
      for (const item of items) {
        if (item.messageType !== "text") continue;
        if (inFlightSendIdsRef.current.has(item.id)) continue;
        inFlightSendIdsRef.current.add(item.id);
        try {
          await updatePendingMessage(item.id, { status: "sending", attempts: item.attempts + 1 });
          setPendingTexts((cur) =>
            cur.map((p) => (p.id === item.id ? { ...p, status: "sending", attempts: item.attempts + 1 } : p)),
          );
          await new Promise<void>((resolve, reject) => {
            let settled = false;
            const timer = window.setTimeout(() => {
              if (settled) return;
              settled = true;
              reject(new Error("Send timed out"));
            }, 20_000);
            sendChatMutation(
              {
                id: convId,
                data: {
                  content: item.content,
                  messageType: "text",
                  clientMessageId: item.id,
                } as any,
              },
              {
                onSuccess: () => {
                  if (settled) return;
                  settled = true;
                  window.clearTimeout(timer);
                  resolve();
                },
                onError: (e: any) => {
                  if (settled) return;
                  settled = true;
                  window.clearTimeout(timer);
                  reject(e);
                },
              },
            );
          });
          await removePendingMessage(item.id);
          setPendingTexts((cur) => cur.filter((p) => p.id !== item.id));
          queryClient.invalidateQueries({ queryKey: getGetMessagesQueryKey(convId) });
        } catch (e: any) {
          const restrictionDenied = isRestrictionError(e);
          if (restrictionDenied) refreshRestrictionRef.current();
          const errMsg = restrictionDenied ? "USER_RESTRICTED" : e?.message ?? "Waiting for connection";
          await updatePendingMessage(item.id, {
            status: "failed",
            lastError: errMsg,
          });
          setPendingTexts((cur) =>
            cur.map((p) =>
              p.id === item.id
                ? { ...p, status: "failed", lastError: errMsg }
                : p,
            ),
          );
          if (restrictionDenied) break;
        } finally {
          inFlightSendIdsRef.current.delete(item.id);
        }
      }
    } finally {
      flushLockRef.current = false;
    }
  }, [convId, queryClient, sendChatMutation, isRestricted]);

  useEffect(() => {
    listPendingMessages(convId)
      .then(setPendingTexts)
      .catch(() => {});
    void flushPendingTexts();
    const onOnline = () => void flushPendingTexts();
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onOnline);
    };
  }, [convId, flushPendingTexts]);

  const sendText = async () => {
    if (!text.trim() || isRestricted || textEnqueueLockRef.current) return;
    // Prevent an Enter + click (or rapid taps) from queuing the same draft twice.
    textEnqueueLockRef.current = true;
    const content = text.trim();
    const clientMessageId = newClientMessageId();
    // Reserve the ID before persisting; reconnect/focus flush must not race live send.
    inFlightSendIdsRef.current.add(clientMessageId);
    let handedOff = false;
    try {
      setText("");
      setShowEmojiPanel(false);
      if (promoDraft) {
        clearPromoChatDraft(convId);
        setPromoDraft(null);
      }

      let persisted = false;
      // Persist first so refresh / offline never loses the draft send.
      try {
        const queued = await savePendingMessage({
          id: clientMessageId,
          conversationId: convId,
          messageType: "text",
          content,
        });
        persisted = true;
        setPendingTexts((cur) => [...cur.filter((p) => p.id !== queued.id), queued]);
        setTimeout(() => scrollToBottom(true), 40);
      } catch {
        // IndexedDB unavailable — still attempt live send when online.
      }

      if (!navigator.onLine) {
        // If storage failed while offline, keep the message in the composer.
        if (!persisted) setText((current) => current ? `${content}\n${current}` : content);
        return;
      }

      void updatePendingMessage(clientMessageId, { status: "sending" }).catch(() => {});
      setPendingTexts((cur) =>
        cur.map((p) => (p.id === clientMessageId ? { ...p, status: "sending" } : p)),
      );

      doSend(
        { content, messageType: "text", clientMessageId },
        {
          onSuccess: () => {
            clearPendingByClientId(clientMessageId);
          },
          onFail: (err) => {
            inFlightSendIdsRef.current.delete(clientMessageId);
            void updatePendingMessage(clientMessageId, { status: "failed", lastError: err }).catch(() => {});
            setPendingTexts((cur) =>
              cur.map((p) => (p.id === clientMessageId ? { ...p, status: "failed", lastError: err } : p)),
            );
            if (!persisted) setText((current) => current ? `${content}\n${current}` : content);
          },
        },
      );
      handedOff = true;
    } finally {
      if (!handedOff) inFlightSendIdsRef.current.delete(clientMessageId);
      textEnqueueLockRef.current = false;
    }
  };

  const stopRecordingTimer = () => {
    if (recordingTimerRef.current) { clearInterval(recordingTimerRef.current); recordingTimerRef.current = null; }
  };

  const stopRecordingMeter = useCallback(() => {
    if (recordingMeterRafRef.current !== null) {
      cancelAnimationFrame(recordingMeterRafRef.current);
      recordingMeterRafRef.current = null;
    }
    recordingSourceRef.current?.disconnect();
    recordingSourceRef.current = null;
    recordingAnalyserRef.current = null;
    const ctx = recordingAudioContextRef.current;
    recordingAudioContextRef.current = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    recordingBarRefs.current.forEach(bar => {
      if (bar) bar.style.height = "4px";
    });
  }, []);

  const startRecordingMeter = useCallback((stream: MediaStream) => {
    stopRecordingMeter();
    const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextCtor) return;
    try {
      const ctx: AudioContext = new AudioContextCtor();
      const analyser = ctx.createAnalyser();
      const source = ctx.createMediaStreamSource(stream);
      analyser.fftSize = 256;
      analyser.minDecibels = -75;
      analyser.maxDecibels = -20;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      recordingAudioContextRef.current = ctx;
      recordingAnalyserRef.current = analyser;
      recordingSourceRef.current = source;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});

      const samples = new Uint8Array(analyser.frequencyBinCount);
      const draw = () => {
        const recorderState = mediaRecorderRef.current?.state;
        if (recorderState === "recording") {
          analyser.getByteFrequencyData(samples);
          const usableBins = Math.min(64, samples.length);
          recordingBarRefs.current.forEach((bar, i) => {
            if (!bar) return;
            const bin = Math.min(usableBins - 1, 2 + Math.floor((i / WAVE_BARS.length) * (usableBins - 2)));
            const nearby = (samples[bin] + samples[Math.min(bin + 1, usableBins - 1)]) / 2;
            const height = Math.max(4, Math.min(42, 4 + (nearby / 255) * 42));
            bar.style.height = `${Math.round(height)}px`;
          });
        } else {
          recordingBarRefs.current.forEach(bar => {
            if (bar) bar.style.height = "4px";
          });
        }
        recordingMeterRafRef.current = requestAnimationFrame(draw);
      };
      recordingMeterRafRef.current = requestAnimationFrame(draw);
    } catch {
      stopRecordingMeter();
    }
  }, [stopRecordingMeter]);

  const startVoiceRecording = async () => {
    if (isRestricted || voiceBusyRef.current || uploading) return;
    voiceBusyRef.current = true;
    setShowEmojiPanel(false);
    chatInputRef.current?.blur();
    let stream: MediaStream | null = null;
    try {
      // Android WebView behaves more reliably when Gboard has fully dismissed
      // before it opens the native microphone permission / capture session.
      if (isAndroidMobile) {
        await new Promise(resolve => window.setTimeout(resolve, 120));
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      // Soft-hold Flexa Music while the mic owns audio focus.
      musicPauseForInterruption("chat-voice-recording");
      const isAppleMobile =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const candidates = isAppleMobile
        ? ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"]
        : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"];
      const requestedMime = candidates.find(type => MediaRecorder.isTypeSupported(type)) ?? "";
      const mr = requestedMime
        ? new MediaRecorder(stream, { mimeType: requestedMime })
        : new MediaRecorder(stream);
      const recordedMime = mr.mimeType || requestedMime || (isAppleMobile ? "audio/mp4" : "audio/webm");
      const activeStream = stream;
      const session = {
        recorder: mr,
        stream: activeStream,
        chunks: [] as Blob[],
        recordedMime,
        recordedSecs: 0,
        cancelled: false,
        failed: false,
        finalized: false,
        finalize: async () => {},
      };
      const finalizeSession = async () => {
        if (session.finalized) return;
        session.finalized = true;
        stopRecordingMeter();
        session.stream.getTracks().forEach(t => t.stop());
        if (voiceSessionRef.current === session) voiceSessionRef.current = null;
        if (mediaRecorderRef.current === session.recorder) mediaRecorderRef.current = null;
        musicResumeAfterInterruption(
          session.cancelled ? "chat-voice-recording-cancel" : "chat-voice-recording-end",
        );
        try {
          if (session.cancelled || session.failed) return;
          // iOS often emits the last chunk a tick after `stop` — wait briefly.
          await new Promise((r) => window.setTimeout(r, 80));
          const blob = new Blob(session.chunks, { type: session.recordedMime || "audio/mp4" });
          // Reject near-empty captures (header-only) that show 0:00 and never send.
          if (blob.size < 800 || session.recordedSecs < 1) {
            toast({ title: t("messages.voiceTooShort", { defaultValue: "Hold a bit longer to record" }), variant: "destructive" });
            return;
          }
          try {
            // Persist before uploading so a weak connection cannot destroy the recording.
            const uploadMime = normalizeUploadMime(
              session.recordedMime,
              /iPad|iPhone|iPod/.test(navigator.userAgent) ? "audio/mp4" : "audio/webm",
            );
            const queuedVoice = await savePendingVoice({
              conversationId: convId,
              blob,
              mimeType: uploadMime,
              durationSec: Math.max(1, session.recordedSecs),
            });
            setPendingVoices(current => [...current.filter(item => item.id !== queuedVoice.id), queuedVoice]);
            setTimeout(() => scrollToBottom(true), 50);
            void flushPendingVoices();
          } catch {
            toast({ title: t("messages.voiceUploadFailed"), variant: "destructive" });
          }
        } finally {
          session.chunks = [];
          voiceBusyRef.current = false;
          setVoiceFinalizing(false);
        }
      };
      session.finalize = finalizeSession;
      voiceSessionRef.current = session;
      mr.ondataavailable = e => { if (e.data && e.data.size > 0) session.chunks.push(e.data); };
      mr.onstop = () => { void session.finalize(); };
      mr.onerror = () => {
        session.failed = true;
        setVoiceFinalizing(true);
        stopRecordingMeter();
        session.stream.getTracks().forEach(t => t.stop());
        setIsRecording(false);
        stopRecordingTimer();
        toast({ title: t("messages.voiceUploadFailed"), variant: "destructive" });
        // Browsers normally dispatch stop after error; cover implementations
        // that transition directly to inactive without a stop callback.
        if (session.recorder.state === "inactive") {
          queueMicrotask(() => { void session.finalize(); });
        }
      };
      // Prefer timeslice chunks; iOS may ignore — onstop still fires with full blob.
      try {
        mr.start(250);
      } catch {
        mr.start();
      }
      mediaRecorderRef.current = mr;
      setIsRecording(true);
      setRecordingPaused(false);
      setRecordingSecs(0);
      session.recordedSecs = 0;
      startRecordingMeter(stream);
      recordingTimerRef.current = setInterval(() => {
        session.recordedSecs += 1;
        setRecordingSecs(session.recordedSecs);
      }, 1000);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      voiceBusyRef.current = false;
      setVoiceFinalizing(false);
      stopRecordingMeter();
      musicResumeAfterInterruption("chat-voice-recording-error");
      toast({ title: t("messages.micDenied"), variant: "destructive" });
    }
  };

  const sendQueuedVoice = useCallback(async (body: {
    messageType: "audio";
    mediaUrl: string;
    content: string;
    clientMessageId: string;
  }) => {
    let timer: number | undefined;
    try {
      // Use the stable promise-returning mutation. Its result belongs to this
      // request even if a text message is sent concurrently.
      const createdMessage = await Promise.race([
        sendVoiceMutation({ id: convId, data: body as any }),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(new Error("Voice send timed out")), 30_000);
        }),
      ]);
      // Populate the cache before removing the outbox bubble.
      if (createdMessage?.id) {
        queryClient.setQueryData(getGetMessagesQueryKey(convId), (old: any) => {
          const list: any[] = Array.isArray(old) ? old : [];
          return list.some(message => message.id === createdMessage.id)
            ? list
            : [...list, createdMessage];
        });
      }
      queryClient.invalidateQueries({ queryKey: getGetMessagesQueryKey(convId) });
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
      setTimeout(() => scrollToBottom(true), 100);
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
    }
  }, [convId, queryClient, sendVoiceMutation]);

    const cancelPendingVoiceSend = useCallback(async (id: string) => {
      cancelledVoiceIdsRef.current.add(id);
      await removePendingVoice(id).catch(() => {});
      setPendingVoices((current) => current.filter((voice) => voice.id !== id));
      if (sendingVoiceId === id) setSendingVoiceId(null);
      // The current upload retains the lock until it settles. Its cancellation
      // flag prevents the uploaded media from being sent as a message.
    }, [sendingVoiceId]);

    const flushPendingVoices = useCallback(async () => {
      if (voiceQueueBusyRef.current || isRestricted) return;
      const gen = ++voiceFlushGenRef.current;
      voiceQueueBusyRef.current = true;
      try {
        // Unstick rows left as uploading/sending after a WKWebView hang / killed tab.
        await recoverStalePendingVoices(convId).catch(() => 0);
        const pending = await listPendingVoices(convId);
        if (gen !== voiceFlushGenRef.current) return;
        setPendingVoices(pending);
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          for (const item of pending) {
            if (item.status !== "waiting_connection") {
              await updatePendingVoice(item.id, { status: "waiting_connection" }).catch(() => {});
            }
          }
          setPendingVoices((current) =>
            current.map((voice) => ({ ...voice, status: "waiting_connection" as const })),
          );
          return;
        }
        for (const item of pending) {
          if (gen !== voiceFlushGenRef.current) return;
          if (cancelledVoiceIdsRef.current.has(item.id)) {
            await removePendingVoice(item.id).catch(() => {});
            continue;
          }
          // Skip empty buffers that can never upload (legacy 0:00 stuck notes).
          if (!item.mediaUrl && (!item.bytes || item.bytes.byteLength < 800)) {
            await updatePendingVoice(item.id, {
              status: "failed",
              lastError: "Recording too short",
              attempts: item.attempts + 1,
            }).catch(() => {});
            setPendingVoices((current) =>
              current.map((voice) =>
                voice.id === item.id
                  ? { ...voice, status: "failed" as const, lastError: "Recording too short" }
                  : voice,
              ),
            );
            continue;
          }
          setSendingVoiceId(item.id);
          try {
            let mediaUrl = item.mediaUrl;
            if (!mediaUrl) {
              // Do NOT set the shared `uploading` flag here — that disables the
              // + / gallery composer while a voice retry is in flight.
              await updatePendingVoice(item.id, { status: "uploading", lastError: undefined });
              setPendingVoices((current) =>
                current.map((voice) =>
                  voice.id === item.id ? { ...voice, status: "uploading", lastError: undefined } : voice,
                ),
              );
              const authToken =
                token
                || localStorage.getItem("flexamarket_token")
                || sessionStorage.getItem("flexamarket_token")
                || "";
              const mime = normalizeUploadMime(
                item.mimeType,
                /iPad|iPhone|iPod/.test(navigator.userAgent) ? "audio/mp4" : "audio/webm",
              );
              // Safari IDB can return a detached/odd buffer view — copy into a fresh Uint8Array.
              const bytes = new Uint8Array(item.bytes);
              const blob = new Blob([bytes], { type: mime });
              if (blob.size < 800) {
                throw new Error("Recording too short");
              }
              mediaUrl = await uploadMedia(blob, mime, authToken);
              if (gen !== voiceFlushGenRef.current) return;
              if (cancelledVoiceIdsRef.current.has(item.id)) {
                await removePendingVoice(item.id).catch(() => {});
                continue;
              }
              await updatePendingVoice(item.id, { mediaUrl, status: "sending" });
            } else {
              await updatePendingVoice(item.id, { status: "sending", lastError: undefined });
            }
            // Same clientMessageId on every retry → server dedupes.
            await sendQueuedVoice({
              messageType: "audio",
              mediaUrl,
              content: "",
              clientMessageId: item.id,
            });
            if (gen !== voiceFlushGenRef.current) return;
            cancelledVoiceIdsRef.current.delete(item.id);
            await removePendingVoice(item.id);
            setPendingVoices(current => current.filter(voice => voice.id !== item.id));
          } catch (error) {
            if (gen !== voiceFlushGenRef.current) return;
            if (cancelledVoiceIdsRef.current.has(item.id)) {
              await removePendingVoice(item.id).catch(() => {});
              setPendingVoices((current) => current.filter((voice) => voice.id !== item.id));
              continue;
            }
            const failure = {
              attempts: item.attempts + 1,
              lastError: error instanceof Error ? error.message : "Voice delivery failed",
              status: "failed" as const,
            };
            await updatePendingVoice(item.id, failure).catch(() => {});
            setPendingVoices(current => current.map(voice => voice.id === item.id ? { ...voice, ...failure } : voice));
            toast({
              title: t("messages.voiceUploadFailed"),
              description: failure.lastError,
              variant: "destructive",
            });
            break;
          } finally {
            if (gen === voiceFlushGenRef.current) setSendingVoiceId(null);
          }
        }
      } catch (error) {
        console.error("Unable to process pending voice messages", error);
      } finally {
        if (gen === voiceFlushGenRef.current) {
          voiceQueueBusyRef.current = false;
        }
      }
    }, [convId, isRestricted, sendQueuedVoice, t, toast, token]);

    useEffect(() => {
      // Do not clear cancelledVoiceIdsRef on every callback identity change —
      // that re-queues a voice the user just cancelled mid-upload.
      // Timer, focus and reconnect events may wake the queue while an upload
      // is still running. The active flush owns the lock until it settles.
      const wakeQueue = () => {
        void flushPendingVoices();
      };
      const onVisibility = () => {
        if (document.visibilityState === "visible") wakeQueue();
      };
      void flushPendingVoices();
      window.addEventListener("online", wakeQueue);
      window.addEventListener("focus", wakeQueue);
      document.addEventListener("visibilitychange", onVisibility);
      const retryTimer = window.setInterval(wakeQueue, 12_000);
      return () => {
        voiceFlushGenRef.current += 1;
        window.removeEventListener("online", wakeQueue);
        window.removeEventListener("focus", wakeQueue);
        document.removeEventListener("visibilitychange", onVisibility);
        window.clearInterval(retryTimer);
        voiceQueueBusyRef.current = false;
      };
    }, [flushPendingVoices]);

      const stopVoiceRecording = (cancel = false) => {
    stopRecordingTimer();
    setIsRecording(false);
    setRecordingPaused(false);
    setRecordingSecs(0);
    const session = voiceSessionRef.current;
    if (!session) return;
    session.cancelled = cancel;
    setVoiceFinalizing(true);
    stopRecordingMeter();
    if (session.recorder.state !== "inactive") {
      // Flush the final AAC/WebM fragment before stop — critical on iOS WKWebView.
      try {
        if (typeof session.recorder.requestData === "function") {
          session.recorder.requestData();
        }
      } catch { /* ignore */ }
      try {
        session.recorder.stop();
      } catch {
        void session.finalize();
      }
    } else {
      void session.finalize();
    }
  };

  const toggleRecordingPause = () => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (mr.state === "recording") {
      mr.pause();
      stopRecordingTimer();
      setRecordingPaused(true);
    } else if (mr.state === "paused") {
      mr.resume();
      setRecordingPaused(false);
      const session = voiceSessionRef.current;
      if (session) {
        recordingTimerRef.current = setInterval(() => {
          session.recordedSecs += 1;
          setRecordingSecs(session.recordedSecs);
        }, 1000);
      }
    }
  };

  const fmtRecSecs = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    const tkn = localStorage.getItem("flexamarket_token") ?? "";
    for (const file of files) {
      const isVideo = file.type.startsWith("video/");
      const isImage = file.type.startsWith("image/");
      if (!isImage && !isVideo) {
        alert(t("messages.onlyPhotosVideos"));
        return;
      }
      const limitMB = isVideo ? 50 : 10;
      if (file.size > limitMB * 1024 * 1024) {
        alert(t("messages.fileTooLarge", { size: limitMB }));
        return;
      }
    }
    setUploading(true);
    try {
      for (const file of files) {
        const isVideo = file.type.startsWith("video/");
        const clientMessageId = newClientMessageId();
        let uploadBlob: Blob = file;
        let contentType = file.type || "application/octet-stream";
        if (!isVideo) {
          const compressed = await compressChatImage(file);
          uploadBlob = compressed.blob;
          contentType = compressed.contentType;
        }
        const url = await uploadMedia(uploadBlob, contentType, tkn);
        doSend({
          messageType: isVideo ? "video" : "image",
          mediaUrl: url,
          content: "",
          clientMessageId,
        });
      }
    } catch { alert(t("messages.uploadFailed")); }
    finally { setUploading(false); }
  };

  const handleAudioCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      alert(t("messages.fileTooLarge", { size: 25 }));
      return;
    }
    try {
      const contentType = normalizeUploadMime(file.type || "audio/mp4", "audio/mp4");
      const queuedVoice = await savePendingVoice({
        conversationId: convId,
        blob: file,
        mimeType: contentType,
      });
      setPendingVoices(current => [...current.filter(item => item.id !== queuedVoice.id), queuedVoice]);
      setTimeout(() => scrollToBottom(true), 50);
      void flushPendingVoices();    } catch {
      alert(t("messages.uploadFailed"));
    }
  };

  useEffect(() => () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    stopRecordingTimer();
    const session = voiceSessionRef.current;
    if (session) {
      session.cancelled = true;
      if (session.recorder.state !== "inactive") session.recorder.stop();
      else void session.finalize();
      session.stream.getTracks().forEach(track => track.stop());
    }
    stopRecordingMeter();
  }, [stopRecordingMeter]);

  const msgList: ChatMessage[] = Array.isArray(messages) ? (messages as ChatMessage[]) : [];
  type TimelinePending = PendingVoiceMessage | (PendingChatMessage & { __text: true });
  const pendingForTimeline: TimelinePending[] = [
    ...pendingVoices,
    ...pendingTexts.map((p) => ({ ...p, __text: true as const })),
  ];
  const timeline = buildChatTimeline(msgList, pendingForTimeline);
  // Find the last message sent by me (for status icon)
  let lastSentByMeId: number | null = null;
  for (let i = timeline.length - 1; i >= 0; i--) {
    const entry = timeline[i];
    if (entry.kind === "message" && Number(entry.item.senderId) === Number(user?.id)) {
      lastSentByMeId = entry.item.id;
      break;
    }
  }

  // Reconcile outbox against confirmed server rows (refetch / socket cache).
  // Clears orphaned "Sending…" bubbles when HTTP success never ran.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!msgList.length) return;
    const confirmed = new Set(
      msgList
        .map(m => m.clientMessageId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    );
    if (!confirmed.size) return;
    setPendingTexts(cur => {
      const stuck = cur.filter(p => confirmed.has(p.id));
      if (!stuck.length) return cur;
      for (const p of stuck) {
        void removePendingMessage(p.id);
        inFlightSendIdsRef.current.delete(p.id);
      }
      return cur.filter(p => !confirmed.has(p.id));
    });
  }, [msgList]);

  // Only read existing translations automatically. New AI requests need explicit consent.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!user?.preferredLanguage || !msgList.length) return;
    const received = msgList.filter(m => m.senderId !== user.id && m.messageType === "text" && !!m.content?.trim());
    for (const m of received) {
      if (!autoTranslatedRef.current.has(m.id) && !translations.has(m.id)) {
        autoTranslatedRef.current.add(m.id);
        translateMessage(m.id, true);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgList.length, user?.preferredLanguage]);

  // Called by AudioBubble when the recipient first plays a voice note.
  const handleAudioListened = useCallback((msgId: number) => {
    const tkn = localStorage.getItem("flexamarket_token") ?? "";
    fetch(`/api/conversations/${convId}/messages/${msgId}/listened`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tkn}` },
    }).catch(() => {});
    // Optimistic local update (socket event will confirm for sender)
    queryClient.setQueryData(getGetMessagesQueryKey(convId), (old: any) => {
      if (!Array.isArray(old)) return old;
      return old.map((m: any) => m.id === msgId ? { ...m, isListened: true } : m);
    });
  }, [convId, queryClient]);

  const handleDeleteMsg = useCallback((msgId: number) => {
    const tkn = localStorage.getItem("flexamarket_token") ?? "";
    fetch(`/api/conversations/${convId}/messages/${msgId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tkn}` },
    }).catch(() => {});
    // Optimistic local update — socket event will sync to the other party
    queryClient.setQueryData(getGetMessagesQueryKey(convId), (old: any) => {
      if (!Array.isArray(old)) return old;
      return old.map((m: any) => m.id === msgId ? { ...m, isDeleted: true, content: "" } : m);
    });
  }, [convId, queryClient]);

  // Compact header: CSS owns safe-area (env / --sat). Native WebView may set
  // __flexaNativeSafeTop — only then do we pad inline. Never use UA heuristics
  // (they doubled the green gap under Safari's Dynamic Island).
  const nativeSafeTop = (() => {
    if (typeof window === "undefined") return 0;
    const native = (window as any).__flexaNativeSafeTop;
    return typeof native === "number" && native > 0 ? native : 0;
  })();

  return (
    <ChatViewport background={c.pageBg}>

      {/* ── Compact sticky thread header ── */}
      <div
        className="chat-thread-header chat-header-safe"
        style={{
          borderBottom: `1px solid ${c.headerBorder}`,
          background: c.headerBg, flexShrink: 0, overflow: "hidden",
          ...(nativeSafeTop > 0 ? { paddingTop: nativeSafeTop } : null),
        }}
      >
        <div
          className="chat-thread-header-row"
          style={{ gap: 10, paddingLeft: 10, paddingRight: 10 }}
        >
        {/* Back button — always visible.
            Uses window.history.back() to pop the sentinel we pushed on mount.
            The popstate handler then calls setLocation("/messages"), which
            ensures we land on the list regardless of any extra WebView history
            entries that accumulated while the conversation was open. */}
        <button
          type="button"
          onClick={onBack ?? (() => window.history.back())}
          aria-label={t("messages.back")}
          className="chat-touch-btn"
          style={{
            width: 40, height: 40, borderRadius: "50%", background: "transparent",
            border: "none", display: "flex", alignItems: "center", justifyContent: "center",
            color: c.nameColor, cursor: "pointer", flexShrink: 0,
            touchAction: "manipulation", WebkitTapHighlightColor: "transparent",
            userSelect: "none",
          } as React.CSSProperties}
        >
          <ArrowLeft style={{ width: 20, height: 20 }} />
        </button>

      {conv && (<>

          {/* Avatar + online indicator from real presence */}
          <Link href={`/profile/${conv.otherUserId}`} style={{ flexShrink: 0 }}>
            <div style={{ position: "relative", cursor: "pointer" }}>
              <div style={{
                width: 40, height: 40, borderRadius: "50%",
                overflow: "hidden", flexShrink: 0,
                background: FLEXA.greenMid,
                display: "flex", alignItems: "center", justifyContent: "center",
                border: "2px solid rgba(255,255,255,0.25)",
              }}>
                {(() => {
                  const headerAvatar = conversationHeaderAvatarUrl(conv);
                  const headerTitle = conversationHeaderTitle(
                    conv,
                    t("common.user", { defaultValue: "User" }),
                  );
                  return headerAvatar ? (
                  <img
                    src={headerAvatar}
                    alt={headerTitle}
                    data-testid="chat-header-module-avatar"
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                  ) : (
                  <span style={{ color: "#fff", fontWeight: 700, fontSize: 16 }}>
                    {headerTitle.charAt(0).toUpperCase() || "?"}
                  </span>
                  );
                })()}
              </div>
              {otherOnline && (
                <span style={{
                  position: "absolute", right: 0, bottom: 0,
                  width: 12, height: 12, borderRadius: "50%",
                  background: c.presenceOn,
                  border: `2px solid ${c.headerBg}`,
                }} />
              )}
            </div>
          </Link>

          {/* Name + verified + status */}
          <Link href={`/profile/${conv.otherUserId}`} style={{ flex: 1, minWidth: 0, textDecoration: "none" }}>
            <p style={{
              margin: 0, fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em",
              color: c.nameColor, lineHeight: 1.2, overflow: "hidden",
              textOverflow: "ellipsis", whiteSpace: "nowrap",
              display: "flex", alignItems: "center", gap: 5,
            }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                {conversationHeaderTitle(
                  conv,
                  publicDisplayName(conv.otherUserName, t("common.user", { defaultValue: "User" })),
                )}
              </span>
              {conv.otherUserIsVerified && (
                <BadgeCheck
                  aria-label={t("messages.certifiedSeller", { defaultValue: "Verified seller" })}
                  style={{ width: 16, height: 16, color: "#86EFAC", flexShrink: 0 }}
                />
              )}
            </p>
            {(conv.conversationType === "services" || conv.servicesBusinessId) ? (
              <p
                data-testid="services-chat-header-label"
                style={{
                  margin: "2px 0 0", fontSize: 11, lineHeight: 1.2, fontWeight: 600,
                  color: "#86EFAC",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}
              >
                {SERVICES_INBOX_LABEL}
              </p>
            ) : (conv.conversationType === "beauty" || conv.beautyBusinessId != null) ? (
              <p
                style={{
                  margin: "2px 0 0", fontSize: 11, lineHeight: 1.2, fontWeight: 600,
                  color: "#F9A8D4",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}
              >
                {conv.sourceLabel || conv.listingTitle || BEAUTY_SOURCE_LABEL}
              </p>
            ) : (
              <p style={{
                margin: "2px 0 0", fontSize: 11, lineHeight: 1.2,
                color:
                  conv.conversationType === "autoparts" || conv.conversationType === "wholesale"
                    ? "#A7F3D0"
                    : otherOnline
                      ? "#86EFAC"
                      : "rgba(255,255,255,0.55)",
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>
                {conv.conversationType === "autoparts"
                  ? t("autoparts.fromAutoParts", { defaultValue: "From Auto Parts" })
                  : conv.conversationType === "wholesale"
                    ? (conv.listingTitle || "From Flexa Wholesale")
                    : otherOnline
                      ? t("messages.online")
                      : otherLastSeen
                        ? formatLastSeen(otherLastSeen, t)
                        : ""}
              </p>
            )}
          </Link>

          {/* Actions — theme + overflow menu (no fake call buttons) */}
          <div className="chat-header-actions" data-chat-header-menu style={{ display: "flex", alignItems: "center", gap: 0, flexShrink: 0, position: "relative" }}>
            <button
              className="chat-theme-toggle"
              type="button"
              onClick={onToggleTheme}
              title={isDarkMode ? t("messages.sunlightMode") : t("messages.nightMode")}
              style={{
                width: 40, height: 40, borderRadius: "50%",
                background: "transparent", border: "none",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", flexShrink: 0,
              }}
            >
              {isDarkMode
                ? <Sun style={{ width: 19, height: 19, color: "#FCD34D" }} />
                : <Moon style={{ width: 19, height: 19, color: "rgba(255,255,255,0.85)" }} />}
            </button>

            <button
              type="button"
              aria-label={t("messages.moreOptions", { defaultValue: "More options" })}
              aria-expanded={showHeaderMenu}
              onClick={() => setShowHeaderMenu(v => !v)}
              style={{
                width: 40, height: 40, borderRadius: "50%", background: "transparent",
                border: "none", display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", flexShrink: 0, color: c.iconColor,
              }}
            >
              <MoreVertical style={{ width: 19, height: 19 }} />
            </button>

            {showHeaderMenu && (
              <div
                role="menu"
                style={{
                  position: "absolute", top: 44, right: 0, zIndex: 40,
                  width: 220, borderRadius: 14,
                  background: c.contextBg, border: `1px solid ${c.contextBorder}`,
                  boxShadow: "0 12px 32px rgba(0,0,0,0.18)",
                  padding: 6,
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setShowHeaderMenu(false); setLocation(`/profile/${conv.otherUserId}`); }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10,
                    padding: "11px 12px", border: "none", background: "transparent",
                    borderRadius: 10, cursor: "pointer", color: c.contextText, fontSize: 13, fontWeight: 600,
                  }}
                >
                  <UserRound style={{ width: 16, height: 16 }} />
                  {t("messages.viewProfile", { defaultValue: "View profile" })}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setShowHeaderMenu(false); setLocation("/report-abuse"); }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10,
                    padding: "11px 12px", border: "none", background: "transparent",
                    borderRadius: 10, cursor: "pointer", color: c.contextText, fontSize: 13, fontWeight: 600,
                  }}
                >
                  <Flag style={{ width: 16, height: 16 }} />
                  {t("messages.reportUser", { defaultValue: "Report user" })}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={blockingUser}
                  onClick={async () => {
                    if (!token || !conv) return;
                    const ok = window.confirm(
                      t("messages.confirmBlock", {
                        defaultValue: "Block {{name}}? You will no longer be able to message each other.",
                        name: publicDisplayName(conv.otherUserName, t("common.user", { defaultValue: "User" })),
                      }),
                    );
                    if (!ok) return;
                    setBlockingUser(true);
                    try {
                      const res = await fetch(`/api/users/${conv.otherUserId}/block`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (!res.ok) throw new Error("block failed");
                      toast({ title: t("messages.userBlocked", { defaultValue: "User blocked" }) });
                      setShowHeaderMenu(false);
                      setLocation("/messages");
                    } catch {
                      toast({
                        title: t("messages.blockFailed", { defaultValue: "Could not block user" }),
                        variant: "destructive",
                      });
                    } finally {
                      setBlockingUser(false);
                    }
                  }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10,
                    padding: "11px 12px", border: "none", background: "transparent",
                    borderRadius: 10, cursor: blockingUser ? "wait" : "pointer",
                    color: c.contextDestructive, fontSize: 13, fontWeight: 600,
                    opacity: blockingUser ? 0.6 : 1,
                  }}
                >
                  <Ban style={{ width: 16, height: 16 }} />
                  {t("listing.blockUser", { defaultValue: "Block user" })}
                </button>
                {(!!(user as any)?.isAdmin || !!(user as any)?.isSuperAdmin) && (
                  <div style={{ padding: "4px 6px 6px" }}>
                    <AdminBlockButton
                      targetUserId={conv.otherUserId}
                      targetUserName={publicDisplayName(conv.otherUserName, t("common.user", { defaultValue: "User" }))}
                      variant="icon"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </>)}
        </div>
      </div>

      {String(conv?.conversationType) === "wholesale" && conv && "myRole" in conv && conv.myRole === "seller" && !isRestricted && (
        <div className="shrink-0 px-3 py-2">
          <button
            type="button"
            data-testid="wholesale-send-quote"
            onClick={() => setLocation(`/wholesale/devis?conversationId=${convId}&buyerId=${conv.otherUserId}&client=${encodeURIComponent(conv.otherUserName || "")}`)}
            className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-white"
          >
            Envoyer un devis
          </button>
        </div>
      )}
      {String(conv?.conversationType) === "services_digital" && conv && "myRole" in conv && conv.myRole === "seller" && !isRestricted && (
        <>
          <DigitalPaymentRequest key={`quote-${convId}`} conversationId={convId} onSent={() => {
            void refetchMessages();
            void queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
          }} />
          <DigitalInvoice key={convId} conversationId={convId} onSent={() => {
            void refetchMessages();
            void queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
          }} />
        </>
      )}
      {/* Compact product / promo-video / services context */}
      {(conv?.listingId || conv?.servicesBusinessId || conv?.conversationType === "services") && (
        <div style={{
          flexShrink: 0,
          padding: "6px 10px",
          background: c.msgAreaBg,
          borderBottom: `1px solid ${c.listBorder}`,
        }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "6px 10px",
            background: c.contextBg,
            border: `1px solid ${c.contextBorder}`,
            borderRadius: 12,
            color: c.contextText,
          }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 8, overflow: "hidden",
                  flexShrink: 0, background: c.isDark ? "#334155" : "#f1f3ed",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  {(promoDraft?.thumbnailUrl || conv.listingImage) ? (
                    <img
                      src={promoDraft?.thumbnailUrl || conv.listingImage || ""}
                      alt={conv.listingTitle}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  ) : conv.listingIsVideoOnly || promoDraft ? (
                    <Play style={{ width: 18, height: 18, color: c.listSub }} />
                  ) : (
                    <ShoppingBag style={{ width: 18, height: 18, color: c.listSub }} />
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p style={{
                    margin: 0, fontSize: 14, fontWeight: 700,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {promoDraft?.videoTitle
                      || (conv.conversationType === "services" || conv.servicesBusinessId
                        ? SERVICES_INBOX_LABEL
                        : conv.listingTitle)}
                  </p>
                  {(conv.conversationType === "services" || conv.servicesBusinessId) && conv.servicesBusinessName && (
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: c.listSub }}>
                      {conv.servicesBusinessName}
                    </p>
                  )}
                  {Number(conv.listingPrice) > 0 && !(conv.conversationType === "services" || conv.servicesBusinessId) && (
                    <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 800, color: FLEXA.orange }}>
                      ${Number(conv.listingPrice).toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
            </div>
            <Link
              href={
                conv.listingIsVideoOnly || promoDraft
                  ? `/videos/watch?video=${promoDraft?.videoId ?? conv.listingId}`
                  : (conv.conversationType === "services" || conv.servicesBusinessId)
                    ? `/services/${conv.servicesBusinessId}`
                    : `/listings/${conv.listingId}`
              }
              style={{ textDecoration: "none", flexShrink: 0 }}
            >
              <span style={{
                display: "inline-flex", alignItems: "center", gap: 2,
                minHeight: 36, padding: "0 12px",
                borderRadius: 999,
                border: `1.5px solid ${FLEXA.orange}`,
                color: FLEXA.orange, fontSize: 12, fontWeight: 700,
                whiteSpace: "nowrap",
              }}>
                {conv.listingIsVideoOnly || promoDraft
                  ? t("messages.viewVideo", { defaultValue: "View video" })
                  : (conv.conversationType === "services" || conv.servicesBusinessId)
                    ? "View Service"
                    : t("messages.viewProduct", { defaultValue: "View product" })}
                <ChevronRight style={{ width: 14, height: 14 }} />
              </span>
            </Link>
          </div>
        </div>
      )}

      {/* ── Messages scroll area — clean light / dark surface, no decorative art ── */}
      <div
        ref={msgContainerRef}
        style={{
          flex: 1, overflowY: "auto", overflowX: "hidden",
          background: c.msgAreaBg,
          position: "relative",
          touchAction: "pan-y",
          overscrollBehavior: "contain",
        } as React.CSSProperties}
      >
        {isLoading && msgList.length === 0 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
            <p style={{ color: c.listSub, fontSize: 14 }}>{t("messages.loading")}</p>
          </div>
        )}
        {messagesError && msgList.length === 0 && !messagesFetching && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: 24, textAlign: "center" }}>
              <MessageCircle style={{ width: 36, height: 36, color: c.emptyIcon }} />
              <p style={{ color: c.listSub, fontSize: 14, margin: 0, maxWidth: 250 }}>
                {t("messages.loadError")}
              </p>
              <button
                type="button"
                onClick={() => void refetchMessages()}
                disabled={messagesFetching}
                style={{
                  border: "none", borderRadius: 10, padding: "10px 18px",
                  background: c.sendBg, color: "#fff", fontWeight: 700,
                  cursor: messagesFetching ? "wait" : "pointer", opacity: messagesFetching ? 0.6 : 1,
                }}
              >
                {t("messages.retry", { defaultValue: "Try again" })}
              </button>
            </div>
          </div>
        )}
        {messagesError && msgList.length > 0 && (
          <div style={{ display: "flex", justifyContent: "center", padding: "6px 14px 0" }}>
            <button
              type="button"
              onClick={() => void refetchMessages()}
              disabled={messagesFetching}
              style={{
                border: "none", background: "transparent", color: c.listSub,
                fontSize: 12, textDecoration: "underline", cursor: messagesFetching ? "wait" : "pointer",
              }}
            >
              {t("messages.refresh")}
            </button>
          </div>
        )}
        {!isLoading && !messagesError && msgList.length === 0 && pendingVoices.length === 0 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center", padding: "0 32px" }}>
            <MessageCircle style={{ width: 40, height: 40, color: c.emptyIcon, marginBottom: 8 }} />
            <p style={{ fontSize: 14, color: c.emptyText, margin: 0 }}>
              {t("messages.startConversation", "Kòmanse konvèsasyon an")}
            </p>
          </div>
        )}

        {(msgList.length > 0 || pendingVoices.length > 0 || pendingTexts.length > 0) && (
          <div style={{ display: "flex", flexDirection: "column", padding: "18px 14px 12px", maxWidth: 680, margin: "0 auto", boxSizing: "border-box", overflowX: "hidden" }}>
            <div style={{ flex: 1 }} />
            {timeline.map((entry, idx) => {
              const prev = timeline[idx - 1];
              const next = timeline[idx + 1];
              const startsDay = entry.day != null && entry.day !== prev?.day;
              const isFirstInGroup = !sameChatGroup(prev, entry, Number(user?.id));
              const isLastInGroup = !sameChatGroup(entry, next, Number(user?.id));
              const isTextPending = entry.kind === "pending" && "__text" in entry.item;

              return (
                <React.Fragment key={entry.key}>
                  {startsDay && <ChatDateDivider createdAt={entry.createdAt} isDark={c.isDark} />}
                  <div style={{ marginTop: startsDay || idx === 0 ? 0 : isFirstInGroup ? 8 : 2 }}>
                    {entry.kind === "pending" && isTextPending ? (
                      <div className="msg-bubble-anim" style={{ display: "flex", justifyContent: "flex-end" }}>
                        <div style={{
                          maxWidth: "85%", borderRadius: "12px 12px 4px 12px",
                          background: c.bubbleOut, padding: "8px 12px",
                          opacity: 0.9, border: (c as any).bubbleOutBorder ? `1px solid ${(c as any).bubbleOutBorder}` : undefined,
                        }}>
                          <p style={{ margin: 0, fontSize: 14, color: c.textOut, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                            {(entry.item as PendingChatMessage).content}
                          </p>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6, marginTop: 4 }}>
                            <span style={{ fontSize: 10, color: c.timeOut }}>
                              {(entry.item as PendingChatMessage).status === "failed" || !navigator.onLine
                                ? t("messages.waitingConnection")
                                : t("messages.sending")}
                            </span>
                            {((entry.item as PendingChatMessage).status === "failed" || !navigator.onLine) && (
                              <button
                                type="button"
                                onClick={() => void flushPendingTexts()}
                                style={{
                                  border: "none", background: "transparent", cursor: "pointer",
                                  fontSize: 10, fontWeight: 700, color: c.timeOut, textDecoration: "underline",
                                  minHeight: 28, padding: "0 4px",
                                }}
                              >
                                {t("messages.voiceRetry")}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : entry.kind === "pending" ? (
                      <PendingVoiceBubble item={entry.item as PendingVoiceMessage} theme={c}
                        isSending={sendingVoiceId === entry.item.id}
                        onRetry={() => void flushPendingVoices()}
                        onCancel={() => void cancelPendingVoiceSend(entry.item.id)} />
                    ) : (
                      <MsgBubble
                        msg={entry.item} isMe={Number(entry.item.senderId) === Number(user?.id)}
                        isLastInGroup={isLastInGroup}
                        isLastSentByMe={entry.item.id === lastSentByMeId}
                        onMediaTap={(url, type) => setMediaModal({ url, type })}
                        theme={theme}
                        onAudioListened={handleAudioListened}
                        onDeleteMsg={handleDeleteMsg}
                        translation={translations.get(entry.item.id) ?? null}
                        isTranslating={translatingIds.has(entry.item.id)}
                        onTranslate={() => translateMessage(entry.item.id)}
                      />
                    )}
                  </div>
                </React.Fragment>
              );
            })}

            {/* Typing indicator — warm ivory bubble */}
            {typingOther && (
              <div style={{ display: "flex", justifyContent: "flex-start", marginTop: 9, paddingLeft: 4 }}>
                <div style={{
                  background: c.typingBg,
                  border: `1px solid ${c.isDark ? "rgba(255,255,255,0.10)" : "rgba(223,230,221,0.9)"}`,
                  borderRadius: "18px 18px 18px 5px",
                  padding: "10px 16px",
                  boxShadow: c.isDark ? "none" : "0 3px 10px rgba(34,55,41,0.055)",
                }}>
                  <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                    {[0, 150, 300].map(delay => (
                      <span key={delay} className="w-2 h-2 rounded-full animate-bounce" style={{ backgroundColor: c.typingDot, animationDelay: `${delay}ms`, display: "block", width: 7, height: 7, borderRadius: "50%" }} />
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* ── Emoji panel — slides up / down with animation ── */}
      <TikTokEmojiPanel
        visible={showEmojiPanel}
        onRequestClose={() => {
          setShowEmojiPanel(false);
          setTimeout(() => chatInputRef.current?.focus(), 30);
        }}
        onEmojiSelect={(emoji) => {
          setText(prev => insertEmojiAtCursor(chatInputRef.current, prev, emoji));
          setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 30);
        }}
      />

      {/* ── Input bar ──
          IMPORTANT: do NOT set paddingBottom here — the .chat-input-bar CSS
          class owns it so that env(safe-area-inset-bottom) is applied and
          the home indicator / Dynamic Island never blocks the buttons. */}
      <div className="chat-input-bar" style={{
        flexShrink: 0,
        // The viewport flex column already anchors this sibling below the
        // message scroller. Sticky adds a second WebKit scroll constraint.
        position: "relative", zIndex: 10,
        background: c.inputWrapBg,
        borderTop: `1px solid ${c.headerBorder}`,
        paddingTop: "8px", paddingLeft: "10px", paddingRight: "10px",
        /* paddingBottom intentionally omitted — CSS class handles safe-area */
        // overflow must stay visible so the + Camera/Gallery menu is not clipped.
        maxWidth: "100vw", overflow: "visible",
      }}>
        <input ref={fileInputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={handleFileSelect} />
        {!prefersDesktopFilePicker() && (
          <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />
        )}
        <input ref={audioCaptureInputRef} type="file" accept="audio/*" capture className="hidden" onChange={handleAudioCapture} />

        {promoDraft && !isSystemNotifications && (
          <div
            style={{
              display: "flex", alignItems: "center", gap: 8,
              marginBottom: 8, padding: "8px 10px",
              borderRadius: 12,
              background: c.isDark ? "rgba(249,115,22,0.12)" : "rgba(249,115,22,0.08)",
              border: `1px solid ${c.isDark ? "rgba(249,115,22,0.35)" : "rgba(249,115,22,0.25)"}`,
            }}
            data-testid="promo-video-compose-draft"
          >
            <div style={{
              width: 40, height: 40, borderRadius: 8, overflow: "hidden", flexShrink: 0,
              background: c.isDark ? "#334155" : "#f1f3ed",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              {promoDraft.thumbnailUrl ? (
                <img src={promoDraft.thumbnailUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <Play style={{ width: 16, height: 16, color: FLEXA.orange }} />
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: c.contextText }}>
                {promoDraft.videoTitle || t("messages.promoVideo", { defaultValue: "Promotional video" })}
              </div>
              <div style={{ fontSize: 11, color: c.listSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {promoDraft.videoUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                clearPromoChatDraft(convId);
                setPromoDraft(null);
                setText("");
              }}
              aria-label={t("common.close", { defaultValue: "Close" })}
              style={{
                border: "none", background: "transparent", cursor: "pointer",
                color: c.listSub, padding: 4,
              }}
            >
              <X style={{ width: 16, height: 16 }} />
            </button>
          </div>
        )}

            {isSystemNotifications ? (
          <div style={{
            padding: "10px 12px 14px",
            textAlign: "center",
            fontSize: 13,
            lineHeight: 1.4,
            color: c.listSub,
            fontWeight: 600,
          }}>
            Official Flexa Market notifications — replies are disabled. Delivery PINs appear here for Haiti domestic orders.
          </div>
        ) : isRestricted ? (
          <div style={{ padding: "4px 0" }}><RestrictionBanner action="message" /></div>
        ) : isRecording ? (
          <div style={{
            width: "100%", boxSizing: "border-box",
            background: c.isDark ? c.inputBg : "#FFFFFF",
            border: `1px solid ${c.isDark ? c.listBorder : "#E5E7EB"}`,
            borderRadius: 28, padding: "13px 16px 12px",
            boxShadow: c.isDark ? "none" : "0 2px 10px rgba(15,23,42,0.06)",
          }}>
            {/* Live recording linear progress (no waveform) */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span style={{
                flexShrink: 0, minWidth: 42,
                color: c.isDark ? "#A7F3D0" : "#064E3B",
                fontSize: 16, fontWeight: 700, fontVariantNumeric: "tabular-nums",
              }}>
                {fmtRecSecs(recordingSecs)}
              </span>
              <div
                data-testid="chat-voice-record-progress"
                style={{
                  flex: 1, minWidth: 0, height: 4, borderRadius: 2,
                  background: c.isDark ? "rgba(255,255,255,0.15)" : "#D1FAE5",
                  overflow: "hidden",
                }}
              >
                <div style={{
                  height: "100%",
                  width: `${Math.min(100, (recordingSecs / 120) * 100)}%`,
                  borderRadius: 2,
                  background: "#065F46",
                  opacity: recordingPaused ? 0.55 : 1,
                  transition: "width 200ms linear, opacity 120ms ease",
                }} />
              </div>
            </div>

            {/* Recording controls */}
            <div style={{
              display: "grid", gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center", marginTop: 12,
            }}>
              <button
                type="button"
                onClick={() => stopVoiceRecording(true)}
                aria-label={t("messages.deleteRecording")}
                style={{
                  justifySelf: "start", width: 44, height: 44, borderRadius: "50%",
                  background: "none", border: "none", color: composerActionColor,
                  cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <Trash2 style={{ width: 28, height: 28, strokeWidth: 1.8 }} />
              </button>

              <button
                type="button"
                onClick={toggleRecordingPause}
                aria-label={recordingPaused
                  ? t("messages.resumeRecording")
                  : t("messages.pauseRecording")}
                style={{
                  justifySelf: "center", width: 58, height: 58, borderRadius: "50%",
                  background: "none", border: `2px solid ${composerActionColor}`,
                  color: composerActionColor, cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                {recordingPaused ? (
                  <Play style={{ width: 23, height: 23, fill: "currentColor", marginLeft: 3 }} />
                ) : (
                  <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ width: 5, height: 22, borderRadius: 3, background: "currentColor" }} />
                    <span style={{ width: 5, height: 22, borderRadius: 3, background: "currentColor" }} />
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => stopVoiceRecording(false)}
                aria-label={t("messages.sendVoice")}
                style={{
                  justifySelf: "end", width: 58, height: 58, borderRadius: "50%",
                  background: composerActionColor, border: "none", color: "#FFFFFF",
                  cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: "0 3px 8px rgba(37,99,235,0.22)",
                }}
              >
                <Play style={{ width: 27, height: 27, fill: "currentColor", marginLeft: 3 }} />
              </button>
            </div>
          </div>
        ) : (
          <div style={{
            display: "flex", alignItems: "flex-end",
            gap: isAndroidMobile ? 6 : 8,
            minWidth: 0,
            minHeight: isAndroidMobile ? 48 : 53,
          }}>

            {/* Add attachment — mint-green circle; Camera + Gallery live here (all platforms) */}
            <div data-attach-menu style={{ position: "relative", flexShrink: 0, zIndex: 30 }}>
              <button
                ref={attachTriggerRef}
                type="button"
                data-attach-trigger
                onClick={() => {
                  setShowEmojiPanel(false);
                  setShowAttachMenu((open) => {
                    if (open) {
                      setAttachMenuPos(null);
                      return false;
                    }
                    const rect = attachTriggerRef.current?.getBoundingClientRect();
                    if (rect) {
                      setAttachMenuPos({
                        left: Math.max(8, rect.left),
                        bottom: Math.max(8, window.innerHeight - rect.top + 8),
                      });
                    } else {
                      // Fallback: open gallery directly if we cannot place the menu.
                      fileInputRef.current?.click();
                      return false;
                    }
                    return true;
                  });
                }}
                disabled={uploading}
                aria-label={t("messages.attach")}
                aria-expanded={showAttachMenu}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: c.isDark ? c.iconActiveBg : "#D1FAE5",
                  border: "none", cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: c.isDark ? composerActionColor : FLEXA.green, opacity: uploading ? 0.4 : 1,
                }}
              >
                <Plus style={{ width: 22, height: 22, strokeWidth: 2 }} />
              </button>
              {showAttachMenu && attachMenuPos && (
                <div
                  role="menu"
                  data-attach-menu
                  style={{
                    position: "fixed",
                    left: attachMenuPos.left,
                    bottom: attachMenuPos.bottom,
                    minWidth: 168,
                    background: c.isDark ? c.contextBg : "#FFFFFF",
                    border: `1px solid ${c.isDark ? c.listBorder : "#E5E7EB"}`,
                    borderRadius: 12,
                    boxShadow: "0 8px 24px rgba(15, 23, 42, 0.14)",
                    padding: 6,
                    zIndex: 1200,
                  }}
                >
                  {!prefersDesktopFilePicker() && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={uploading}
                    onClick={() => {
                      setShowAttachMenu(false);
                      setAttachMenuPos(null);
                      // Must stay synchronous — iOS only opens the picker in this gesture.
                      cameraInputRef.current?.click();
                    }}
                    style={{
                      width: "100%", display: "flex", alignItems: "center", gap: 10,
                      padding: "10px 12px", border: "none", borderRadius: 8,
                      background: "transparent", cursor: "pointer",
                      color: c.isDark ? c.inputText : "#0F172A", fontSize: 14, fontWeight: 600,
                    }}
                  >
                    <Camera style={{ width: 18, height: 18, color: composerActionColor }} />
                    {t("messages.camera")}
                  </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={uploading}
                    onClick={() => {
                      setShowAttachMenu(false);
                      setAttachMenuPos(null);
                      // Must stay synchronous — iOS only opens the picker in this gesture.
                      fileInputRef.current?.click();
                    }}
                    style={{
                      width: "100%", display: "flex", alignItems: "center", gap: 10,
                      padding: "10px 12px", border: "none", borderRadius: 8,
                      background: "transparent", cursor: "pointer",
                      color: c.isDark ? c.inputText : "#0F172A", fontSize: 14, fontWeight: 600,
                    }}
                  >
                    <Image style={{ width: 18, height: 18, color: composerActionColor }} />
                    {t("messages.gallery")}
                  </button>
                </div>
              )}
            </div>

            {/* Text pill — light-gray field with emoji only (Camera/Gallery on +) */}
            <div style={{
              minHeight: isAndroidMobile ? 44 : 44, minWidth: 0, flex: 1,
              display: "flex", alignItems: "flex-end",
              border: `1px solid ${c.isDark ? c.listBorder : "#E5E7EB"}`,
              borderRadius: 22,
              background: c.isDark ? c.inputBg : "#F3F4F6",
              padding: "4px 6px 4px 2px",
            }}>
              <textarea
                ref={chatInputRef}
                value={text}
                onChange={e => { setText(e.target.value); handleTyping(); }}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); } }}
                placeholder={uploading ? t("messages.uploading") : t("messages.placeholder")}
                disabled={uploading}
                className="chat-input w-full"
                rows={1}
                style={{
                  fontSize: 16,
                  lineHeight: "22px",
                  minHeight: 34,
                  maxHeight: isAndroidMobile ? 88 : 120,
                  background: "transparent",
                  border: "none",
                  borderRadius: 18,
                  color: c.inputText,
                  padding: "6px 8px 6px 13px",
                  outline: "none",
                  boxShadow: "none",
                  flex: 1,
                  minWidth: 0,
                  resize: "none",
                  overflowY: "auto",
                  fontFamily: "inherit",
                }}
              />
              <button
                type="button"
                data-emoji-trigger
                onClick={() => {
                  setShowAttachMenu(false);
                  const next = !showEmojiPanel;
                  setShowEmojiPanel(next);
                  if (next) {
                    chatInputRef.current?.blur();
                    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
                  } else {
                    chatInputRef.current?.focus();
                  }
                }}
                style={{
                  width: 36, height: 36, borderRadius: "50%", flexShrink: 0,
                  background: showEmojiPanel ? "rgba(249,115,22,0.12)" : "none",
                  border: "none", cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: composerActionColor,
                }}
                aria-label={t("messages.sticker")}
              >
                <Smile style={{ width: 22, height: 22, strokeWidth: 1.8 }} />
              </button>
            </div>

            {/* Send / Mic — orange circle matching mint + (all platforms) */}
            {text.trim() ? (
              <button
                type="button"
                onClick={sendText}
                disabled={uploading}
                style={{
                  flexShrink: 0,
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: c.sendBg, border: "none", cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#fff", opacity: uploading ? 0.3 : 1,
                }}
              >
                <Send style={{ width: 17, height: 17 }} />
              </button>
            ) : (
              <button
                type="button"
                onClick={isAndroidMobile ? () => audioCaptureInputRef.current?.click() : startVoiceRecording}
                disabled={uploading || voiceFinalizing}
                style={{
                  flexShrink: 0,
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: c.sendBg, border: "none", cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#fff", opacity: uploading || voiceFinalizing ? 0.4 : 1,
                }}
                aria-label={t("messages.recordVoice")}
              >
                <Mic style={{ width: 19, height: 19 }} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Media modal */}
      {mediaModal && (
        <MediaModal url={mediaModal.url} type={mediaModal.type} onClose={() => setMediaModal(null)} />
      )}
    </ChatViewport>
  );
}

