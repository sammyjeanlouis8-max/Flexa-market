import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

const TABS = [
  { key: "home", labelKey: "autoparts_tabHome", href: "/autoparts", icon: "home" as const },
  { key: "stores", labelKey: "autoparts_tabStores", href: "/autoparts/stores", icon: "map-pin" as const },
  { key: "products", labelKey: "autoparts_tabProducts", href: "/autoparts/categories", icon: "grid" as const },
  { key: "request", labelKey: "autoparts_tabRequest", href: "/autoparts/request", icon: "clipboard" as const },
  { key: "orders", labelKey: "autoparts_tabOrders", href: "/orders", icon: "package" as const },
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
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const { count } = useCart();
  const atHome = pathname === "/autoparts" || pathname === "/autoparts/";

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
          <Pressable
            onPress={() => (atHome ? router.replace("/" as any) : router.back())}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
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
                onPress={() => router.push("/favorites" as any)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={t("autoparts_tabFavorites") || "Favorites"}
                hitSlop={6}
              >
                <Feather name="heart" size={20} color={T.white} />
              </Pressable>

              <Pressable
                onPress={() => router.push("/cart" as any)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Cart"
                hitSlop={6}
              >
                <Feather name="shopping-cart" size={20} color={T.white} />
                {count > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{count > 99 ? "99+" : String(count)}</Text>
                  </View>
                ) : null}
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

        {!hideTabs ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabs}
            contentContainerStyle={styles.tabsContent}
          >
            {TABS.map((tab) => {
              const active =
                tab.href === "/autoparts"
                  ? pathname === "/autoparts" || pathname === "/autoparts/"
                  : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => router.push(tab.href as any)}
                  style={[styles.tab, active && styles.tabActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Feather
                    name={tab.icon}
                    size={13}
                    color={active ? T.green : "rgba(255,255,255,0.9)"}
                  />
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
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
  tabs: { marginTop: 10 },
  tabsContent: { paddingRight: 8, alignItems: "center" },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    marginRight: 5,
  },
  tabActive: { backgroundColor: T.white },
  tabLabel: { color: "rgba(255,255,255,0.92)", fontSize: 11, fontWeight: "700" },
  tabLabelActive: { color: T.green },
  body: { paddingHorizontal: 14, paddingTop: 14 },
});
