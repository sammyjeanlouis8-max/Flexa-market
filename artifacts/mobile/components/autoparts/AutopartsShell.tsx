import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

const TABS = [
  { key: "home", labelKey: "autoparts_tabHome", href: "/autoparts", icon: "home" as const },
  { key: "categories", labelKey: "tabCategories", href: "/autoparts/categories", icon: "grid" as const },
  { key: "stores", labelKey: "autoparts_tabStores", href: "/autoparts/stores", icon: "map-pin" as const },
  { key: "messages", labelKey: "tabMessages", href: "/inbox", icon: "message-circle" as const },
  { key: "account", labelKey: "tabAccount", href: "/autoparts/center", icon: "user" as const },
];

export function AutopartsShell({
  children,
  title,
  subtitle,
  scroll = true,
  compactHeader = false,
  hideTabs = false,
  hideCartActions = false,
  progress,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  compactHeader?: boolean;
  hideTabs?: boolean;
  /** Seller onboarding: hide cart/favorites chrome. */
  hideCartActions?: boolean;
  progress?: { step: number; total: number } | null;
}) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const atHome = pathname === "/autoparts" || pathname === "/autoparts/";

  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1 }}
      contentContainerStyle={[styles.body, { paddingBottom: hideTabs ? insets.bottom + 24 : 24 }]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.body, { flex: 1, paddingBottom: hideTabs ? insets.bottom + 8 : 8 }]}>{children}</View>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.header, compactHeader && styles.headerCompact, { paddingTop: insets.top + 8 }]}>
        <View style={styles.brandRow}>
          <Pressable
            onPress={() => (atHome ? router.replace("/" as any) : router.back())}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={tr("Back")}
            hitSlop={8}
          >
            <Feather name="arrow-left" size={20} color={T.white} />
          </Pressable>

          <View style={styles.logoMark}>
            <Feather name="truck" size={15} color={T.green} />
          </View>

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.brand} numberOfLines={1}>
              {t("autoparts_hubTitle") || "Flexa Auto Parts"}
            </Text>
            <Text style={styles.brandLine} numberOfLines={1}>
              {t("autoparts_brandLine") || "Auto Parts · Accessories · Experts"}
            </Text>
          </View>

          {!hideCartActions ? (
            <>
              <Pressable
                onPress={() => router.push("/autoparts/favorites" as any)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={t("autoparts_tabFavorites") || "Favorites"}
                hitSlop={6}
              >
                <Feather name="heart" size={20} color={T.white} />
              </Pressable>

              <Pressable
                onPress={() => router.push("/autoparts/cart" as any)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={t("autoparts_cart") || "Cart"}
                hitSlop={6}
              >
                <Feather name="shopping-bag" size={20} color={T.white} />
              </Pressable>
            </>
          ) : null}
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
              {t("autoparts_stepOf")
                ?.replace("{current}", String(progress.step))
                ?.replace("{total}", String(progress.total)) ||
                `Step ${progress.step} of ${progress.total}`}
            </Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.max(0, (progress.step / progress.total) * 100))}%`,
                  },
                ]}
              />
            </View>
          </View>
        ) : null}

      </View>
      {body}
      {!hideTabs ? (
        <View style={[styles.tabs, { paddingBottom: Math.max(8, insets.bottom) }]}>
          {TABS.map((tab) => {
            const active = tab.key === "home" ? atHome :
              pathname === tab.href || pathname.startsWith(`${tab.href}/`) ||
              (tab.key === "account" && /^\/autoparts\/(status|register|inventory|add-product|garage|orders|request|center-)/.test(pathname)) ||
              (tab.key === "categories" && pathname.startsWith("/autoparts/product/"));
            return (
              <Pressable
                key={tab.key}
                testID={`autoparts-tab-${tab.key}`}
                onPress={() => { if (!active || pathname !== tab.href) router.navigate(tab.href as any); }}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Feather name={tab.icon} size={21} color={active ? T.green : T.muted} />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1} adjustsFontSizeToFit>
                  {t(tab.labelKey) || tab.key}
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
  root: { flex: 1, backgroundColor: T.blush },
  header: {
    backgroundColor: T.green,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerCompact: { paddingTop: 6 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { color: T.white, fontSize: 17, fontWeight: "800", letterSpacing: 0.1 },
  brandLine: { color: "rgba(255,255,255,0.78)", fontSize: 11, marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 2,
    right: 0,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: T.white, fontSize: 9, fontWeight: "800" },
  titleBlock: { marginTop: 10 },
  pageTitle: { color: T.white, fontSize: 17, fontWeight: "800" },
  pageSub: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 },
  progressWrap: { marginTop: 10, gap: 6 },
  progressLabel: { color: "rgba(255,255,255,0.9)", fontSize: 12, fontWeight: "700" },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: T.white, borderRadius: 999 },
  tabs: { flexDirection: "row", backgroundColor: T.white, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: T.border, paddingTop: 8 },
  tab: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", gap: 4, minHeight: 48, paddingHorizontal: 3 },
  tabLabel: { color: T.muted, fontSize: 11, fontWeight: "700", textAlign: "center" },
  tabLabelActive: { color: T.green, fontWeight: "900" },
  body: { paddingHorizontal: 14, paddingTop: 14 },
});
