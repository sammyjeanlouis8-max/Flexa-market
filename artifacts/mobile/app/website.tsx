import * as WebBrowser from "expo-web-browser";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";

/** Store-safe: open public website in system browser — not an in-app WebView shell. */
export default function WebsiteScreen() {
  const { t } = useLanguage();
  return (
    <View style={styles.root}>
      <AppHeader title={t("website_cta") || "Flexa Market Web"} showBrand={false} showBack showMenu={false} />
      <View style={styles.body}>
        <Text style={styles.copy}>
          {t("website_body") ||
            "The native app is the primary experience. Open the public website in your browser if you need a desktop page."}
        </Text>
        <Pressable testID="auto-website-62b204d1"
          style={styles.btn}
          onPress={() => void WebBrowser.openBrowserAsync("https://flexamarket.com")}
        >
          <Text style={styles.btnText}>{t("website_open") || "Open flexamarket.com"}</Text>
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
