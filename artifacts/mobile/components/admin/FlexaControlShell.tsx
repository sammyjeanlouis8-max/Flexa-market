import { useLanguage } from "@/context/LanguageContext";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAdminControl } from "@/context/AdminControlContext";
import { useTheme } from "@/context/ThemeContext";
import { BOTTOM_TABS, adminPathAllowed } from "@/lib/adminModules";
import { adminSurface } from "@/lib/adminTheme";
import colors from "@/constants/colors";

function GateState({
  title,
  subtitle,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
  icon: React.ComponentProps<typeof Feather>["name"];
}) {
  return (
    <View style={styles.gate}>
      <Feather name={icon} size={40} color="#94A3B8" />
      <Text style={styles.gateTitle}>{title}</Text>
      <Text style={styles.gateSub}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <Pressable style={styles.gateBtn} onPress={onAction}>
          <Text style={styles.gateBtnText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function FlexaControlShell({
  children,
  activeTab,
}: {
  children: ReactNode;
  activeTab?: (typeof BOTTOM_TABS)[number]["id"];
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const pathname = usePathname();
  const { section } = useLocalSearchParams<{section?: string}>();
  const currentReport = section === "videos" || section === "avis" ? section : "annonces";
  const insets = useSafeAreaInsets();
  const { toggleDark, isDark } = useTheme();
  const surface = adminSurface(isDark);
  const {
    phase,
    errorMessage,
    roleLabel, role, can,
    refreshAccess,
  } = useAdminControl();

  const tab =
    activeTab ??
    (BOTTOM_TABS.find((t) => t.href !== "/admin" && pathname?.startsWith(t.href))?.id ||
      "dashboard");

  if (phase === "boot" || phase === "checking") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Flexa Control</Text>
          <Text numberOfLines={1} style={styles.headerSub}>Restoring session…</Text>
        </View>
        <View style={styles.gate}>
          <ActivityIndicator size="large" color={colors.flexaGreen} />
          <Text style={styles.gateSub}>Loading permissions…</Text>
        </View>
      </View>
    );
  }

  if (phase === "unauthenticated" || phase === "session_expired") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <GateState
          title={phase === "session_expired" ? t("guest_expired") : t("guest_signRequired")}
          subtitle={
            phase === "session_expired"
              ? t("guest_again")
              : t("guest_staff")
          }
          actionLabel={t("guest_signIn")}
          onAction={() => router.replace("/auth/login")}
          icon="lock"
        />
      </View>
    );
  }

  if (phase === "network_error") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <GateState
          title="Couldn't load permissions"
          subtitle={errorMessage || "Check your connection and try again."}
          actionLabel="Retry"
          onAction={() => void refreshAccess()}
          icon="wifi"
        />
      </View>
    );
  }

  if (phase === "denied") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <GateState
          title="Access denied"
          subtitle={errorMessage || "Admin or support role required."}
          actionLabel="Go home"
          onAction={() => router.replace("/")}
          icon="shield-off"
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: surface.bg }]}>
      <View style={[styles.header, { backgroundColor: surface.header }]}>
        <Pressable onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </Pressable>
        <View style={{ flex: 1, paddingHorizontal: 8 }}>
          <Text style={styles.headerTitle}>Flexa Control</Text>
          <Text numberOfLines={1} style={styles.headerSub}>{roleLabel}</Text>
        </View>
        <Pressable
          onPress={() => router.push("/admin/more")}
          hitSlop={2}
          style={styles.iconBtn}
          accessibilityLabel="All modules"
        >
          <Feather name="grid" size={20} color="#fff" />
        </Pressable>
        <Pressable
          onPress={() => router.push("/notifications")}
          hitSlop={2}
          style={styles.iconBtn}
          accessibilityLabel="Notifications"
        >
          <Feather name="bell" size={20} color="#fff" />
        </Pressable>
        <Pressable onPress={toggleDark} hitSlop={2} style={styles.iconBtn} accessibilityLabel="Toggle theme">
          <Feather name={isDark ? "sun" : "moon"} size={20} color="#fff" />
        </Pressable>
      </View>

      <View style={styles.body}>
        {activeTab && ["orders","analytics","payments"].includes(activeTab) && !adminPathAllowed("/admin/" + activeTab,role,can)
          ? <GateState icon="lock" title="Access denied" subtitle="This section is restricted." actionLabel="Dashboard" onAction={() => router.replace("/admin")} />
          : children}
      </View>

      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8), backgroundColor: surface.tab, borderTopColor: surface.border }]}>
        {[...BOTTOM_TABS.slice(0,-1),
          ...(role === "moderator" ? [
            {id:"more", label:"Rapports", icon:"flag", href:"/admin/signalements?section=annonces"},
            {id:"more", label:"Vidéos", icon:"video", href:"/admin/signalements?section=videos"},
            {id:"more", label:"Commentaires", icon:"message-circle", href:"/admin/signalements?section=avis"},
          ] as const : []),
          ...(role === "support" ? [{id:"more", label:"Support", icon:"headphones", href:"/admin/support"}] as const : []),
          BOTTOM_TABS[4],
        ].filter(t => adminPathAllowed(t.href.split("?")[0], role, can)).map((t) => {
          const on = t.href.startsWith("/admin/signalements?")
            ? pathname === "/admin/signalements" && t.href.endsWith("=" + currentReport)
            : t.id === "more" ? (pathname === t.href || (t.href === "/admin/more" && tab === "more" && !["/admin/support", "/admin/signalements"].includes(pathname))) : tab === t.id;
          return (
            <Pressable
              key={t.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.label}
              style={[styles.tabItem, on && { backgroundColor: isDark ? "#134536" : "#E5F5ED" }]}
              onPress={() => {
                if (t.href === "/admin") router.replace("/admin");
                else if (pathname === "/admin/signalements" && t.href.startsWith("/admin/signalements?"))
                  router.setParams({section: t.href.split("=")[1]});
                else router.push(t.href as any);
              }}
            >
              <Feather name={t.icon} size={20} color={on ? (isDark ? "#86EFAC" : "#11643F") : surface.muted} />
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.tabLabel, { color: surface.muted }, on && styles.tabLabelOn, on && isDark && { color: "#86EFAC" }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F5F9" },
  header: {
    backgroundColor: colors.flexaGreen,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 2,
  },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#fff", fontWeight: "800", fontSize: 16 },
  headerSub: { color: "rgba(255,255,255,0.85)", fontSize: 11, marginTop: 1 },
  body: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    paddingTop: 8,
  },
  tabItem: { flex: 1, minWidth: 0, minHeight: 52, justifyContent: "center", alignItems: "center", gap: 4, borderRadius: 12, marginHorizontal: 2, paddingVertical: 6 },
  tabLabel: { maxWidth: "100%", fontSize: 11, color: "#94A3B8", fontWeight: "600" },
  tabLabelOn: { color: "#11643F", fontWeight: "800" },
  gate: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
  },
  gateTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  gateSub: { fontSize: 14, color: "#64748B", textAlign: "center", lineHeight: 20 },
  gateBtn: {
    marginTop: 8,
    backgroundColor: colors.flexaGreen,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  gateBtnText: { color: "#fff", fontWeight: "800" },
});
