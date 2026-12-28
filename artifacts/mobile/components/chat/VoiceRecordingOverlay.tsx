import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

/** Soft ceiling for recording progress UI when no hard max is enforced. */
export const VOICE_RECORD_SOFT_MAX_MS = 120_000;

type Props = {
  visible: boolean;
  durationMs: number;
  locked: boolean;
  /** Live 0..1 levels from microphone metering (unused visually — kept for API compat). */
  levels: number[];
  onCancel: () => void;
  onStop: () => void;
  onLock: () => void;
  onSlideCancelProgress?: (p: number) => void;
  bottomInset?: number;
};

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/**
 * Recording chrome: trash | linear progress + timer | emerald stop
 * (no waveform bars).
 */
export function VoiceRecordingOverlay({
  visible,
  durationMs,
  locked,
  levels: _levels,
  onCancel,
  onStop,
  onLock,
  onSlideCancelProgress,
  bottomInset = 0,
}: Props) {
  const slideX = useRef(new Animated.Value(0)).current;
  const frac = Math.max(0, Math.min(1, durationMs / VOICE_RECORD_SOFT_MAX_MS));

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => visible && !locked,
        onMoveShouldSetPanResponder: (_, g) =>
          visible && !locked && (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6),
        onPanResponderMove: (_, g) => {
          const dx = Math.min(0, g.dx);
          slideX.setValue(dx);
          onSlideCancelProgress?.(Math.min(1, Math.abs(dx) / 96));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx < -90) {
            onCancel();
          } else if (g.dy < -70) {
            onLock();
          }
          Animated.spring(slideX, { toValue: 0, useNativeDriver: true }).start();
          onSlideCancelProgress?.(0);
        },
      }),
    [visible, locked, onCancel, onLock, onSlideCancelProgress, slideX],
  );

  useEffect(() => {
    if (!visible) slideX.setValue(0);
  }, [visible, slideX]);

  if (!visible) return null;

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}
      testID="chat-voice-recording"
    >
      <Animated.View style={[styles.pill, { transform: [{ translateX: slideX }] }]}>
        <View style={styles.pillDot} />
        <Text style={styles.pillText} numberOfLines={1}>
          {locked ? "Recording… Locked" : "Recording… Slide to cancel ‹"}
        </Text>
        {!locked ? (
          <Pressable
            testID="chat-voice-lock"
            accessibilityRole="button"
            accessibilityLabel="Lock recording for hands-free"
            hitSlop={8}
            onPress={onLock}
            style={styles.lockBtn}
          >
            <Feather name="lock" size={14} color={T.emerald} />
          </Pressable>
        ) : (
          <Feather name="lock" size={14} color={T.emerald} style={{ marginLeft: 4 }} />
        )}
      </Animated.View>

      <View style={styles.bar} {...pan.panHandlers}>
        <Pressable
          hitSlop={3}
          testID="chat-voice-delete"
          accessibilityRole="button"
          accessibilityLabel="Delete recording"
          style={styles.trashBtn}
          onPress={onCancel}
        >
          <Feather name="trash-2" size={18} color={T.danger} />
        </Pressable>

        <View style={styles.progressBlock}>
          <View style={styles.progressTrack} testID="chat-voice-record-progress">
            <View style={[styles.progressFill, { width: `${frac * 100}%` }]} />
          </View>
          <Text style={styles.time} testID="chat-voice-duration">
            {formatDuration(durationMs)}
          </Text>
        </View>

        <Pressable
          testID="chat-voice-stop"
          accessibilityRole="button"
          accessibilityLabel="Stop recording"
          style={styles.stopBtn}
          onPress={onStop}
        >
          <View style={styles.stopSquare} />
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
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 8,
  },
  pill: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: T.emeraldSoft,
    maxWidth: "92%",
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: T.danger,
  },
  pillText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
    color: T.ink,
  },
  lockBtn: { padding: 2 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 4,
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
  progressBlock: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 42,
    paddingHorizontal: 4,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: T.emeraldTrack,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: T.emerald,
  },
  time: {
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    color: T.emeraldDark,
    minWidth: 36,
    fontSize: 14,
  },
  stopBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  stopSquare: {
    width: 14,
    height: 14,
    borderRadius: 2,
    backgroundColor: T.white,
  },
});
