import { Audio } from "expo-av";
import { Feather, Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { formatVoiceDuration as formatDuration } from "@/lib/voiceGesture";
import { chatTheme as T } from "./chatTheme";
import {
  applyMusicAudioSession,
  pauseForInterruption,
  resumeAfterInterruption,
} from "@/lib/musicPlayer";
import { useScreenText } from "@/hooks/useScreenText";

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
  const tr = useScreenText();
  const soundRef = useRef<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [finished, setFinished] = useState(false);

  const releaseMusic = async (reason: string) => {
    try {
      await applyMusicAudioSession();
      await resumeAfterInterruption(reason);
    } catch {
      /* optional */
    }
  };

  useEffect(() => {
    return () => {
      void soundRef.current?.unloadAsync().catch(() => {});
      soundRef.current = null;
      void releaseMusic("voice-preview-unmount");
    };
  }, []);

  const togglePreview = async () => {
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
        { shouldPlay: true, progressUpdateIntervalMillis: 100 },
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
      soundRef.current = sound;
      setPlaying(true);
      setFinished(false);
    } catch {
      setPlaying(false);
      await releaseMusic("voice-preview-error");
    }
  };

  const elapsedMs = Math.round(progress * (durationMs || 0));
  const timeLabel = formatDuration(playing || progress > 0.001 ? elapsedMs : durationMs);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]} testID="chat-voice-preview">
      <View style={styles.player}>
        <Pressable
          hitSlop={8}
          testID="chat-voice-preview-play"
          accessibilityRole="button"
          accessibilityLabel={playing ? tr("Pause preview") : tr("Play preview")}
          style={styles.playBtn}
          onPress={() => void togglePreview()}
          disabled={sending}
        >
          <Ionicons name={playing ? "pause" : "play"} size={16} color={T.emerald} />
        </Pressable>
        <View style={styles.progressTrack} testID="chat-voice-preview-progress">
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          <View style={[styles.progressThumb, { left: `${Math.min(100, progress * 100)}%` }]} />
        </View>
        <Text style={styles.time}>{timeLabel}</Text>
      </View>
      <View style={styles.bar}>
        <Pressable
          testID="chat-voice-preview-delete"
          accessibilityRole="button"
          accessibilityLabel={tr("Delete recording")}
          style={styles.trashBtn}
          onPress={() => {
            void (async () => {
              try {
                await soundRef.current?.stopAsync();
                await soundRef.current?.unloadAsync();
              } catch { /* */ }
              soundRef.current = null;
              setPlaying(false);
              await releaseMusic("voice-preview-delete");
              onDelete();
            })();
          }}
  disabled={sending}
        >
          <Feather name="trash-2" size={22} color={T.muted} />
        </Pressable>
        <Pressable
          testID="chat-voice-preview-send"
          accessibilityRole="button"
          accessibilityLabel={tr("Send voice message")}
          style={[styles.sendBtn, sending && styles.sendDisabled]}
          onPress={onSend}
          disabled={sending}
        >
          {sending ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Ionicons name="send" size={19} color="#fff" style={styles.sendIcon} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: T.composerBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 10,
  },
  player: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: T.emeraldSoft,
  },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  trashBtn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  playBtn: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  progressTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: T.emeraldTrack, position: "relative", overflow: "visible" },
  progressFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: T.emerald },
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
  time: { fontVariant: ["tabular-nums"], fontWeight: "600", color: T.emeraldDark, fontSize: 13, minWidth: 34, textAlign: "right" },
  sendBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: T.orange, alignItems: "center", justifyContent: "center" },
  sendIcon: { marginLeft: 2 },
  sendDisabled: { backgroundColor: "#FDBA74" },
});
