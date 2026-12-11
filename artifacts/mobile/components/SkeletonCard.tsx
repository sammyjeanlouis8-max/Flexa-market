import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, StyleSheet, View } from "react-native";

const CARD_WIDTH = (Dimensions.get("window").width - 12 * 3) / 2;

export function SkeletonCard({ width }: { width?: number }) {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 800, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return (
    <Animated.View style={[styles.card, { opacity, width: width ?? CARD_WIDTH }]}>
      <View style={styles.imageArea} />
      <View style={styles.info}>
        <View style={[styles.line, { width: "50%" }]} />
        <View style={[styles.line, { width: "80%" }]} />
        <View style={[styles.line, { width: "60%" }]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: "#FFFFFF",
  },
  imageArea: { width: "100%", height: CARD_WIDTH, backgroundColor: "#E2E8F0" },
  info: { padding: 10, gap: 8 },
  line: { height: 12, borderRadius: 6, backgroundColor: "#E2E8F0" },
});
