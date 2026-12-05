import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

type Props = {
  visible: boolean;
  durationMs: number;
  locked: boolean;
  /** Live 0..1 levels from microphone metering. */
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
 * Reference-matched recording chrome:
 * trash | live waveform + timer | orange stop
 * + floating "Recording… Slide to cancel" pill
 * + slide-left cancel / slide-up lock
 */
export function VoiceRecordingOverlay({
  visible,
  durationMs,
  locked,
  levels,
  onCancel,
  onStop,
  onLock,
  onSlideCancelProgress,
  bottomInset = 0,
}: Props) {
  const slideX = useRef(new Animated.Value(0)).current;
  const bars = useMemo(() => {
    if (levels.length >= 24) return levels.slice(-28);
    if (levels.length === 0) return Array.from({ length: 28 }, () => 0.15);
    const padded = [...levels];
    while (padded.length < 28) padded.unshift(0.12);
    return padded.slice(-28);
  }, [levels]);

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
            <Feather name="lock" size={14} color={T.orangeDeep} />
          </Pressable>
        ) : (
          <Feather name="lock" size={14} color={T.orange} style={{ marginLeft: 4 }} />
        )}
      </Animated.View>

      <View style={styles.bar} {...pan.panHandlers}>
        <Pressable
          testID="chat-voice-delete"
          accessibilityRole="button"
          accessibilityLabel="Delete recording"
          style={styles.trashBtn}
          onPress={onCancel}
        >
          <Feather name="trash-2" size={18} color={T.danger} />
        </Pressable>

        <View style={styles.waveBlock}>
          <View style={styles.wave}>
            {bars.map((level, i) => (
              <View
                key={i}
                style={[
                  styles.barSeg,
                  {
                    height: Math.max(4, Math.round(4 + level * 22)),
                    opacity: 0.55 + level * 0.45,
                  },
                ]}
              />
            ))}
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
    backgroundColor: T.orangeSoft,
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
  waveBlock: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 4,
  },
  wave: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 28,
    gap: 2,
  },
  barSeg: {
    width: 3,
    borderRadius: 2,
    backgroundColor: T.orange,
  },
  time: {
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    color: T.ink,
    minWidth: 36,
    fontSize: 14,
  },
  stopBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.orange,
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
