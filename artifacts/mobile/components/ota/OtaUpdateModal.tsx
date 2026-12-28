/**
 * Premium Flexa Market OTA prompt — replaces system Alert.
 */
import { Image } from "expo-image";
import React, { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";

export type OtaModalPhase = "ready" | "preparing" | "error";

type Props = {
  visible: boolean;
  phase: OtaModalPhase;
  releaseNotes?: string | null;
  errorMessage?: string | null;
  applying: boolean;
  onUpdateNow: () => void;
  onNotNow: () => void;
  onDismissError?: () => void;
};

export function OtaUpdateModal({
  visible,
  phase,
  releaseNotes,
  errorMessage,
  applying,
  onUpdateNow,
  onNotNow,
  onDismissError,
}: Props) {
  const { t } = useLanguage();
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }),
      ]).start();
    } else {
      opacity.setValue(0);
      scale.setValue(0.94);
    }
  }, [visible, opacity, scale]);

  const palette = isDark ? colors.dark : colors.light;
  const cardMax = Math.min(400, width - 40);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {
        if (phase === "error") onDismissError?.();
        else if (!applying) onNotNow();
      }}
    >
      <View style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <Animated.View style={[styles.backdrop, { opacity }]} />
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              maxWidth: cardMax,
              transform: [{ scale }],
              opacity,
              borderColor: isDark ? "rgba(148,163,184,0.25)" : "rgba(15,108,67,0.12)",
            },
          ]}
          testID="ota-update-modal"
        >
          <View style={styles.logoWrap}>
            <Image
              source={require("../../assets/images/icon.png")}
              style={styles.logo}
              contentFit="cover"
              accessibilityLabel="Flexa Market"
            />
          </View>

          <Text style={[styles.title, { color: palette.foreground }]} testID="ota-update-title">
            {phase === "error"
              ? t("ota_updateFailedTitle") || "Update could not be applied"
              : t("ota_updateAvailableTitle") || "New update available"}
          </Text>

          <Text style={[styles.body, { color: palette.mutedForeground }]}>
            {phase === "preparing"
              ? t("ota_preparing") || "Preparing your update…"
              : phase === "error"
                ? errorMessage || t("ota_updateFailedBody") || "Please try again when you have a stable connection."
                : t("ota_updateAvailableBody") || "A new Flexa Market update is ready to install."}
          </Text>

          {phase === "ready" && releaseNotes ? (
            <View style={[styles.notesBox, { backgroundColor: isDark ? "#0F172A" : "#F3FAF6" }]}>
              <Text style={[styles.notesLabel, { color: colors.flexaGreen }]}>
                {t("ota_whatsNew") || "What's new"}
              </Text>
              <Text style={[styles.notesText, { color: palette.foreground }]}>{releaseNotes}</Text>
            </View>
          ) : null}

          {phase === "preparing" ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.flexaGreen} size="large" />
            </View>
          ) : null}

          {phase === "ready" ? (
            <View style={styles.actions}>
              <Pressable
                testID="ota-update-now"
                accessibilityRole="button"
                disabled={applying}
                onPress={onUpdateNow}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: colors.flexaGreen, opacity: pressed || applying ? 0.85 : 1 },
                ]}
              >
                <Text style={styles.primaryText}>{t("ota_updateNow") || "Update now"}</Text>
              </Pressable>
              <Pressable
                testID="ota-not-now"
                accessibilityRole="button"
                disabled={applying}
                onPress={onNotNow}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  {
                    borderColor: isDark ? "rgba(148,163,184,0.35)" : "rgba(15,108,67,0.28)",
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[styles.secondaryText, { color: palette.foreground }]}>
                  {t("ota_notNow") || "Not now"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {phase === "error" ? (
            <View style={styles.actions}>
              <Pressable
                testID="ota-error-retry"
                accessibilityRole="button"
                onPress={onUpdateNow}
                style={[styles.primaryBtn, { backgroundColor: colors.flexaGreen }]}
              >
                <Text style={styles.primaryText}>{t("ota_tryAgain") || "Try again"}</Text>
              </Pressable>
              <Pressable
                testID="ota-error-dismiss"
                accessibilityRole="button"
                onPress={onDismissError || onNotNow}
                style={[
                  styles.secondaryBtn,
                  { borderColor: isDark ? "rgba(148,163,184,0.35)" : "rgba(15,108,67,0.28)" },
                ]}
              >
                <Text style={[styles.secondaryText, { color: palette.foreground }]}>
                  {t("ota_notNow") || "Not now"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Text style={[styles.footer, { color: palette.mutedForeground }]}>Flexa Market</Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
  },
  card: {
    width: "100%",
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: "center",
    zIndex: 2,
  },
  logoWrap: {
    width: 64,
    height: 64,
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 14,
    backgroundColor: colors.flexaGreen,
  },
  logo: { width: "100%", height: "100%" },
  title: {
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: 0.2,
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  notesBox: {
    width: "100%",
    marginTop: 14,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  notesLabel: { fontSize: 11, fontWeight: "800", marginBottom: 4, textTransform: "uppercase" },
  notesText: { fontSize: 13, lineHeight: 18 },
  loadingRow: { marginTop: 20, marginBottom: 8 },
  actions: { width: "100%", gap: 10, marginTop: 18 },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderWidth: 1.5,
    backgroundColor: "transparent",
  },
  secondaryText: { fontSize: 15, fontWeight: "700" },
  footer: { marginTop: 14, fontSize: 12, fontWeight: "700" },
});
