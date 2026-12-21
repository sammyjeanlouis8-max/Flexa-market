import { Image } from "expo-image";
/**
 * Flexa Wholesale immersive shell — compact green header + bottom nav.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, usePathname, useRouter } from "expo-router";
import React, { type ReactNode, useMemo } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { WHOLESALE_UI } from "@/lib/wholesaleHomeLayout";
import { WHOLESALE_COLORS, wholesaleTheme as T } from "@/lib/wholesaleTheme";

type Tab = {
  key: string;
  labelKey: string;
  fallback: string;
  icon: keyof typeof Feather.glyphMap;
  href: string;
  match: (p: string) => boolean;
};

/** Home · Local · Messages · Orders · Account */
const TABS: Tab[] = [
  {
    key: "home",
    labelKey: "wholesale_tabHome",
    fallback: "Home",
    icon: "home",
    href: "/wholesale",
    match: (p) =>
      p === "/wholesale"
      || p === "/wholesale/"
      || p.startsWith("/wholesale/featured")
      || p.startsWith("/wholesale/recent")
      || p.startsWith("/wholesale/help")
      || p.startsWith("/wholesale/products")
      || p.startsWith("/wholesale/categories")
      || p.startsWith("/wholesale/search")
      || p.startsWith("/wholesale/warehouses")
      || p.startsWith("/wholesale/stores")
      || p.startsWith("/wholesale/map"),
  },
  {
    key: "local",
    labelKey: "wholesale_tabLocal",
    fallback: "Local",
    icon: "shopping-bag",
    href: "/(tabs)",
    match: () => false,
  },
  {
    key: "chat",
    labelKey: "wholesale_tabChat",
    fallback: "Messages",
    icon: "message-circle",
    href: "/wholesale/inquiries",
    match: (p) =>
      p.startsWith("/wholesale/inquiries")
      || p.startsWith("/wholesale/favorites")
      || p.startsWith("/wholesale/deals")
      || p.startsWith("/wholesale/quotes")
      || p.startsWith("/wholesale/notifications"),
  },
  {
    key: "orders",
    labelKey: "wholesale_tabOrders",
    fallback: "Orders",
    icon: "shopping-cart",
    href: "/wholesale/orders",
    match: (p) => p.startsWith("/wholesale/orders"),
  },
  {
    key: "account",
    labelKey: "wholesale_tabAccount",
    fallback: "Account",
    icon: "user",
    href: "/wholesale/seller",
    match: (p) =>
      p.startsWith("/wholesale/seller")
      || p.startsWith("/wholesale/verification")
      || p.startsWith("/wholesale/admin")
      || p.includes("/profile")
      || p.includes("/account"),
  },
];

function isWholesaleTabRoot(pathname: string): boolean {
  const p = pathname.replace(/\/$/, "") || "/wholesale";
  return (
    p === "/wholesale"
    || p === "/wholesale/categories"
    || p === "/wholesale/warehouses"
    || p === "/wholesale/inquiries"
    || p === "/wholesale/orders"
    || p === "/wholesale/seller"
    || p === "/wholesale/admin"
  );
}

function wholesaleBackFallback(pathname: string): string {
  if (pathname.startsWith("/wholesale/seller/")) return "/wholesale/seller";
  if (pathname.startsWith("/wholesale/admin/")) return "/wholesale/admin";
  if (pathname.startsWith("/wholesale/products/")) return "/wholesale";
  if (pathname.startsWith("/wholesale/stores/")) return "/wholesale";
  if (pathname.startsWith("/wholesale/orders/")) return "/wholesale/orders";
  if (pathname.startsWith("/wholesale/payments/")) return "/wholesale/quotes";
  if (pathname.startsWith("/wholesale/quotes/")) return "/wholesale/quotes";
  if (pathname.startsWith("/wholesale/search")) return "/wholesale";
  if (pathname.startsWith("/wholesale/categories/")) return "/wholesale/categories";
  if (pathname.startsWith("/wholesale/verification")) return "/wholesale/seller";
  return "/wholesale";
}

export function WholesaleShell({
  children,
  title,
  subtitle,
  headerRight,
  scroll = true,
  showHeaderSell = false,
  showBack,
  backHref,
  onBackPress,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  scroll?: boolean;
  /** Sell CTA — off by default; creation lives in seller profile. */
  showHeaderSell?: boolean;
  showBack?: boolean;
  backHref?: string;
  onBackPress?: () => boolean | void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const pathname = usePathname();
  const { t, tx } = useLanguage();
  const compactHeader = width - insets.left - insets.right < (headerRight ? 480 : 360);
  const showSubtitle = width >= 430 && !compactHeader;
  const tabs = useMemo(() => TABS, []);
  const backVisible = showBack ?? !isWholesaleTabRoot(pathname);

  const onBack = () => {
    if (onBackPress?.() === true) return;
    if (backHref) {
      router.replace(backHref as any);
      return;
    }
    if (
      typeof (router as { canGoBack?: () => boolean }).canGoBack === "function"
      && (router as { canGoBack: () => boolean }).canGoBack()
    ) {
      router.back();
      return;
    }
    router.replace(wholesaleBackFallback(pathname) as any);
  };

  useFocusEffect(React.useCallback(() => {
    if (!/^\/wholesale\/(products|stores)\//.test(pathname)) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (router.canGoBack()) return false;
      router.replace("/wholesale");
      return true;
    });
    return () => subscription.remove();
  }, [pathname, router]));

  const body = scroll ? (
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.bodyContent}
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {(title || subtitle) && (
        <View style={styles.pageHead}>
          {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
          {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
        </View>
      )}
      {children}
    </ScrollView>
  ) : (
    <View style={styles.body}>
      {(title || subtitle) && (
        <View style={[styles.pageHead, { paddingHorizontal: 16 }]}>
          {title ? <Text style={styles.pageTitle}>{title}</Text> : null}
          {subtitle ? <Text style={styles.pageSub}>{subtitle}</Text> : null}
        </View>
      )}
      {children}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, backgroundColor: WHOLESALE_COLORS.primary }]} testID="wholesale-native-shell">
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {backVisible ? (
            <Pressable
              hitSlop={2}
              onPress={onBack}
              style={styles.iconBtn}
              accessibilityLabel={t("wholesale_back") || t("wholesale_backDiscover") || "Back"}
              accessibilityRole="button"
              testID="wholesale-back"
            >
              <Feather name="arrow-left" size={18} color={T.white} />
            </Pressable>
          ) : null}
          {!compactHeader && <Image source={require("../../assets/images/flexa-logo-v2.png")} style={{width:32,height:32}} contentFit="contain" />}
          <Pressable
            style={styles.brandBlock}
            onPress={() => router.push("/wholesale")}
            accessibilityRole="header"
            testID="wholesale-brand"
          >
            <Text style={styles.headerTitle} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
              {t("wholesale_brand") || "Flexa Wholesale"}
            </Text>
            {showSubtitle ? (
              <Text style={styles.brandLine} numberOfLines={1}>
                {t("wholesale_brandSubtitle") || "Wholesale · Suppliers"}
              </Text>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => router.replace("/(tabs)")}
            style={[styles.marketButton, compactHeader && { width: 44, paddingHorizontal: 0 }]}
            accessibilityRole="button"
            accessibilityLabel={t("wholesale_market") || "Flexa Market"}
            testID="wholesale-exit-to-market"
          >
            <Feather name="shopping-bag" size={16} color={T.white} />
            {!compactHeader && <Text style={styles.marketButtonText}>{t("wholesale_market") || "Flexa Market"}</Text>}
          </Pressable>
          {showHeaderSell ? (
            <Pressable
              onPress={() => router.push("/wholesale/seller/new")}
              style={styles.sellBtn}
              accessibilityLabel={t("wholesale_sellWholesale") || "Sell Wholesale"}
              testID="wholesale-sell-cta"
            >
              <Feather name="plus" size={14} color={T.white} />
              <Text style={styles.sellBtnText} numberOfLines={1}>
                {t("wholesale.home.add") || t("wholesale_addProduct") || "Add"}
              </Text>
            </Pressable>
          ) : null}
          {headerRight}
        </View>
      </View>
      <View style={styles.bodyWrap}>{body}</View>
      <View
        style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 8) }]}
        testID="wholesale-bottom-nav"
      >
        {tabs.map((tab) => {
          const on = tab.match(pathname);
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                if (tab.key === "local") {
                  router.replace("/(tabs)" as any);
                  return;
                }
                router.push(tab.href as any);
              }}
              style={styles.tab}
              testID={
                tab.key === "local"
                  ? "wholesale-nav-local-market"
                  : `wholesale-tab-${tab.key}`
              }
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Feather name={tab.icon} size={22} color={on ? WHOLESALE_COLORS.primary : "#667085"} />
              <Text style={[styles.tabLabel, on && styles.tabLabelActive]} numberOfLines={1}>
                {tx(tab.labelKey, tab.fallback)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHOLESALE_COLORS.softBackground },
  header: {
    minHeight: WHOLESALE_UI.headerHeight,
    backgroundColor: WHOLESALE_COLORS.primary,
    justifyContent: "center",
  },
  headerRow: {
    minHeight: WHOLESALE_UI.headerHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    gap: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  brandBlock: { flex: 1, minWidth: 0 },
  headerTitle: {
    flexShrink: 1,
    color: WHOLESALE_COLORS.white,
    fontSize: 21,
    fontWeight: "800",
  },
  brandLine: { color: "rgba(255,255,255,0.78)", fontSize: 11, fontWeight: "600", marginTop: 1 },
  marketButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.white,
    borderRadius: 24,
    paddingHorizontal: 12,
    minHeight: 44,
    flexShrink: 0,
  },
  marketButtonText: {
    color: WHOLESALE_COLORS.white,
    fontWeight: "700",
    fontSize: 13,
  },
  sellBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.white,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 18,
    flexShrink: 0,
  },
  sellBtnText: { color: WHOLESALE_COLORS.white, fontSize: 11, fontWeight: "800" },
  bodyWrap: { flex: 1, backgroundColor: WHOLESALE_COLORS.softBackground },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 28 },
  pageHead: { marginBottom: 12 },
  pageTitle: { fontSize: 20, fontWeight: "800", color: WHOLESALE_COLORS.text, letterSpacing: -0.3 },
  pageSub: { marginTop: 4, fontSize: 13, color: WHOLESALE_COLORS.secondaryText, fontWeight: "500" },
  bottomNav: {
    backgroundColor: WHOLESALE_COLORS.white,
    borderTopWidth: 1,
    borderTopColor: WHOLESALE_COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingHorizontal: 2,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    gap: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#667085",
  },
  tabLabelActive: {
    color: WHOLESALE_COLORS.primary,
    fontWeight: "800",
  },
});
