/**
 * Flexa Restaurant immersive shell — green header + bottom nav.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, usePathname, useRouter } from "expo-router";
import React, { type ReactNode, useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getRestaurantCart, orderableLines } from "@/lib/restaurantCart";
import { fetchUnreadCount } from "@/lib/notificationsApi";
import { RESTAURANT_COLORS, restaurantTheme as T } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

type Tab = {
  key: string;
  labelKey: string;
  fallback: string;
  icon: keyof typeof Feather.glyphMap;
  href: string;
  match: (p: string) => boolean;
};

const TABS: Tab[] = [
  {
    key: "home",
    labelKey: "restaurant_tabHome",
    fallback: "Accueil",
    icon: "home",
    href: "/restaurant",
    match: (p) => p === "/restaurant" || p === "/restaurant/",
  },
  {
    key: "discover",
    labelKey: "restaurant_tabDiscover",
    fallback: "Découvrir",
    icon: "search",
    href: "/restaurant/discover",
    match: (p) =>
      p.startsWith("/restaurant/discover")
      || p.startsWith("/restaurant/category")
      || p.startsWith("/restaurant/restaurants")
      || p.startsWith("/restaurant/favorites"),
  },
  {
    key: "cart",
    labelKey: "restaurant_tabCart",
    fallback: "Panier",
    icon: "shopping-cart",
    href: "/restaurant/cart",
    match: (p) => p.startsWith("/restaurant/cart") || p.startsWith("/restaurant/checkout"),
  },
  {
    key: "orders",
    labelKey: "restaurant_tabOrders",
    fallback: "Commandes",
    icon: "clipboard",
    href: "/restaurant/my-orders",
    match: (p) =>
      p.startsWith("/restaurant/my-orders")
      || p.startsWith("/restaurant/my-reservations"),
  },
  {
    key: "profile",
    labelKey: "restaurant_tabProfile",
    fallback: "Profil",
    icon: "user",
    href: "/restaurant/owner",
    match: (p) =>
      p.startsWith("/restaurant/owner")
      || p.startsWith("/restaurant/add")
      || p.startsWith("/restaurant/account"),
  },
];

export function RestaurantShell({
  children,
  title,
  subtitle,
  scroll = true,
  showHeaderAdd = false,
  headerAction,
  headerExtra,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Customer homepage must not promote restaurant creation. Owner profile owns that CTA. */
  showHeaderAdd?: boolean;
  /** Optional trailing control in the page title row (e.g. create "+"). */
  headerAction?: ReactNode;
  /** Content rendered inside the green header below the brand row (e.g. home search). */
  headerExtra?: ReactNode;
}) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const { token } = useAuth();
  const atHome = pathname === "/restaurant" || pathname === "/restaurant/";
  const [cartCount, setCartCount] = useState(0);
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void getRestaurantCart().then((cart) => {
        if (!alive) return;
        setCartCount(orderableLines(cart).reduce((n, l) => n + l.quantity, 0));
      });
      if (token) {
        void fetchUnreadCount({ token }).then((n) => {
          if (alive) setUnread(Number.isFinite(n) ? n : 0);
        }).catch(() => {
          if (alive) setUnread(0);
        });
      } else if (alive) {
        setUnread(0);
      }
      return () => {
        alive = false;
      };
    }, [token]),
  );

  const pageHead =
    (title || subtitle || headerAction) && !atHome ? (
      <View style={[styles.pageHead, !scroll ? { paddingHorizontal: 16 } : null]}>
        <View style={styles.pageHeadRow}>
          <View style={styles.pageHeadText}>
            {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
            {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
          </View>
          {headerAction ? <View style={styles.pageHeadAction}>{headerAction}</View> : null}
        </View>
      </View>
    ) : null;

  const body = scroll ? (
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.bodyContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {pageHead}
      {children}
    </ScrollView>
  ) : (
    <View style={styles.body}>
      {pageHead}
      {children}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="restaurant-native-shell">
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {!atHome ? (
            <Pressable
              hitSlop={6}
              onPress={() => router.push("/restaurant")}
              style={styles.iconBtn}
              accessibilityLabel={tr("Back to restaurant home")}
              testID="restaurant-back"
            >
              <Feather name="arrow-left" size={18} color={T.white} />
            </Pressable>
          ) : null}
          <Pressable
            style={styles.brandBlock}
            onPress={() => router.push("/restaurant")}
            accessibilityRole="header"
            testID="restaurant-brand"
          >
            <View style={styles.brandIcon}>
              <Feather name="feather" size={16} color={T.forest} />
            </View>
            <View style={styles.brandTextCol}>
              <Text style={styles.brand} numberOfLines={1}>
                {t("restaurant_brand") || "Flexa Restaurant"}
              </Text>
              <Text style={styles.brandLine} numberOfLines={1}>
                {atHome
                  ? (t("restaurant_brandSubtitleHome") || "Order · Discover")
                  : (t("restaurant_brandSubtitle") || "Order · Discover · Reserve")}
              </Text>
            </View>
          </Pressable>
          <Pressable
            hitSlop={6}
            onPress={() => router.push("/notifications" as any)}
            style={styles.bellBtn}
            accessibilityLabel={t("restaurant_notifications") || "Notifications"}
            testID="restaurant-notifications"
          >
            <Feather name="bell" size={20} color={T.white} />
            {unread > 0 ? (
              <View style={styles.notifBadge} testID="restaurant-notif-badge">
                <Text style={styles.notifBadgeText}>{unread > 99 ? "99+" : String(unread)}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => router.replace("/(tabs)")}
            style={styles.marketBtn}
            accessibilityLabel={t("restaurant_market") || "Market"}
            testID="restaurant-exit-to-market"
          >
            <Text style={styles.marketBtnText}>{t("restaurant_market") || "Market"}</Text>
          </Pressable>
          {showHeaderAdd ? (
            <Pressable
              onPress={() => router.push("/restaurant/add")}
              style={styles.addBtn}
              accessibilityLabel={t("restaurant_addRestaurant") || "Add Restaurant"}
              testID="restaurant-add-cta"
            >
              <Feather name="plus" size={14} color={T.ink} />
              <Text style={styles.addBtnText} numberOfLines={1}>
                {t("restaurant_addRestaurant") || "Add Restaurant"}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {headerExtra ? <View style={styles.headerExtra}>{headerExtra}</View> : null}
      </View>
      {body}
      <View
        style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 8) }]}
        testID="restaurant-bottom-nav"
      >
        {TABS.map((tab) => {
          const on = tab.match(pathname);
          return (
            <Pressable
              key={tab.key}
              onPress={() => router.push(tab.href as any)}
              style={[styles.tab, on && styles.tabOn]}
              testID={`restaurant-tab-${tab.key}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.tabIconWrap, on && styles.tabIconWrapOn]}>
                <Feather name={tab.icon} size={22} color={on ? RESTAURANT_COLORS.primary : T.ink} />
                {tab.key === "cart" && cartCount > 0 ? (
                  <View style={styles.badge} testID="restaurant-cart-badge">
                    <Text style={styles.badgeText}>{cartCount > 99 ? "99+" : String(cartCount)}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]} numberOfLines={1}>
                {t(tab.labelKey) || tab.fallback}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: RESTAURANT_COLORS.darkGreen },
  header: {
    backgroundColor: RESTAURANT_COLORS.darkGreen,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  headerExtra: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  bellBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  notifBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: RESTAURANT_COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  notifBadgeText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  brandBlock: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  brandTextCol: { flex: 1, minWidth: 0 },
  brand: { color: T.white, fontSize: 15, fontWeight: "900" },
  brandLine: { color: "rgba(255,255,255,0.75)", fontSize: 10, fontWeight: "600", marginTop: 1 },
  marketBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
  },
  marketBtnText: { color: T.forest, fontSize: 13, fontWeight: "800" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.yellow,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: 130,
    minHeight: 44,
  },
  addBtnText: { color: T.ink, fontSize: 11, fontWeight: "900" },
  body: { flex: 1, backgroundColor: "#F4F6F5" },
  bodyContent: { padding: 16, paddingBottom: 28, backgroundColor: "#F4F6F5" },
  pageHead: { marginBottom: 10 },
  pageHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  pageHeadText: { flex: 1, minWidth: 0 },
  pageHeadAction: { flexShrink: 0 },
  pageTitle: { fontSize: 20, fontWeight: "900", color: T.ink },
  pageSub: { marginTop: 2, fontSize: 13, color: T.muted, fontWeight: "600" },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: RESTAURANT_COLORS.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: RESTAURANT_COLORS.border,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 6,
    minHeight: 44,
  },
  tabOn: {},
  tabIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIconWrapOn: { backgroundColor: "rgba(0,138,54,0.12)" },
  tabLabel: { color: T.ink, fontSize: 10, fontWeight: "700" },
  tabLabelOn: { color: RESTAURANT_COLORS.primary },
  badge: {
    position: "absolute",
    top: -2,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: RESTAURANT_COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: "#fff", fontSize: 9, fontWeight: "900" },
});
