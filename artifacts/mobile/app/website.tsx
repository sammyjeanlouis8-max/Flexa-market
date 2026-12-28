import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";

/** Store-safe: shopping stays native — no browser steer to web wallet. */
export default function WebsiteScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  return (
    <View style={styles.root}>
      <AppHeader
        title={t("website_title") || t("website_cta") || "Browse in the native app"}
        showBrand={false}
        showBack
        showMenu={false}
      />
      <View style={styles.body}>
        <Text style={styles.copy}>
          {t("website_body") ||
            "Marketplace navigation is fully native. Open Home to shop — same Flexa Market experience, without leaving the app."}
        </Text>
        <Pressable
          testID="auto-website-62b204d1"
          style={styles.btn}
          onPress={() => router.replace("/(tabs)")}
        >
          <Text style={styles.btnText}>{t("website_cta") || "Go to Home"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  body: { padding: 20, gap: 16 },
  copy: { fontSize: 15, lineHeight: 22, color: "#475569" },
  btn: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: "#FFFFFF", fontWeight: "800" },
});