import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

type Props = {
  visible: boolean;
  durationMs: number;
  locked: boolean;
  paused: boolean;
  onTogglePause: () => void;
  levels: number[];
  onCancel: () => void;
  onLock: () => void;
};

export function VoiceRecordingOverlay({ visible, durationMs, locked, paused, onTogglePause, levels, onCancel, onLock }: Props) {
  if (!visible) return null;
  const seconds = Math.floor(Math.max(0, durationMs) / 1000);
  const level = !paused && levels.length ? levels[levels.length - 1] : 0;
  return (
    <View style={styles.row} testID="chat-voice-recording">
      <Pressable testID="chat-voice-delete" accessibilityRole="button" accessibilityLabel="Delete recording" onPress={onCancel} style={styles.action}>
        <Feather name="trash-2" size={19} color={T.danger} />
      </Pressable>
      <View style={styles.status}>
        <View style={styles.top}>
          <View style={styles.dot} />
          <Text style={styles.time} testID="chat-voice-duration">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</Text>
          <Text style={styles.hint} numberOfLines={1}>{paused ? "Paused" : locked ? "Recording" : "‹ Slide to cancel"}</Text>
        </View>
        <View style={styles.progressTrack} testID="chat-voice-record-progress">
          <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, level * 100))}%` }]} />
        </View>
      </View>
      <Pressable testID={locked ? "chat-voice-pause" : "chat-voice-lock"} accessibilityRole="button" accessibilityLabel={locked ? (paused ? "Resume recording" : "Pause recording") : "Lock recording"} onPress={locked ? onTogglePause : onLock} style={styles.action}>
        <Feather name={locked ? (paused ? "mic" : "pause") : "lock"} size={17} color={T.emerald} />
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row", alignItems: "center", minHeight: 48, gap: 5 },
  action: { width: 38, height: 44, justifyContent: "center", alignItems: "center" },
  status: { flex: 1, minWidth: 0, gap: 6 },
  top: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: T.danger },
  time: { fontSize: 13, fontWeight: "700", color: T.ink, fontVariant: ["tabular-nums"] },
  hint: { flex: 1, fontSize: 11, color: T.muted },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: T.emeraldTrack, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: T.emerald, borderRadius: 2 },
});
