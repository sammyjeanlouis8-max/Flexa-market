/**
 * Circular vinyl artwork for Flexa Music (full / mini / floating).
 * Uses RN Animated (OTA-safe) — no new native deps. Rotation is native-driven.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { musicTheme } from "@/lib/musicTheme";

/** ~20s per full revolution while playing. */
export const VINYL_REV_MS = 20_000;

/** Floating minimized vinyl diameter (dp). */
export const FLOATING_VINYL_SIZE = 60;

type Props = {
  uri?: string | null;
  size: number;
  /** Rotate only while true (playing, not buffering). */
  spinning: boolean;
  /** Suspend animation when off-screen / unmounted chrome. */
  visible?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function VinylDisc({
  uri,
  size,
  spinning,
  visible = true,
  style,
  testID,
}: Props) {
  const spin = useRef(new Animated.Value(0)).current;
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);
  const angleRef = useRef(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setReduceMotion(!!v);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.(
      "reduceMotionChanged",
      (v: boolean) => setReduceMotion(!!v),
    );
    return () => {
      alive = false;
      if (sub && typeof (sub as { remove?: () => void }).remove === "function") {
        (sub as { remove: () => void }).remove();
      }
    };
  }, []);

  useEffect(() => {
    const id = spin.addListener(({ value }) => {
      angleRef.current = value;
    });
    return () => spin.removeListener(id);
  }, [spin]);

  useEffect(() => {
    loopRef.current?.stop();
    loopRef.current = null;

    const shouldSpin = spinning && visible && !reduceMotion;
    if (!shouldSpin) {
      // Freeze at current angle — resume from here later.
      spin.stopAnimation((v) => {
        angleRef.current = typeof v === "number" ? v : angleRef.current;
        spin.setValue(angleRef.current);
      });
      return;
    }

    // Continue from previous angle (1.0 === one full revolution).
    const runLoop = () => {
      const from = angleRef.current;
      spin.setValue(from);
      loopRef.current = Animated.timing(spin, {
        toValue: from + 1,
        duration: VINYL_REV_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      });
      loopRef.current.start(({ finished }) => {
        if (!finished) return;
        angleRef.current = from + 1;
        if (spinning && visible && !reduceMotion) runLoop();
      });
    };
    runLoop();

    return () => {
      loopRef.current?.stop();
      loopRef.current = null;
    };
  }, [spinning, visible, reduceMotion, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
    extrapolate: "extend",
  });

  const label = size * 0.42;
  const spindle = Math.max(8, size * 0.08);
  const grooveBorder = Math.max(1, size * 0.012);

  return (
    <Animated.View
      testID={testID}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          transform: [{ rotate }],
        },
        style,
      ]}
    >
      <View
        style={[
          styles.disc,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
      >
        {/* Outer vinyl ring */}
        <View
          style={[
            styles.ring,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: Math.max(3, size * 0.045),
            },
          ]}
        />
        {/* Grooves */}
        {[0.82, 0.7, 0.58].map((scale) => (
          <View
            key={scale}
            pointerEvents="none"
            style={[
              styles.groove,
              {
                width: size * scale,
                height: size * scale,
                borderRadius: (size * scale) / 2,
                borderWidth: grooveBorder,
                left: (size * (1 - scale)) / 2,
                top: (size * (1 - scale)) / 2,
              },
            ]}
          />
        ))}
        {/* Artwork label */}
        <View
          style={[
            styles.label,
            {
              width: label,
              height: label,
              borderRadius: label / 2,
              left: (size - label) / 2,
              top: (size - label) / 2,
            },
          ]}
        >
          {uri ? (
            <Image source={{ uri }} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={[styles.cover, styles.coverFb]}>
              <Feather name="music" size={Math.max(12, size * 0.14)} color={musicTheme.muted} />
            </View>
          )}
        </View>
        {/* Spindle */}
        <View
          pointerEvents="none"
          style={[
            styles.spindle,
            {
              width: spindle,
              height: spindle,
              borderRadius: spindle / 2,
              left: (size - spindle) / 2,
              top: (size - spindle) / 2,
            },
          ]}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  disc: {
    backgroundColor: "#0A0A0A",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  ring: {
    position: "absolute",
    borderColor: "#1A1A1A",
    backgroundColor: "transparent",
  },
  groove: {
    position: "absolute",
    borderColor: "rgba(255,255,255,0.07)",
    backgroundColor: "transparent",
  },
  label: {
    position: "absolute",
    overflow: "hidden",
    backgroundColor: musicTheme.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.15)",
  },
  cover: { width: "100%", height: "100%" },
  coverFb: { alignItems: "center", justifyContent: "center" },
  spindle: {
    position: "absolute",
    backgroundColor: "#D4D4D4",
    borderWidth: 1,
    borderColor: "#737373",
    zIndex: 3,
  },
});
