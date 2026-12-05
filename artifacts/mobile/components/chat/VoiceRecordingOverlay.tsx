import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

type Props = {
  visible: boolean;
  durationMs: number;
  locked: boolean;
  onCancel: () => void;
  onLock: () => void;
  onSlideCancelProgress?: (p: number) => void;
};

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** In-composer recording chrome: duration, fake waveform, slide-to-cancel, lock. */
export function VoiceRecordingOverlay({
  visible,
  durationMs,
  locked,
  onCancel,
  onLock,
  onSlideCancelProgress,
}: Props) {
  const bars = useMemo(() => Array.from({ length: 18 }, (_, i) => 6 + ((i * 7) % 14)), []);
  const slideX = useRef(new Animated.Value(0)).current;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => visible && !locked,
        onMoveShouldSetPanResponder: (_, g) => visible && !locked && Math.abs(g.dx) > 4,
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
    <View style={styles.bar} {...pan.panHandlers}>
      <PressableHit onPress={onCancel} label="Cancel recording">
        <Feather name="trash-2" size={18} color={T.danger} />
      </PressableHit>
      <View style={styles.wave}>
        {bars.map((h, i) => (
          <View
            key={i}
            style={[
              styles.barSeg,
              {
                height: h + (Math.floor(durationMs / 180) + i) % 8,
                opacity: 0.55 + (i % 3) * 0.15,
              },
            ]}
          />
        ))}
      </View>
      <Text style={styles.time}>{formatDuration(durationMs)}</Text>
      <Animated.Text style={[styles.hint, { transform: [{ translateX: slideX }] }]}>
        {locked ? "Locked · tap mic to send" : "‹ Slide to cancel"}
      </Animated.Text>
      {!locked ? (
        <PressableHit onPress={onLock} label="Lock recording">
          <Feather name="lock" size={16} color={T.muted} />
        </PressableHit>
      ) : (
        <Feather name="lock" size={16} color={T.orange} />
      )}
    </View>
  );
}

function PressableHit({
  children,
  onPress,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
}) {
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      onStartShouldSetResponder={() => true}
      onResponderRelease={onPress}
      style={styles.hit}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: T.creamDeep,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  hit: { padding: 4 },
  wave: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 22, flexShrink: 1 },
  barSeg: { width: 3, borderRadius: 2, backgroundColor: T.orange },
  time: { fontVariant: ["tabular-nums"], fontWeight: "800", color: T.ink, minWidth: 40 },
  hint: { flex: 1, color: T.muted, fontSize: 12, fontWeight: "600" },
});
