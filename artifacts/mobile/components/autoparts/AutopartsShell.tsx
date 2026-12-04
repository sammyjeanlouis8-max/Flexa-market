import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

/** Exactly five primary tabs per approved reference; My Garage stays reachable from Home. */
const TABS = [
  { key: "home", labelKey: "autoparts_tabHome", fallback: "Home", href: "/autoparts", icon: "home" as const },
  { key: "stores", labelKey: "autoparts_tabStores", fallback: "Stores", href: "/autoparts/stores", icon: "shopping-bag" as const },
  { key: "products", labelKey: "autoparts_tabProducts", fallback: "Products", href: "/autoparts/categories", icon: "grid" as const },
  { key: "request", labelKey: "autoparts_tabRequest", fallback: "Request a Part", href: "/autoparts/request", icon: "clipboard" as const },
  { key: "orders", labelKey: "autoparts_tabOrders", fallback: "My Orders", href: "/orders", icon: "package" as const },
];

export function AutopartsShell({
  children,
  title,
  subtitle,
  scroll = true,
  compactHeader = false,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  compactHeader?: boolean;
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
      showsVerticalScrollIndicator={false}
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
            onPress={() => {
              if (atHome) router.replace("/");
              else if (router.canGoBack()) router.back();
              else router.replace("/autoparts" as any);
            }}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={t("back") || "Back"}
            hitSlop={8}
            testID="autoparts-back"
          >
            <Feather name="arrow-left" size={18} color={T.white} />
          </Pressable>
          <View style={styles.logoMark} accessibilityRole="image" accessibilityLabel="Flexa Auto Parts">
            <Feather name="truck" size={16} color={T.greenSoft} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.brand} numberOfLines={1}>
              Flexa Auto Parts
            </Text>
            <Text style={styles.brandLine} numberOfLines={1}>
              {t("autoparts_brandLine") || "Auto Parts • Accessories • Experts"}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/favorites" as any)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={t("autoparts_tabFavorites") || "Favorites"}
            testID="autoparts-favorites"
          >
            <Feather name="heart" size={18} color={T.white} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/cart" as any)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={t("cart") || "Cart"}
            testID="autoparts-cart"
          >
            <Feather name="shopping-cart" size={18} color={T.white} />
            {count > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{count > 99 ? "99+" : String(count)}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>

        {(title || subtitle) && !compactHeader ? (
          <View style={styles.titleBlock}>
            {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
            {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
          </View>
        ) : null}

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
                testID={`autoparts-tab-${tab.key}`}
              >
                <Feather name={tab.icon} size={13} color={active ? T.green : "rgba(255,255,255,0.85)"} />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                  {t(tab.labelKey) || tab.fallback}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.blush },
  header: {
    backgroundColor: T.green,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerCompact: { paddingTop: 8 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { color: T.white, fontSize: 17, fontWeight: "800" },
  brandLine: { color: "rgba(255,255,255,0.72)", fontSize: 10, marginTop: 1 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -2,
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
  pageTitle: { color: T.white, fontSize: 18, fontWeight: "800" },
  pageSub: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 },
  tabs: { marginTop: 10, flexGrow: 0, flexShrink: 0 },
  tabsContent: { alignItems: "center", paddingRight: 8 },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    marginRight: 6,
  },
  tabActive: { backgroundColor: T.white },
  tabLabel: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "700" },
  tabLabelActive: { color: T.green },
  body: { paddingHorizontal: 14, paddingTop: 14 },
});
