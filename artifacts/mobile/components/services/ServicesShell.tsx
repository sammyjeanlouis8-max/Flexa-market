import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { servicesTheme as T } from "@/lib/servicesTheme";

const TABS = [
  { key: "hub", labelKey: "services_tabHome", href: "/services", icon: "home" as const },
  { key: "bookings", labelKey: "services_tabBookings", href: "/services/my-bookings", icon: "calendar" as const },
  { key: "safety", labelKey: "services_tabSafety", href: "/services/safety", icon: "shield" as const },
  { key: "center", labelKey: "services_tabCenter", href: "/services/center", icon: "briefcase" as const },
  { key: "favorites", labelKey: "services_tabFavorites", href: "/services/favorites", icon: "heart" as const },
];

export function ServicesShell({
  children,
  title,
  subtitle,
  scroll = true,
  compactHeader = false,
  hideTabs = false,
  progress,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Hub homepage uses a tighter brand row (matches reference). */
  compactHeader?: boolean;
  /** Onboarding: hide module tabs to avoid accidental exits / clipped nav. */
  hideTabs?: boolean;
  /** Optional step progress 0–1 for multi-step flows. */
  progress?: { step: number; total: number } | null;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const atHome = pathname === "/services" || pathname === "/services/";

  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.body, { flex: 1, paddingBottom: insets.bottom + 8 }]}>{children}</View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={[styles.header, compactHeader && styles.headerCompact]}>
        <View style={styles.brandRow}>
          {!atHome ? (
            <Pressable
              onPress={() => router.push("/services" as any)}
              style={styles.backBtn}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Feather name="arrow-left" size={18} color={T.white} />
            </Pressable>
          ) : (
            <View style={styles.logoMark}>
              <Feather name="tool" size={16} color={T.rose} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.brand} numberOfLines={1}>
              {t("services_hubTitle") || "Flexa Services"}
            </Text>
            <Text style={styles.brandLine} numberOfLines={1}>
              {t("services_brandLine") || "Local & Digital Professionals"}
            </Text>
          </View>
          <Pressable
            onPress={() => router.replace("/")}
            style={styles.exitPill}
            accessibilityRole="button"
          >
            <Feather name="home" size={12} color={T.roseDark} />
            <Text style={styles.exitText}>Flexa Market</Text>
          </Pressable>
        </View>

        {(title || subtitle) && !compactHeader ? (
          <View style={styles.titleBlock}>
            {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
            {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
          </View>
        ) : null}

        {progress && progress.total > 0 ? (
          <View style={styles.progressWrap} accessibilityRole="progressbar">
            <Text style={styles.progressLabel}>
              {t("services_stepOf")
                ?.replace("{current}", String(progress.step))
                ?.replace("{total}", String(progress.total)) ||
                `Step ${progress.step} of ${progress.total}`}
            </Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.min(100, Math.max(0, (progress.step / progress.total) * 100))}%` },
                ]}
              />
            </View>
          </View>
        ) : null}

        {!hideTabs ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabs}
            contentContainerStyle={styles.tabsContent}
          >
            {TABS.map((tab) => {
              const active =
                tab.href === "/services"
                  ? pathname === "/services" || pathname === "/services/"
                  : tab.href === "/services/center"
                    ? pathname === "/services/center"
                      || pathname.startsWith("/services/center/")
                      || pathname.startsWith("/services/center-")
                    : tab.href === "/services/safety"
                      ? pathname.startsWith("/services/safety")
                        || pathname.startsWith("/services/pins")
                        || pathname.startsWith("/services/incident")
                      : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => router.push(tab.href as any)}
                  style={[styles.tab, active && styles.tabActive]}
                  accessibilityRole="button"
                >
                  <Feather name={tab.icon} size={13} color={active ? T.roseDark : "rgba(255,255,255,0.85)"} />
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                    {t(tab.labelKey) || tab.key}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.blushSoft },
  header: { backgroundColor: T.rose, paddingHorizontal: 14, paddingBottom: 8 },
  headerCompact: { paddingBottom: 8 },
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
  exitText: { color: T.roseDark, fontSize: 11, fontWeight: "800" },
  titleBlock: { marginTop: 8 },
  pageTitle: { color: T.white, fontSize: 16, fontWeight: "800" },
  pageSub: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 },
  progressWrap: { marginTop: 10, gap: 6 },
  progressLabel: { color: "rgba(255,255,255,0.9)", fontSize: 12, fontWeight: "700" },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.2)",
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: T.white, borderRadius: 999 },
  tabs: { marginTop: 10, maxHeight: 40 },
  tabsContent: { paddingRight: 8, alignItems: "center" },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: 10,
    marginRight: 7,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  tabActive: { backgroundColor: T.white },
  tabLabel: { color: "rgba(255,255,255,0.9)", fontSize: 12, fontWeight: "700" },
  tabLabelActive: { color: T.roseDark },
  body: { padding: 14 },
});
