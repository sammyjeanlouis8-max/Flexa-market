/**
 * Settings help — shortcuts into help center / support / chatbot.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import { useLanguage } from "@/context/LanguageContext";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

const TONE_BG = {
  emerald: { bg: "#ECFDF5", fg: "#065F46" },
  blue: { bg: "#EFF6FF", fg: "#1D4ED8" },
  violet: { bg: "#F5F3FF", fg: "#6D28D9" },
  amber: { bg: "#FFFBEB", fg: "#B45309" },
  slate: { bg: "#F1F5F9", fg: "#475569" },
} as const;

const LINKS = [
  { titleKey: "settings_helpCenter", href: "/help-center", icon: "help-circle" as const, tone: "blue" as const },
  { titleKey: "settings_supportTickets", href: "/support", icon: "message-circle" as const, tone: "emerald" as const },
  { titleKey: "settings_flexaBot", href: "/chatbot", icon: "cpu" as const, tone: "violet" as const },
  { titleKey: "settings_trackPackage", href: "/track", icon: "map-pin" as const, tone: "emerald" as const },
  { titleKey: "settings_calcAi", href: "/calculator", icon: "percent" as const, tone: "amber" as const },
  {
    titleKey: "settings_communityGuidelines",
    href: "/legal/community-guidelines",
    icon: "book" as const,
    tone: "slate" as const,
  },
];

export default function SettingsHelpScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  return (
    <View style={styles.root}>
      <AppHeader title={t("settings_helpTitle")} showBack showCart={false} />
      <ScrollView contentContainerStyle={styles.content}>
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("sSupport")}</Text>
          <Text style={styles.heroTitle}>{t("settings_helpHeroTitle")}</Text>
          <Text style={styles.heroSub}>{t("settings_helpHeroSub")}</Text>
        </LinearGradient>

        <View style={styles.list}>
          {LINKS.map((l, idx) => {
            const tone = TONE_BG[l.tone];
            return (
              <Pressable
                testID="auto-help-99f5617d"
                key={l.href}
                style={[styles.row, idx === LINKS.length - 1 && styles.rowLast]}
                onPress={() => router.push(l.href as any)}
              >
                <View style={[styles.iconTile, { backgroundColor: tone.bg }]}>
                  <Feather name={l.icon} size={17} color={tone.fg} />
                </View>
                <Text style={styles.title}>{t(l.titleKey)}</Text>
                <Feather name="chevron-right" size={18} color="#94A3B8" />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.tipCard}>
          <View style={styles.tipIcon}>
            <Feather name="zap" size={16} color={FOREST_DARK} />
          </View>
          <Text style={styles.tipText}>
            {t("settings_helpTip")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  content: { padding: 16, paddingBottom: 40 },
  hero: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  list: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  rowLast: { borderBottomWidth: 0 },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontSize: 15, fontWeight: "600", color: "#0F172A" },
  tipCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 14,
  },
  tipIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19, color: "#065F46", fontWeight: "600" },
});