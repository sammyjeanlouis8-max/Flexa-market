import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Image,Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ServicesBottomNav } from "@/components/services/ServicesBottomNav";
import { useLanguage } from "@/context/LanguageContext";

const C = {
  green: "#00583B",
  white: "#FFFFFF",
  soft: "#FFFFFF",
};

export function ServicesShell({
  children,
  title,
  subtitle,
  scroll = true,
  compactHeader = false,
  showBottomNav = true,
  bottomNavActive,
  progress,
  showBack,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Hub homepage uses a tighter brand row (matches reference). */
  compactHeader?: boolean;
  /** Hide legacy horizontal header tabs (bottom nav replaces them). */
  hideTabs?: boolean;
  showBottomNav?: boolean;
  bottomNavActive?: "home" | "bookings" | "myservices" | "safety" | "profile";
  /** Optional step progress 0–1 for multi-step flows. */
  progress?: { step: number; total: number } | null;
  /** Force back arrow even on home-like screens. */
  showBack?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const atHome = pathname === "/services" || pathname === "/services/";
  const withBack = showBack ?? !atHome;

  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.body, { paddingBottom: 16 }]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.body, { flex: 1 }]}>{children}</View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={[styles.header, compactHeader && styles.headerCompact]}>
        <View style={styles.brandRow}>
          {withBack ? (
            <Pressable
              onPress={() => router.back()}
              style={styles.backBtn}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Feather name="arrow-left" size={20} color={C.white} />
            </Pressable>
          ) : null}
          <Image source={require("../../assets/images/flexa-logo-v2.png")} accessibilityLabel="Flexa Market" style={{width:36,height:36,borderRadius:9,backgroundColor:"white"}} resizeMode="contain"/>
          <Text style={styles.brand}>
            {t("services_hubTitle") || "Flexa Services"}
          </Text>
          <Pressable
            onPress={() => router.replace("/")}
            style={styles.exitPill}
            accessibilityRole="button"
            testID="services-header-market"
          >
            <Feather name="shopping-bag" size={13} color={C.white} />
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
      </View>
      <View style={styles.content}>{body}</View>
      {showBottomNav ? <ServicesBottomNav forceActive={bottomNavActive} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.soft },
  header: { backgroundColor: C.green, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 8 },
  headerCompact: { paddingBottom: 12 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { flex: 1, color: C.white, fontSize: 18, fontWeight: "900", letterSpacing: 0.2 },
  exitPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.9)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  exitText: { color: C.white, fontSize: 12, fontWeight: "700" },
  titleBlock: { marginTop: 10, gap: 2 },
  pageTitle: { color: C.white, fontSize: 20, fontWeight: "900" },
  pageSub: { color: "rgba(255,255,255,0.8)", fontSize: 13, fontWeight: "600" },
  progressWrap: { marginTop: 10, gap: 6 },
  progressLabel: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "700" },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.2)",
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: C.white },
  content: { flex: 1 },
  body: { paddingHorizontal: 0 },
});
