/**
 * Flexa Restaurant immersive shell — Ultra Pro Max header + bottom nav.
 */
import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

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
    fallback: "Home",
    icon: "home",
    href: "/restaurant",
    match: (p) => p === "/restaurant" || p === "/restaurant/",
  },
  {
    key: "discover",
    labelKey: "restaurant_tabDiscover",
    fallback: "Discover",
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
    fallback: "Cart",
    icon: "shopping-cart",
    href: "/restaurant/cart",
    match: (p) => p.startsWith("/restaurant/cart") || p.startsWith("/restaurant/checkout"),
  },
  {
    key: "orders",
    labelKey: "restaurant_tabOrders",
    fallback: "Orders",
    icon: "shopping-bag",
    href: "/restaurant/my-orders",
    match: (p) =>
      p.startsWith("/restaurant/my-orders")
      || p.startsWith("/restaurant/my-reservations"),
  },
  {
    key: "owner",
    labelKey: "restaurant_tabOwner",
    fallback: "Owner",
    icon: "coffee",
    href: "/restaurant/owner",
    match: (p) => p.startsWith("/restaurant/owner") || p.startsWith("/restaurant/add"),
  },
];

export function RestaurantShell({
  children,
  title,
  subtitle,
  scroll = true,
  showHeaderAdd = true,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  showHeaderAdd?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const atHome = pathname === "/restaurant" || pathname === "/restaurant/";

  const body = scroll ? (
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.bodyContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {(title || subtitle) && !atHome ? (
        <View style={styles.pageHead}>
          {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
          {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
        </View>
      ) : null}
      {children}
    </ScrollView>
  ) : (
    <View style={styles.body}>
      {(title || subtitle) && !atHome ? (
        <View style={[styles.pageHead, { paddingHorizontal: 16 }]}>
          {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
          {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="restaurant-native-shell">
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {!atHome ? (
            <Pressable
              onPress={() => router.push("/restaurant")}
              style={styles.iconBtn}
              accessibilityLabel="Back to restaurant home"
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
              <Feather name="coffee" size={16} color={T.forest} />
            </View>
            <View style={styles.brandTextCol}>
              <Text style={styles.brand} numberOfLines={1}>
                {t("restaurant_brand") || "Flexa Restaurant"}
              </Text>
              <Text style={styles.brandLine} numberOfLines={1}>
                {t("restaurant_brandSubtitle") || "Order · Discover · List Your Restaurant"}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.replace("/(tabs)")}
            style={styles.marketBtn}
            accessibilityLabel={t("restaurant_market") || "Market"}
            testID="restaurant-exit-to-market"
          >
            <Feather name="home" size={13} color={T.forest} />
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
                <Feather name={tab.icon} size={17} color={on ? T.white : T.muted} />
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
  root: { flex: 1, backgroundColor: T.mintSoft },
  header: {
    backgroundColor: T.forest,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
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
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  marketBtnText: { color: T.forest, fontSize: 11, fontWeight: "800" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.yellow,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: 130,
  },
  addBtnText: { color: T.ink, fontSize: 11, fontWeight: "900" },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 28 },
  pageHead: { marginBottom: 10 },
  pageTitle: { fontSize: 20, fontWeight: "900", color: T.ink },
  pageSub: { marginTop: 2, fontSize: 13, color: T.muted, fontWeight: "600" },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: T.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 4,
  },
  tabOn: {},
  tabIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIconWrapOn: { backgroundColor: T.forest },
  tabLabel: { color: T.muted, fontSize: 9, fontWeight: "700" },
  tabLabelOn: { color: T.forest },
});
