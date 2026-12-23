/**
 * Privacy settings — links to policies + basic controls.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fillI18n } from "@/lib/i18nLabel";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

const LINKS = [
  { titleKey: "settings_privacyPolicy", href: "/legal/privacy", icon: "file-text" as const },
  { titleKey: "settings_termsOfService", href: "/legal/terms", icon: "book" as const },
  { titleKey: "auth_eula", href: "/legal/eula", icon: "layers" as const },
  { titleKey: "settings_cookiePolicy", href: "/legal/cookies", icon: "cpu" as const },
  { titleKey: "settings_dataDeletion", href: "/legal/data-deletion", icon: "database" as const },
  { titleKey: "settings_delete", href: "/delete-account", icon: "trash-2" as const, destructive: true },
];

export default function SettingsPrivacyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const { t } = useLanguage();

  const docCount = useMemo(() => LINKS.filter((l) => !l.destructive).length, []);

  useEffect(() => {
    if (!authLoading && !token) router.replace("/auth/login");
  }, [authLoading, token, router]);

  return (
    <View style={styles.root}>
      <AppHeader title={t("settings_privacy")} showBack showCart={false} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("settings_privacyHeroEyebrow")}</Text>
          <Text style={styles.heroTitle}>
            {t("settings_privacyHero")}
          </Text>
          <View style={styles.heroPill}>
            <Feather name="shield" size={13} color={FOREST_DARK} />
            <Text style={styles.heroPillText}>{fillI18n(t("settings_privacyDocs"), { count: docCount })}</Text>
          </View>
        </LinearGradient>

        {LINKS.map((l) => (
          <Pressable
            testID="auto-privacy-d27d065b"
            key={l.href}
            style={[styles.row, l.destructive && styles.rowDestructive]}
            onPress={() => router.push(l.href as any)}
          >
            <View style={[styles.iconTile, l.destructive && styles.iconTileDestructive]}>
              <Feather name={l.icon} size={18} color={l.destructive ? "#DC2626" : FOREST_DARK} />
            </View>
            <Text style={[styles.title, l.destructive && styles.titleDestructive]}>{t(l.titleKey)}</Text>
            <Feather name="chevron-right" size={18} color="#94A3B8" />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  scroll: { padding: 16 },
  hero: {
    marginBottom: 14,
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
  heroTitle: { fontSize: 15, fontWeight: "700", color: MINT, lineHeight: 21 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowDestructive: { borderColor: "#FECACA", backgroundColor: "#FFFBEB" },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  iconTileDestructive: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  title: { flex: 1, fontWeight: "800", color: colors.light.text, fontSize: 15 },
  titleDestructive: { color: "#DC2626" },
});