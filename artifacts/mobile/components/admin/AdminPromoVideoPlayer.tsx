/**
 * In-screen admin promotional video player (Flexa Control → Promotional Videos).
 * Does not call impression/view/budget endpoints — preview only.
 */
import { Feather } from "@expo/vector-icons";
import { Video, ResizeMode, Audio, type AVPlaybackStatus } from "expo-av";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { ApiError, apiRequest } from "@/lib/request";
import { adminPromoMediaSource, adminPromoVideoPosterUrl } from "@/lib/mediaUrl";
import { useScreenText } from "@/hooks/useScreenText";

export type AdminPromoVideoPlayerProps = {
  boostId: number;
  /** Play initialPlayUrl directly, for videos that are not tied to a campaign. */
  direct?: boolean;
  visible: boolean;
  onClose: () => void;
  initialPlayUrl?: string | null;
  posterUrl?: string | null;
  title?: string | null;
};

export function AdminPromoVideoPlayer({
  boostId,
  direct = false,
  visible,
  onClose,
  initialPlayUrl,
  posterUrl,
  title,
}: AdminPromoVideoPlayerProps) {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const insets = useSafeAreaInsets();
  const videoRef = useRef<Video>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [buffering, setBuffering] = useState(true);
  const [serverPoster, setServerPoster] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loadController = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [scrubWidth, setScrubWidth] = useState(280);
  const refreshedOnce = useRef(false);

  const source = useMemo(() => adminPromoMediaSource(playUrl, token, "video"), [playUrl, token]);
  const poster = useMemo(() => adminPromoMediaSource(
    adminPromoVideoPosterUrl(playUrl || initialPlayUrl) || serverPoster || posterUrl, token,
  ), [playUrl, initialPlayUrl, serverPoster, posterUrl, token]);

  // Always ask the admin-scoped endpoint for a fresh playback URL. List
  // payloads may contain expired asset proofs or out-of-date video URLs.
  const loadVideo = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const { signal } = controller;
    setLoading(true);
    setBuffering(true);
    setError(null);
    setPlayUrl(null);
    setServerPoster(null);
    setPlaying(false);
    setPositionMs(0);
    setDurationMs(0);
    try {
      const data = direct ? { playUrl: initialPlayUrl || "", posterUrl: null } : await apiRequest<{
        playUrl: string;
        posterUrl?: string | null;
      }>(`/admin/boosts/${boostId}/video`, { token, signal });
      if (signal.aborted) return;
      const playable = adminPromoMediaSource(data?.playUrl, token, "video");
      if (!playable) {
        setError(t("admin_promo_videoUnavailable") || "Video unavailable");
        return;
      }
      setPlayUrl(playable.uri);
      setServerPoster(data.posterUrl ?? null);
      setAttempt((n) => n + 1);
    } catch (e: unknown) {
      if (signal.aborted) return;
      setError(e instanceof ApiError && e.status === 404
        ? t("admin_promo_videoUnavailable") || "Video unavailable"
        : t("admin_promo_videoRetry") || "Try again");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [boostId, direct, initialPlayUrl, t, token]);

  useEffect(() => {
    if (!visible) return;
    refreshedOnce.current = false;
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => undefined);
    void loadVideo();
    return () => {
      loadController.current?.abort();
    };
  }, [visible, loadVideo]);

  const onPlaybackStatus = (status: AVPlaybackStatus) => {
    if (!visible || loadController.current?.signal.aborted) return;
    if (!status.isLoaded) {
      if (status.error && !refreshedOnce.current) {
        refreshedOnce.current = true;
        void loadVideo();
      } else if (status.error) {
        setError(t("admin_promo_videoRetry") || "Try again");
        setBuffering(false);
      }
      return;
    }
    setBuffering(status.isBuffering);
    setPlaying(status.isPlaying);
    setPositionMs(status.positionMillis || 0);
    setDurationMs(status.durationMillis || 0);
    setMuted(!!status.isMuted);
  };

  const togglePlay = async () => {
    const v = videoRef.current;
    if (!v) return;
    const st = await v.getStatusAsync();
    if (!st.isLoaded) return;
    if (st.isPlaying) await v.pauseAsync();
    else if (st.durationMillis && st.positionMillis >= st.durationMillis) await v.replayAsync();
    else await v.playAsync();
  };

  const seekBy = async (deltaMs: number) => {
    const v = videoRef.current;
    if (!v) return;
    const st = await v.getStatusAsync();
    if (!st.isLoaded) return;
    const next = Math.max(0, Math.min((st.durationMillis || 0), (st.positionMillis || 0) + deltaMs));
    await v.setPositionAsync(next);
  };

  const toggleMute = async () => {
    const v = videoRef.current;
    if (!v) return;
    const st = await v.getStatusAsync();
    if (!st.isLoaded) return;
    await v.setIsMutedAsync(!st.isMuted);
  };

  const fmt = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, "0")}`;
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} hitSlop={6} onPress={onClose} style={styles.closeBtn} testID="admin-promo-video-close">
            <Feather name="x" size={22} color="#FFF" />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title || t("admin_promo_watchVideo") || "Watch video"}
          </Text>
          <Text style={styles.headerMeta}>#{boostId}</Text>
        </View>

        <View style={styles.stage}>
          {loading ? (
            <ActivityIndicator color="#FFF" size="large" />
          ) : error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable style={styles.retryBtn} onPress={() => { refreshedOnce.current = false; void loadVideo(); }} testID="admin-promo-video-retry">
                <Text style={styles.retryText}>{t("admin_promo_videoRetry") || "Try again"}</Text>
              </Pressable>
            </View>
          ) : visible && source ? (
            <>
            <Video
              key={attempt}
              ref={videoRef}
              style={styles.video}
              source={source}
              posterSource={poster}
              usePoster={!!poster}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay
              isLooping={false}
              useNativeControls={false}
              onPlaybackStatusUpdate={onPlaybackStatus}
              testID="admin-promo-video-player"
            />
            {buffering && <ActivityIndicator style={styles.buffering} color="#FFF" size="large" />}
            </>
          ) : (
            <Text style={styles.errorText}>{t("admin_promo_videoUnavailable") || "Video unavailable"}</Text>
          )}
        </View>

        <View style={styles.controls}>
          <Pressable
            style={styles.scrubTarget}
            onLayout={(e) => setScrubWidth(Math.max(1, e.nativeEvent.layout.width))}
            onPress={(e) => {
              if (!durationMs) return;
              const x = typeof e.nativeEvent.locationX === "number" ? e.nativeEvent.locationX : 0;
              const ratio = Math.max(0, Math.min(1, x / scrubWidth));
              void videoRef.current?.setPositionAsync(Math.floor(durationMs * ratio)).catch(() => undefined);
            }}
            testID="admin-promo-scrub"
          >
            <View pointerEvents="none" style={styles.scrubTrack}>
              <View
                style={[
                  styles.scrubFill,
                  { width: `${durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0}%` as any },
                ]}
              />
            </View>
          </Pressable>
          <Text style={styles.time}>
            {fmt(positionMs)} / {fmt(durationMs)}
          </Text>
          <View style={styles.controlRow}>
            <Pressable style={styles.ctrl} onPress={() => void seekBy(-10_000).catch(() => undefined)} testID="admin-promo-seek-back">
              <Feather name="rotate-ccw" size={20} color="#FFF" />
              <Text style={styles.ctrlLabel}>-10s</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Pause")} style={[styles.ctrl, styles.playBtn]} onPress={() => void togglePlay().catch(() => undefined)} testID="admin-promo-play-pause">
              <Feather name={playing ? "pause" : "play"} size={26} color="#0F172A" />
            </Pressable>
            <Pressable style={styles.ctrl} onPress={() => void seekBy(10_000).catch(() => undefined)} testID="admin-promo-seek-fwd">
              <Feather name="rotate-cw" size={20} color="#FFF" />
              <Text style={styles.ctrlLabel}>+10s</Text>
            </Pressable>
            <Pressable style={styles.ctrl} onPress={() => void toggleMute().catch(() => undefined)} testID="admin-promo-mute">
              <Feather name={muted ? "volume-x" : "volume-2"} size={20} color="#FFF" />
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Actual campaign preview with a dedicated play action. */
export function AdminPromoVideoThumbRow({
  boostId,
  hasVideo,
  videoUrl,
  posterUrl,
  onWatch,
}: {
  boostId?: number;
  hasVideo: boolean;
  videoUrl?: string | null;
  posterUrl?: string | null;
  onWatch: () => void;
}) {
  const { t } = useLanguage();
  const { token } = useAuth();
  const primary = useMemo(() => adminPromoMediaSource(adminPromoVideoPosterUrl(videoUrl), token), [videoUrl, token]);
  const fallback = useMemo(() => {
    const source = adminPromoMediaSource(posterUrl, token);
    return source && source.uri !== primary?.uri ? source : undefined;
  }, [posterUrl, token, primary]);
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);
  useEffect(() => {
    setFailedPrimary(false);
    setFailedFallback(false);
  }, [videoUrl, posterUrl, token]);
  const showPrimary = !!primary && !failedPrimary;
  const image = showPrimary ? primary : !failedFallback ? fallback : undefined;
  if (!hasVideo) {
    return (
      <View style={styles.noVideoRow} testID={boostId != null ? `admin-promo-no-video-${boostId}` : "admin-promo-no-video"}>
        <Text style={styles.noVideoText}>
          {t("admin_promo_videoUnavailable") || "Video unavailable"}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.thumbRow}>
      <Pressable
        style={styles.thumbWrap}
        onPress={onWatch}
        accessibilityRole="button"
        accessibilityLabel={t("admin_promo_watchVideo") || "Watch video"}
        testID={boostId != null ? `admin-promo-thumb-${boostId}` : "admin-promo-thumb"}
      >
        {image ? (
          <Image source={image} style={styles.thumb} resizeMode="contain"
            onError={() => showPrimary ? setFailedPrimary(true) : setFailedFallback(true)} />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <Feather name="film" size={32} color="#94A3B8" />
          </View>
        )}
        <View style={styles.thumbPlay}>
          <Feather name="play" size={24} color="#FFF" />
        </View>
      </Pressable>
      <Pressable
        style={styles.watchBtn}
        onPress={onWatch}
        accessibilityRole="button"
        testID={boostId != null ? `admin-promo-watch-${boostId}` : "admin-promo-watch-btn"}
      >
        <Feather name="play" size={12} color="#1D4ED8" />
        <Text style={styles.watchBtnText}>
          {t("admin_promo_watchVideo") || "Watch video"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0F172A" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  headerTitle: { flex: 1, color: "#FFF", fontWeight: "700", fontSize: 15 },
  headerMeta: { color: "#94A3B8", fontSize: 12, fontWeight: "600" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#000" },
  video: { width: "100%", height: "100%" },
  buffering: { position: "absolute", alignSelf: "center" },
  errorBox: { alignItems: "center", padding: 24, gap: 12 },
  errorText: { color: "#FCA5A5", fontSize: 14, fontWeight: "600", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#FFF",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryText: { color: "#0F172A", fontWeight: "700", fontSize: 13 },
  controls: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  scrubTarget: { height: 48, justifyContent: "center" },
  scrubTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    overflow: "hidden",
  },
  scrubFill: { height: "100%", backgroundColor: "#38BDF8", borderRadius: 999 },
  time: { color: "#CBD5E1", fontSize: 12, fontVariant: ["tabular-nums"] },
  controlRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  ctrl: { alignItems: "center", gap: 2 },
  ctrlLabel: { color: "#94A3B8", fontSize: 10, fontWeight: "600" },
  playBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbRow: { gap: 10, marginTop: 8, marginBottom: 4 },
  noVideoRow: {
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  noVideoText: { fontSize: 12, fontWeight: "600", color: "#94A3B8" },
  thumbWrap: { position: "relative", width: "100%", aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "#0F172A" },
  thumb: { width: "100%", height: "100%", backgroundColor: "#0F172A" },
  thumbFallback: { alignItems: "center", justifyContent: "center" },
  thumbPlay: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginLeft: -24,
    marginTop: -24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(15,23,42,0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  watchBtn: {
    minHeight: 44,
    backgroundColor: "#EFF6FF",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  watchBtnText: { color: "#1D4ED8", fontWeight: "700", fontSize: 13 },
});
