import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { useScreenText } from "@/hooks/useScreenText";

/** Five mobile destinations — Accueil · Explorer · Rendez-vous · Messages · Profil */
const TABS = [
  { key: "hub", labelKey: "beauty_tabHome", fallback: "Home", href: "/beauty", icon: "home" as const },
  { key: "explore", labelKey: "beauty_tabDiscover", fallback: "Discover", href: "/beauty/discover", icon: "search" as const },
  { key: "appointments", labelKey: "beauty_tabAppointments", fallback: "Appointments", href: "/beauty/my-appointments", icon: "calendar" as const },
  { key: "messages", labelKey: "beauty_tabMessages", fallback: "Messages", href: "/inbox", icon: "message-circle" as const },
  { key: "profile", labelKey: "beauty_tabCenter", fallback: "Center", href: "/beauty/center", icon: "user" as const },
];

export function BeautyShell({
  children,
  title,
  subtitle,
  scroll = true,
  compactHeader = false,
  hideTabs = false,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Hub homepage uses a tighter brand row (matches reference). */
  compactHeader?: boolean;
  /** Hide bottom tab bar (e.g. multi-step onboarding wizard). */
  hideTabs?: boolean;
}) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const atHome = pathname === "/beauty" || pathname === "/beauty/";
  const bottomPad = Math.max(insets.bottom, 8);
  const bodyBottomPad = hideTabs ? bottomPad + 12 : bottomPad + 72;

  const renderedBody = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.body, { paddingBottom: bodyBottomPad }]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.body, { flex: 1, paddingBottom: hideTabs ? bottomPad + 8 : bottomPad + 64 }]}>{children}</View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={[styles.header, compactHeader && styles.headerCompact]}>
        <View style={styles.brandRow}>
          {!atHome ? (
            <Pressable accessibilityLabel={tr("Back")}
              onPress={() => router.push("/beauty" as any)}
              style={styles.backBtn}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Feather name="arrow-left" size={18} color={T.white} />
            </Pressable>
          ) : (
            <View style={styles.logoMark}>
              <Feather name="scissors" size={16} color={T.primary} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.brand} numberOfLines={1}>
              {t("beauty_hubTitle") || "Séduire Beauty"}
            </Text>
            <Text style={styles.brandLine} numberOfLines={1}>
              {title || subtitle || t("beauty_brandLine") || "Beauty · Studio · Barbershop"}
            </Text>
          </View>
          <Pressable
            onPress={() => router.replace("/")}
            style={styles.exitPill}
            accessibilityRole="button"
          >
            <Feather name="home" size={12} color={T.primaryDark} />
            <Text style={styles.exitText}>Flexa Market</Text>
          </Pressable>
        </View>
      </View>

      {renderedBody}

      {!hideTabs ? (
        <View style={[styles.bottomNav, { paddingBottom: bottomPad }]}>
          {TABS.map((tab) => {
            const active =
              tab.href === "/beauty"
                ? pathname === "/beauty" || pathname === "/beauty/"
                : tab.href === "/beauty/center"
                  ? pathname === "/beauty/center"
                    || pathname.startsWith("/beauty/center/")
                    || pathname.startsWith("/beauty/center-")
                    || pathname.startsWith("/beauty/onboarding")
                  : tab.href === "/inbox"
                    ? pathname.startsWith("/inbox") || pathname.startsWith("/chat")
                    : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Pressable
                key={tab.key}
                onPress={() => router.push(tab.href as any)}
                style={styles.bottomTab}
                accessibilityRole="button"
                hitSlop={6}
                testID={`beauty-nav-${tab.key}`}
              >
                <Feather
                  name={tab.icon}
                  size={22}
                  color={active ? T.primary : T.text}
                />
                <Text style={[styles.bottomLabel, active && styles.bottomLabelActive]} numberOfLines={1}>
                  {tx(tab.labelKey, tab.fallback)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.ivory },
  header: { backgroundColor: T.primary, paddingHorizontal: 14, paddingBottom: 10 },
  headerCompact: { paddingBottom: 10 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { color: T.white, fontSize: 18, fontWeight: "900", letterSpacing: 0.2 },
  brandLine: { color: "rgba(255,255,255,0.72)", fontSize: 11, fontWeight: "600", marginTop: 1 },
  exitPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  exitText: { color: T.primaryDark, fontSize: 11, fontWeight: "800" },
  body: { padding: 14 },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: T.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.border,
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  bottomTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    gap: 2,
  },
  bottomLabel: { fontSize: 10, fontWeight: "600", color: T.text },
  bottomLabelActive: { color: T.primary, fontWeight: "800" },
});
