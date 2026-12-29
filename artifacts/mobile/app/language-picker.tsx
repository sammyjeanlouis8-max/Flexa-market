/**
 * Native language picker — local LanguageContext + PATCH /api/auth/language when signed in.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGES, useLanguage, type Lang } from "@/context/LanguageContext";
import { patchPreferredLanguage } from "@/lib/profileApi";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function LanguagePickerScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, refreshUser } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [busy, setBusy] = useState<string | null>(null);

  const onSelect = async (code: Lang) => {
    setBusy(code);
    try {
      await setLang(code);
      if (token) {
        await patchPreferredLanguage(code, { token });
        await refreshUser();
      }
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch {
      /* local language still applied */
    } finally {
      setBusy(null);
    }
  };

  const current = LANGUAGES.find((l) => l.code === lang);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} hitSlop={4} testID="auto-language-picker-62ef9fd6"
          style={styles.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
        >
          <Feather name="arrow-left" size={20} color={FOREST_DARK} />
        </Pressable>
        <Text style={styles.screenTitle}>{t("languagesTitle") || "Languages"}</Text>
        <View style={{ width: 40 }} />
      </View>

      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={styles.heroEyebrow}>{t("languagesTitle") || "Languages"}</Text>
        <Text style={styles.heroTitle}>{t("selectLanguage") || "Select your language"}</Text>
        {current ? (
          <View style={styles.heroPill}>
            <Text style={styles.heroPillFlag}>{current.flag}</Text>
            <Text style={styles.heroPillText}>{current.native}</Text>
          </View>
        ) : null}
      </LinearGradient>

      <FlatList
        data={LANGUAGES}
        keyExtractor={(item) => item.code}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
        renderItem={({ item }) => {
          const selected = lang === item.code;
          return (
            <Pressable
              testID="auto-language-picker-b9643ac8"
              style={[styles.row, selected && styles.rowSelected]}
              onPress={() => void onSelect(item.code)}
            >
              <View style={[styles.flagTile, selected && styles.flagTileSelected]}>
                <Text style={styles.flag}>{item.flag}</Text>
              </View>
              <View style={styles.meta}>
                <Text style={[styles.native, selected && styles.nativeSelected]}>{item.native}</Text>
                <Text style={styles.label}>{item.label}</Text>
              </View>
              {busy === item.code ? (
                <ActivityIndicator color={ORANGE} />
              ) : selected ? (
                <View style={styles.checkTile}>
                  <Feather name="check" size={16} color="#FFFFFF" />
                </View>
              ) : (
                <Feather name="chevron-right" size={18} color="#CBD5E1" />
              )}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  screenTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 16, fontWeight: "700", color: MINT, lineHeight: 22 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillFlag: { fontSize: 16 },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 8,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowSelected: {
    borderColor: FOREST,
    backgroundColor: MINT,
  },
  flagTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  flagTileSelected: {
    backgroundColor: "#FFFFFF",
    borderColor: "#A7F3D0",
  },
  flag: { fontSize: 22 },
  meta: { flex: 1 },
  native: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  nativeSelected: { color: FOREST_DARK },
  label: { fontSize: 12, color: "#94A3B8", marginTop: 2 },
  checkTile: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
  },
});