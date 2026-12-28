import { Image } from "expo-image";
import React from "react";
import { StyleSheet, View } from "react-native";
import { chatTheme as T } from "./chatTheme";

/**
 * Light cream plane + low-opacity marketplace chat texture.
 * Never uses a black chat background.
 */
export function ChatBackground() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: T.cream }]} />
      <Image
        source={require("../../assets/chat/chat-bg.png")}
        style={styles.pattern}
        contentFit="cover"
      />
      <View style={[StyleSheet.absoluteFill, styles.wash]} />
    </View>
  );
}

const styles = StyleSheet.create({
  pattern: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.08,
  },
  wash: {
    backgroundColor: "rgba(255,248,241,0.55)",
  },
});
