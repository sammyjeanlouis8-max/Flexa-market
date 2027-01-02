import { useLanguage } from "@/context/LanguageContext";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAdminControl } from "@/context/AdminControlContext";
import { useTheme } from "@/context/ThemeContext";
import { BOTTOM_TABS, adminPathAllowed } from "@/lib/adminModules";
import { adminSurface } from "@/lib/adminTheme";
import { isGlobalCountryAdmin } from "@/lib/adminCountryAccess";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { AdminMfaPanel } from "./AdminMfaPanel";
import { ControlSheet, useControlUI } from "./ControlUI";
import colors from "@/constants/colors";
import { useScreenText } from "@/hooks/useScreenText";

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
  const tr = useScreenText();
  const router = useRouter();
  const { t } = useLanguage();
  const pathname = usePathname();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const currentReport = section === "videos" || section === "avis" ? section : "annonces";
  const insets = useSafeAreaInsets();
  const { toggleDark, isDark } = useTheme();
  const surface = adminSurface(isDark);
  const {
    phase,
    errorMessage,
    roleLabel,
    role,
    can,
    me,
    scopeUser,
    canSelectAll,
    pickerCountries,
    selectedCountry,
    setSelectedCountry,
    effectiveCountry,
    refreshAccess,
  } = useAdminControl();

  const c = useControlUI();
  const [menu, setMenu] = React.useState(false);
  const country = effectiveCountry || me?.scopeCountry;
  const countryLabel = country
    ? (COUNTRY_FLAGS[country] || "") + " " + (country === "Haiti" && c.lang === "ht" ? "Ayiti" : country)
    : c.tr(isGlobalCountryAdmin(scopeUser) || role === "superadmin" ? "global" : "assigned");
  const back = () =>
    router.canGoBack() ? router.back() : router.replace(pathname === "/admin" ? "/" : "/admin");
  const tab =
    activeTab ??
    (BOTTOM_TABS.find((t) => t.href !== "/admin" && pathname?.startsWith(t.href))?.id || "dashboard");

  if (phase === "boot" || phase === "checking") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Flexa Control</Text>
          <Text numberOfLines={1} style={styles.headerSub}>
            {tr("Restoring session…")}
          </Text>
        </View>
        <View style={styles.gate}>
          <ActivityIndicator size="large" color={colors.flexaGreen} />
          <Text style={styles.gateSub}>{tr("Loading permissions…")}</Text>
        </View>
      </View>
    );
  }

  if (phase === "unauthenticated" || phase === "session_expired") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <GateState
          title={phase === "session_expired" ? t("guest_expired") : t("guest_signRequired")}
          subtitle={phase === "session_expired" ? t("guest_again") : t("guest_staff")}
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
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <GateState
          title={tr("Couldn't load permissions")}
          subtitle={errorMessage || tr("Check your connection and try again.")}
          actionLabel={tr("Retry")}
          onAction={() => void refreshAccess()}
          icon="wifi"
        />
      </View>
    );
  }

  if (phase === "mfa_required") {
    return (
      <View style={[styles.root, { paddingTop: insets.top, backgroundColor: surface.card }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <AdminMfaPanel />
      </View>
    );
  }

  if (phase === "denied") {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={2} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Flexa Control</Text>
          </View>
        </View>
        <GateState
          title={tr("Access denied")}
          subtitle={errorMessage || tr("Admin or support role required.")}
          actionLabel={tr("Go home")}
          onAction={() => router.replace("/")}
          icon="shield-off"
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: surface.card }]}>
      <View style={[styles.consoleBar, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={styles.consoleInner}>
          <Pressable
            testID={
              pathname === "/admin/signalements"
                ? "admin-signalements-back"
                : pathname.startsWith("/admin/support/")
                  ? "auto-id-fc9d29a5"
                  : undefined
            }
            onPress={back}
            accessibilityLabel={c.tr("back")}
            accessibilityRole="button"
            style={styles.back}
          >
            <Feather name="chevron-left" color={c.green} size={23} />
          </Pressable>
          {pathname === "/admin/more" ? (
            <Pressable onPress={back} style={styles.brand}>
              <Text style={[styles.brandName, { color: c.green }]}>{c.tr("back")}</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={c.tr("modules")}
              style={styles.brand}
              onPress={() => router.push("/admin/more")}
            >
              <Image source={require("../../assets/images/icon.png")} style={styles.logo} />
              <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.brandName, { color: c.text }]}>
                Flexa Control
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={c.tr("country") + " · " + countryLabel + " · " + roleLabel}
            onPress={() => setMenu(true)}
            style={styles.choice}
          >
            <View style={[styles.picker, { borderColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: "600", flexShrink: 1, fontSize: 14 }} numberOfLines={1}>
                {countryLabel}
              </Text>
              <Feather name="chevron-down" size={15} color={c.text} />
            </View>
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            accessibilityRole="button"
            onPress={() => router.push("/notifications")}
            accessibilityLabel={tr("Notifications")}
          >
            <Feather name="bell" size={22} color={c.text} />
          </Pressable>
        </View>
      </View>
      {menu && (
        <ControlSheet compact title={roleLabel} close={() => setMenu(false)}>
          <Pressable style={styles.option} onPress={toggleDark} accessibilityRole="button">
            <Feather name={isDark ? "sun" : "moon"} size={20} color={c.green} />
            <Text style={[styles.optionLabel, { color: c.text }]}>{c.tr("theme")}</Text>
          </Pressable>
          <Pressable
            style={styles.option}
            accessibilityRole="button"
            onPress={() => {
              setMenu(false);
              if (pathname !== "/admin/more") router.push("/admin/more");
            }}
          >
            <Feather name="grid" size={20} color={c.green} />
            <Text style={[styles.optionLabel, { color: c.text }]}>{c.tr("modules")}</Text>
          </Pressable>
          <Text style={{ color: c.muted, fontWeight: "600" }}>
            {c.tr("country")} · {countryLabel}
          </Text>
          {canSelectAll &&
            [null, ...pickerCountries].map((countryName) => {
              const active = countryName === selectedCountry;
              return (
                <Pressable
                  key={countryName ?? "all"}
                  style={[styles.option, active && { backgroundColor: c.mint }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setSelectedCountry(countryName);
                    setMenu(false);
                  }}
                >
                  <Text style={[styles.optionLabel, { color: active ? c.green : c.text }]}>
                    {countryName ? (COUNTRY_FLAGS[countryName] ?? "") + " " + countryName : c.tr("all")}
                  </Text>
                  {active && <Feather name="check" color={c.green} size={19} />}
                </Pressable>
              );
            })}
        </ControlSheet>
      )}

      <View
        style={[styles.body, { backgroundColor: c.bg }]}
        key={JSON.stringify([
          me?.id,
          role,
          me?.permissions,
          me?.scopeCountry,
          me?.scopeCountries,
          me?.scopeDepartment,
          me?.scopeCity,
        ])}
      >
        {activeTab &&
        ["orders", "analytics", "payments"].includes(activeTab) &&
        !adminPathAllowed("/admin/" + activeTab, role, can) ? (
          <GateState
            icon="lock"
            title={tr("Access denied")}
            subtitle={tr("This section is restricted.")}
            actionLabel={tr("Dashboard")}
            onAction={() => router.replace("/admin")}
          />
        ) : (
          children
        )}
      </View>

      <View
        style={[
          styles.tabBar,
          {
            paddingBottom: Math.max(insets.bottom, 8),
            backgroundColor: surface.tab,
            borderTopColor: surface.border,
          },
        ]}
      >
        {[
          ...BOTTOM_TABS.slice(0, -1),
          ...(role === "moderator"
            ? ([
                { id: "more", label: "Rapports", icon: "flag", href: "/admin/signalements?section=annonces" },
                { id: "more", label: "Vidéos", icon: "video", href: "/admin/signalements?section=videos" },
                {
                  id: "more",
                  label: "Commentaires",
                  icon: "message-circle",
                  href: "/admin/signalements?section=avis",
                },
              ] as const)
            : []),
          ...(role === "support"
            ? ([{ id: "more", label: "Support", icon: "headphones", href: "/admin/support" }] as const)
            : []),
          BOTTOM_TABS[4],
        ]
          .filter((t) => adminPathAllowed(t.href.split("?")[0], role, can))
          .map((t) => {
            const label = t.href.includes("?")
              ? c.tr(t.href.split("=")[1], t.label)
              : c.tr(t.href === "/admin/support" ? "support" : t.id, t.label);
            const on = t.href.startsWith("/admin/signalements?")
              ? pathname === "/admin/signalements" && t.href.endsWith("=" + currentReport)
              : t.id === "more"
                ? pathname === t.href ||
                  (t.href === "/admin/more" &&
                    tab === "more" &&
                    !(role === "support" && pathname === "/admin/support") &&
                    !(role === "moderator" && pathname === "/admin/signalements"))
                : tab === t.id;
            return (
              <Pressable
                key={t.href}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={label}
                style={styles.tabItem}
                onPress={() => {
                  if (t.href === "/admin") router.replace("/admin");
                  else if (pathname === "/admin/signalements" && t.href.startsWith("/admin/signalements?"))
                    router.setParams({ section: t.href.split("=")[1] });
                  else router.push(t.href as any);
                }}
              >
                <Feather
                  name={t.icon}
                  size={22}
                  color={on ? (isDark ? "#86EFAC" : "#11643F") : surface.muted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[
                    styles.tabLabel,
                    { color: surface.muted },
                    on && styles.tabLabelOn,
                    on && isDark && { color: "#86EFAC" },
                  ]}
                >
                  {label}
                </Text>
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
  consoleBar: { borderBottomWidth: StyleSheet.hairlineWidth },
  consoleInner: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    paddingRight: 5,
  },
  back: { width: 40, minHeight: 48, justifyContent: "center", alignItems: "center" },
  logo: { width: 33, height: 33, borderRadius: 9 },
  brand: { flexDirection: "row", alignItems: "center", flex: 1, minHeight: 46, gap: 8, paddingRight: 6 },
  brandName: { fontSize: 18, fontWeight: "800", letterSpacing: -0.55, flexShrink: 1 },
  choice: { maxWidth: "32%", minHeight: 44, justifyContent: "center" },
  picker: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  optionLabel: { flex: 1, fontSize: 16, fontWeight: "600" },
  body: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    paddingTop: 4,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
    borderRadius: 12,
    marginHorizontal: 2,
    paddingVertical: 6,
  },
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
