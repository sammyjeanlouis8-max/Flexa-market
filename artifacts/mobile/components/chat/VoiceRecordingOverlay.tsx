import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

/** Soft ceiling for recording progress UI when no hard max is enforced. */
export const VOICE_RECORD_SOFT_MAX_MS = 120_000;
export const VOICE_SLIDE_CANCEL_PX = 88;
export const VOICE_SLIDE_LOCK_PX = 64;

type Props = {
  visible: boolean;
  durationMs: number;
  locked: boolean;
  paused?: boolean;
  /** Live 0..1 levels from microphone metering (unused visually — kept for API compat). */
  levels: number[];
  onCancel: () => void;
  onStop: () => void;
  onSend?: () => void;
  onLock: () => void;
  onSlideCancelProgress?: (p: number) => void;
  bottomInset?: number;
  slideLabel?: string;
  lockedLabel?: string;
};

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/**
 * WhatsApp-style recording chrome.
 * Hold (unlocked): timer + slide-to-cancel. Composer keeps the mic.
 * Locked: trash | timer + progress | pause | send.
 */
export function VoiceRecordingOverlay({
  visible,
  durationMs,
  locked,
  paused = false,
  levels: _levels,
  onCancel,
  onStop,
  onSend,
  onLock,
  onSlideCancelProgress,
  bottomInset = 0,
  slideLabel = "Slide to cancel",
  lockedLabel = "Recording locked",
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
          onSlideCancelProgress?.(Math.min(1, Math.abs(dx) / VOICE_SLIDE_CANCEL_PX));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx < -VOICE_SLIDE_CANCEL_PX) {
            onCancel();
          } else if (g.dy < -VOICE_SLIDE_LOCK_PX) {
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

  if (!locked) {
    return (
      <Animated.View
        style={[styles.holdWrap, { paddingBottom: bottomInset, transform: [{ translateX: slideX }] }]}
        testID="chat-voice-recording"
        {...pan.panHandlers}
      >
        <View style={styles.holdDot} />
        <Text style={styles.holdTime} testID="chat-voice-duration">
          {formatDuration(durationMs)}
        </Text>
        <View style={styles.holdSlide} testID="chat-voice-record-progress">
          <Feather name="chevron-left" size={16} color={T.muted} />
          <Text style={styles.holdSlideText} numberOfLines={1}>
            {slideLabel}
          </Text>
        </View>
        <Pressable
          testID="chat-voice-lock"
          accessibilityRole="button"
          accessibilityLabel="Lock recording for hands-free"
          hitSlop={8}
          onPress={onLock}
          style={styles.lockChip}
        >
          <Feather name="lock" size={14} color={T.emerald} />
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}
      testID="chat-voice-recording"
    >
      <View style={styles.lockedHint}>
        <Feather name="lock" size={13} color={T.emerald} />
        <Text style={styles.lockedHintText}>{lockedLabel}</Text>
      </View>
      <View style={styles.bar}>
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
          accessibilityLabel={paused ? "Resume recording" : "Pause recording"}
          style={styles.pauseBtn}
          onPress={onStop}
        >
          <Feather name={paused ? "play" : "pause"} size={16} color={T.emerald} />
        </Pressable>

        <Pressable
          testID="chat-voice-send"
          accessibilityRole="button"
          accessibilityLabel="Send voice message"
          style={styles.sendBtn}
          onPress={onSend ?? onStop}
        >
          <Feather name="send" size={17} color={T.white} />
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
  holdWrap: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 4,
  },
  holdDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: T.danger,
  },
  holdTime: {
    minWidth: 40,
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    color: T.ink,
    fontSize: 16,
  },
  holdSlide: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minWidth: 0,
  },
  holdSlideText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: "600",
    color: T.muted,
  },
  lockChip: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.emeraldSoft,
  },
  lockedHint: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: T.emeraldSoft,
  },
  lockedHintText: {
    fontSize: 12,
    fontWeight: "700",
    color: T.emeraldDark,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 4,
  },
  trashBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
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
  pauseBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: T.emeraldTrack,
    backgroundColor: T.emeraldSoft,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
});
