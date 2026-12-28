import { Audio } from "expo-av";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";
import {
  applyMusicAudioSession,
  pauseForInterruption,
  resumeAfterInterruption,
} from "@/lib/musicPlayer";

type Props = {
  uri: string;
  durationMs: number;
  /** Kept for API compatibility — waveform UI removed. */
  levels: number[];
  sending?: boolean;
  onDelete: () => void;
  onSend: () => void;
  bottomInset?: number;
};

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** Preview recorded audio before upload — linear progress, no waveform. */
export function VoicePreviewBar({
  uri,
  durationMs,
  levels: _levels,
  sending,
  onDelete,
  onSend,
  bottomInset = 0,
}: Props) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [finished, setFinished] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const trackWidth = useRef(1);

  const releaseMusic = async (reason: string) => {
    try {
      await applyMusicAudioSession();
      await resumeAfterInterruption(reason);
    } catch {
      /* optional */
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void soundRef.current?.unloadAsync().catch(() => {});
      soundRef.current = null;
      void releaseMusic("voice-preview-unmount");
    };
  }, []);

  const togglePreview = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (soundRef.current) {
        const st = await soundRef.current.getStatusAsync();
        if (st.isLoaded && st.isPlaying) {
          await soundRef.current.pauseAsync();
          setPlaying(false);
          await releaseMusic("voice-preview-pause");
          return;
        }
        if (st.isLoaded) {
          if (finished || (st.positionMillis || 0) >= (st.durationMillis || durationMs) - 40) {
            await soundRef.current.setPositionAsync(0);
            setProgress(0);
            setFinished(false);
          }
          await pauseForInterruption("voice-preview").catch(() => {});
          await soundRef.current.playAsync();
          setPlaying(true);
          return;
        }
      }
      await pauseForInterruption("voice-preview").catch(() => {});
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: false, progressUpdateIntervalMillis: 100 },
        (status) => {
          if (!status.isLoaded) return;
          const dur = status.durationMillis || durationMs || 1;
          setProgress(Math.min(1, (status.positionMillis || 0) / dur));
          if (status.didJustFinish) {
            setPlaying(false);
            setProgress(1);
            setFinished(true);
            void releaseMusic("voice-preview-end");
          }
        },
      );
      if (!mounted.current) { await sound.unloadAsync(); return; }
      soundRef.current = sound;
      if (progress > 0 && progress < 1) await sound.setPositionAsync(Math.round(progress * durationMs));
      setPlaying(true);
      await sound.playAsync();
      setFinished(false);
    } catch {
      setPlaying(false);
      await releaseMusic("voice-preview-error");
    } finally { busy.current = false; }
  };

  const elapsedMs = Math.round(progress * (durationMs || 0));
  const timeLabel =
    playing || progress > 0.001
      ? `${formatDuration(elapsedMs)} / ${formatDuration(durationMs)}`
      : formatDuration(durationMs);

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}
      testID="chat-voice-preview"
    >
      <Pressable
        testID="chat-voice-preview-delete"
        accessibilityRole="button"
        accessibilityLabel="Delete recording"
        style={styles.trashBtn}
        onPress={() => {
          if (busy.current) return;
          busy.current = true;
          void (async () => {
            try {
              await soundRef.current?.stopAsync();
              await soundRef.current?.unloadAsync();
            } catch { /* */ }
            soundRef.current = null;
            setPlaying(false);
            await releaseMusic("voice-preview-delete");
            onDelete();
          })().finally(() => { busy.current = false; });
        }}
        disabled={sending}
      >
        <Feather name="trash-2" size={18} color={T.danger} />
      </Pressable>

      <Pressable
        hitSlop={6}
        testID="chat-voice-preview-play"
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause preview" : "Play preview"}
        style={styles.playBtn}
        onPress={() => void togglePreview()}
        disabled={sending}
      >
        <Feather name={playing ? "pause" : "play"} size={16} color={T.white} />
      </Pressable>

      <View style={styles.progressBlock}>
        <Pressable style={styles.progressHit} testID="chat-voice-preview-progress"
          accessibilityRole="adjustable" accessibilityLabel="Seek preview"
          onLayout={e => { trackWidth.current = e.nativeEvent.layout.width; }}
          onPress={e => {
            const fraction = Math.max(0, Math.min(1, e.nativeEvent.locationX / Math.max(1, trackWidth.current)));
            void (async () => {
              if (!soundRef.current) { setProgress(fraction); return; }
              const status = await soundRef.current.getStatusAsync();
              if (status.isLoaded) await soundRef.current.setPositionAsync(Math.floor((status.durationMillis || durationMs) * fraction));
            })().catch(() => {});
          }}>
          <View pointerEvents="none" style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          {progress > 0 ? (
            <View style={[styles.progressThumb, { left: `${Math.min(100, progress * 100)}%` }]} />
          ) : null}
          </View>
        </Pressable>
        <Text style={styles.time}>{timeLabel}</Text>
      </View>

      <Pressable
        testID="chat-voice-preview-send"
        accessibilityRole="button"
        accessibilityLabel="Send voice message"
        style={[styles.sendBtn, sending && styles.sendDisabled]}
        onPress={() => {
          if (busy.current) return;
          busy.current = true;
          void (async () => {
            await soundRef.current?.unloadAsync().catch(() => {});
            soundRef.current = null;
            await releaseMusic("voice-preview-send");
            onSend();
          })().finally(() => { busy.current = false; });
        }}
        disabled={sending}
      >
        {sending ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Feather name="send" size={17} color="#fff" />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: T.composerBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
    paddingHorizontal: 10,
    paddingTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  trashBtn: {
    width: 38,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.composerBg,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  progressBlock: { flex: 1, gap: 4, minWidth: 0 },
  progressHit: { height: 26, justifyContent: "center" },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: T.emeraldTrack,
    position: "relative",
    overflow: "visible",
  },
  progressFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
    backgroundColor: T.emerald,
  },
  progressThumb: {
    position: "absolute",
    top: -4,
    marginLeft: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: T.white,
    borderWidth: 2,
    borderColor: T.emerald,
  },
  time: {
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    color: T.emeraldDark,
    fontSize: 12,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { backgroundColor: "#6EE7B7" },
});
