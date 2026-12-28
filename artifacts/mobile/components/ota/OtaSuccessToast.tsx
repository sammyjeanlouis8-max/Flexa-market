import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";

type Props = {
  visible: boolean;
  onHidden?: () => void;
};

export function OtaSuccessToast({ visible, onHidden }: Props) {
  const { t } = useLanguage();
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    if (!visible) return;
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 8, duration: 220, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) onHidden?.();
      });
    }, 2600);
    return () => clearTimeout(timer);
  }, [visible, opacity, translateY, onHidden]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        {
          bottom: Math.max(24, insets.bottom + 16),
          backgroundColor: isDark ? "#1E293B" : colors.flexaGreen,
          opacity,
          transform: [{ translateY }],
        },
      ]}
      testID="ota-success-toast"
    >
      <Text style={styles.text}>{t("ota_upToDate") || "Flexa Market is up to date."}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    alignSelf: "center",
    left: 24,
    right: 24,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    zIndex: 100,
    elevation: 8,
  },
  text: {
    color: "#FFFFFF",
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
  },
});
