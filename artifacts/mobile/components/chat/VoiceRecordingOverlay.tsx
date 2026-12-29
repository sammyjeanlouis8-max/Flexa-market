import { Feather, Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { formatVoiceDuration } from "@/lib/voiceGesture";
import { chatTheme as T } from "./chatTheme";
import { useScreenText } from "@/hooks/useScreenText";

export { VOICE_SLIDE_CANCEL_PX, VOICE_SLIDE_LOCK_PX } from "@/lib/voiceGesture";

const nativeDriver = Platform.OS !== "web";

type Props = {
  visible: boolean;
  durationMs: number;
  locked: boolean;
  paused?: boolean;
  /** Live 0..1 levels from microphone metering. */
  levels: number[];
  onCancel: () => void;
  onStop: () => void;
  onSend?: () => void;
  onLock?: () => void;
  /** Horizontal finger travel while holding (0 or negative). */
  dragX?: Animated.Value;
  bottomInset?: number;
  slideLabel?: string;
};

function Blink({ paused, children }: { paused?: boolean; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (paused) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.15, duration: 550, easing: Easing.inOut(Easing.ease), useNativeDriver: nativeDriver }),
        Animated.timing(opacity, { toValue: 1, duration: 550, easing: Easing.inOut(Easing.ease), useNativeDriver: nativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, paused]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

/**
 * Hold: mic + timer + slide-to-cancel inside the composer row.
 * Locked: live level on top; delete, pause/resume and send below.
 */
export function VoiceRecordingOverlay({
  visible,
  durationMs,
  locked,
  paused = false,
  levels,
  onCancel,
  onStop,
  onSend,
  dragX,
  bottomInset = 0,
  slideLabel = "Slide to cancel",
}: Props) {
  const tr = useScreenText();
  const fallbackX = useRef(new Animated.Value(0)).current;
  const x = dragX ?? fallbackX;
  if (!visible) return null;

  if (!locked) {
    const fade = x.interpolate({ inputRange: [-110, 0], outputRange: [0, 1], extrapolate: "clamp" });
    return (
      <View style={styles.holdWrap} testID="chat-voice-recording" pointerEvents="none">
        <Blink>
          <Ionicons name="mic" size={20} color={T.danger} />
        </Blink>
        <Text style={styles.holdTime} testID="chat-voice-duration">
          {formatVoiceDuration(durationMs)}
        </Text>
        <View style={styles.holdClip}>
          <Animated.View style={[styles.holdSlide, { opacity: fade, transform: [{ translateX: x }] }]}>
            <Feather name="chevron-left" size={16} color={T.muted} />
            <Text style={styles.holdSlideText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {slideLabel}
            </Text>
          </Animated.View>
        </View>
      </View>
    );
  }

  const recent = levels.slice(-12);
  const level = paused || !recent.length ? 0.06 : Math.max(0.08, recent[recent.length - 1]);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]} testID="chat-voice-recording">
      <View style={styles.topRow}>
        <Blink paused={paused}>
          <Ionicons name="mic" size={18} color={paused ? T.muted : T.danger} />
        </Blink>
        <Text style={styles.holdTime} testID="chat-voice-duration">
          {formatVoiceDuration(durationMs)}
        </Text>
        <View style={styles.progressTrack} testID="chat-voice-record-progress">
          <View style={[styles.progressFill, { width: `${Math.round(level * 100)}%` }, paused && styles.progressPaused]} />
        </View>
      </View>
      <View style={styles.bar}>
        <Pressable
          testID="chat-voice-delete"
          accessibilityRole="button"
          accessibilityLabel={tr("Delete recording")}
          style={styles.iconBtn}
          onPress={onCancel}
        >
          <Feather name="trash-2" size={22} color={T.muted} />
        </Pressable>
        <Pressable
          testID="chat-voice-stop"
          accessibilityRole="button"
          accessibilityLabel={paused ? tr("Resume recording") : tr("Pause recording")}
          style={styles.iconBtn}
          onPress={onStop}
        >
          <Ionicons name={paused ? "mic" : "pause-circle-outline"} size={paused ? 24 : 30} color={T.danger} />
        </Pressable>
        <Pressable
          testID="chat-voice-send"
          accessibilityRole="button"
          accessibilityLabel={tr("Send voice message")}
          style={styles.sendBtn}
          onPress={onSend ?? onStop}
        >
          <Ionicons name="send" size={19} color={T.white} style={styles.sendIcon} />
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
    paddingTop: 12,
    gap: 10,
  },
  holdWrap: {
    flex: 1,
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 10,
    overflow: "hidden",
  },
  holdTime: {
    minWidth: 42,
    fontVariant: ["tabular-nums"],
    fontWeight: "500",
    color: T.ink,
    fontSize: 17,
  },
  holdClip: { flex: 1, minWidth: 0, overflow: "hidden", marginRight: 12 },
  holdSlide: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minWidth: 0,
  },
  holdSlideText: { flexShrink: 1, fontSize: 15, color: T.muted },
  topRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 6 },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: T.emeraldTrack,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 2, backgroundColor: T.emerald },
  progressPaused: { opacity: 0.4 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  iconBtn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  sendIcon: { marginLeft: 2 },
});
