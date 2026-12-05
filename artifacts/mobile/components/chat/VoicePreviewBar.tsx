import { Audio } from "expo-av";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

type Props = {
  uri: string;
  durationMs: number;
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

/** Preview recorded audio before upload — play/pause, delete, send. */
export function VoicePreviewBar({
  uri,
  durationMs,
  levels,
  sending,
  onDelete,
  onSend,
  bottomInset = 0,
}: Props) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const bars = useMemo(() => {
    if (levels.length >= 24) {
      const step = Math.max(1, Math.floor(levels.length / 28));
      return Array.from({ length: 28 }, (_, i) => levels[Math.min(levels.length - 1, i * step)] ?? 0.2);
    }
    return Array.from({ length: 28 }, (_, i) => levels[i % Math.max(1, levels.length)] ?? 0.25);
  }, [levels]);

  useEffect(() => {
    return () => {
      void soundRef.current?.unloadAsync().catch(() => {});
      soundRef.current = null;
    };
  }, []);

  const togglePreview = async () => {
    try {
      if (soundRef.current) {
        const st = await soundRef.current.getStatusAsync();
        if (st.isLoaded && st.isPlaying) {
          await soundRef.current.pauseAsync();
          setPlaying(false);
          return;
        }
        if (st.isLoaded) {
          if ((st.positionMillis || 0) >= (st.durationMillis || durationMs) - 40) {
            await soundRef.current.setPositionAsync(0);
          }
          await soundRef.current.playAsync();
          setPlaying(true);
          return;
        }
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true },
        (status) => {
          if (!status.isLoaded) return;
          const dur = status.durationMillis || durationMs || 1;
          setProgress(Math.min(1, (status.positionMillis || 0) / dur));
          if (status.didJustFinish) {
            setPlaying(false);
            setProgress(0);
          }
        },
      );
      soundRef.current = sound;
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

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
        onPress={onDelete}
        disabled={sending}
      >
        <Feather name="trash-2" size={18} color={T.danger} />
      </Pressable>

      <Pressable
        testID="chat-voice-preview-play"
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause preview" : "Play preview"}
        style={styles.playBtn}
        onPress={() => void togglePreview()}
        disabled={sending}
      >
        <Feather name={playing ? "pause" : "play"} size={16} color={T.orange} />
      </Pressable>

      <View style={styles.waveBlock}>
        <View style={styles.wave}>
          {bars.map((level, i) => {
            const filled = i / bars.length <= progress;
            return (
              <View
                key={i}
                style={[
                  styles.barSeg,
                  {
                    height: Math.max(4, Math.round(4 + level * 22)),
                    backgroundColor: filled ? T.orangeDeep : T.orange,
                    opacity: filled ? 1 : 0.45,
                  },
                ]}
              />
            );
          })}
        </View>
        <Text style={styles.time}>{formatDuration(durationMs)}</Text>
      </View>

      <Pressable
        testID="chat-voice-preview-send"
        accessibilityRole="button"
        accessibilityLabel="Send voice message"
        style={[styles.sendBtn, sending && styles.sendDisabled]}
        onPress={onSend}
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
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: T.white,
    borderWidth: 1.5,
    borderColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  waveBlock: { flex: 1, gap: 2 },
  wave: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 28,
    gap: 2,
  },
  barSeg: { width: 3, borderRadius: 2 },
  time: {
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    color: T.muted,
    fontSize: 12,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { backgroundColor: "#FDBA74" },
});
