/**
 * Flexa Wholesale immersive shell — Ultra Pro Max header + bottom nav.
 * Admin tab is staff-gated via canAccessWholesaleAdmin.
 */
import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { type ReactNode, useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { WHOLESALE_UI } from "@/lib/wholesaleHomeLayout";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

type Tab = {
  key: string;
  labelKey: string;
  fallback: string;
  icon: keyof typeof Feather.glyphMap;
  href: string;
  match: (p: string) => boolean;
};

/** Alibaba 5-tab chrome: Accueil · Local · Messagerie · Commandes · Compte.
 *  Fabricants stays in top mode tabs. Local ALWAYS opens Flexa Market. */
const TABS: Tab[] = [
  {
    key: "home",
    labelKey: "wholesale_tabHome",
    fallback: "Accueil",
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
    // Never highlighted inside Wholesale — Local exits to Flexa Market.
    match: () => false,
  },
  {
    key: "chat",
    labelKey: "wholesale_tabChat",
    fallback: "Messagerie",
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
    fallback: "Commandes",
    icon: "shopping-cart",
    href: "/wholesale/orders",
    match: (p) => p.startsWith("/wholesale/orders"),
  },
  {
    key: "account",
    labelKey: "wholesale_tabAccount",
    fallback: "Compte",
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

/** Top-level tab destinations — no back arrow. */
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

/** Fallback when the nav stack cannot go back. */
function wholesaleBackFallback(pathname: string): string {
  if (pathname.startsWith("/wholesale/seller/")) return "/wholesale/seller";
  if (pathname.startsWith("/wholesale/admin/")) return "/wholesale/admin";
  if (pathname.startsWith("/wholesale/products/")) return "/wholesale";
  if (pathname.startsWith("/wholesale/stores/")) return "/wholesale/stores";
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
  showHeaderSell,
  showBack,
  backHref,
  onBackPress,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  scroll?: boolean;
  /** Yellow Sell CTA — defaults off on seller/admin routes to leave room for Back. */
  showHeaderSell?: boolean;
  /** Override auto back visibility (nested screens show Back by default). */
  showBack?: boolean;
  /** Force a specific back destination instead of router.back() / auto fallback. */
  backHref?: string;
  /** Return true to consume the back press (e.g. close an inline form first). */
  onBackPress?: () => boolean | void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLanguage();
  const showSubtitle = width >= 430;
  const tabs = useMemo(() => TABS, []);
  const onSellerOrAdmin =
    pathname.startsWith("/wholesale/seller") || pathname.startsWith("/wholesale/admin");
  const sellVisible = showHeaderSell ?? !onSellerOrAdmin;
  const backVisible = showBack ?? !isWholesaleTabRoot(pathname);

  const onBack = () => {
    if (onBackPress?.() === true) return;
    // Explicit destinations (e.g. Seller Center) use replace so Back cannot
    // stack duplicate tab roots and create navigation loops on iOS/Android.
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

  const body = scroll ? (
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.bodyContent}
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
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: T.forest }]} testID="wholesale-native-shell">
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {backVisible ? (
            <Pressable
              onPress={onBack}
              style={styles.iconBtn}
              accessibilityLabel={t("wholesale_back") || t("wholesale_backDiscover") || "Back"}
              accessibilityRole="button"
              testID="wholesale-back"
            >
              <Feather name="arrow-left" size={18} color={T.white} />
            </Pressable>
          ) : null}
          <Pressable
            style={styles.brandBlock}
            onPress={() => router.push("/wholesale")}
            accessibilityRole="header"
            testID="wholesale-brand"
          >
            <View style={styles.brandIcon}>
              <Feather name="package" size={18} color={T.forest} />
            </View>
            <View style={styles.brandTextCol}>
              <Text style={styles.brand} numberOfLines={1}>
                {t("wholesale_brand") || "Flexa Wholesale"}
              </Text>
              {showSubtitle ? (
                <Text style={styles.brandLine} numberOfLines={1}>
                  {t("wholesale_brandSubtitle") || "Wholesale · Suppliers"}
                </Text>
              ) : null}
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.replace("/(tabs)")}
            style={styles.marketBtn}
            accessibilityLabel={t("wholesale_market") || "Market"}
            testID="wholesale-exit-to-market"
          >
            <Feather name="home" size={13} color={T.forest} />
            <Text style={styles.marketBtnText}>{t("wholesale_market") || "Market"}</Text>
          </Pressable>
          {sellVisible ? (
            <Pressable
              onPress={() => router.push("/wholesale/seller/new")}
              style={styles.sellBtn}
              accessibilityLabel={t("wholesale_sellWholesale") || "Sell Wholesale"}
              testID="wholesale-sell-cta"
            >
              <Feather name="plus" size={14} color={T.forest} />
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
              style={[styles.tab, on && styles.tabOn]}
              testID={
                tab.key === "local"
                  ? "wholesale-nav-local-market"
                  : `wholesale-tab-${tab.key}`
              }
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.tabIconWrap, on && styles.tabIconWrapOn]}>
                <Feather name={tab.icon} size={22} color={on ? T.white : T.muted} />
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
    minHeight: WHOLESALE_UI.headerHeight,
    justifyContent: "center",
  },
  headerRow: {
    minHeight: WHOLESALE_UI.headerHeight,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  brandBlock: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  brandTextCol: { flex: 1, minWidth: 0 },
  brandIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  brand: { color: T.white, fontSize: 15, fontWeight: "800", letterSpacing: -0.3 },
  brandLine: { color: "rgba(255,255,255,0.78)", fontSize: 9, fontWeight: "600", marginTop: 1 },
  marketBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 10,
    flexShrink: 0,
  },
  marketBtnText: { color: T.forest, fontSize: 11, fontWeight: "800" },
  sellBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 10,
    flexShrink: 0,
  },
  sellBtnText: { color: T.forest, fontSize: 11, fontWeight: "800" },
  bodyWrap: { flex: 1, backgroundColor: T.mintSoft },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 28 },
  pageHead: { marginBottom: 12 },
  pageTitle: { fontSize: 20, fontWeight: "800", color: T.ink, letterSpacing: -0.3 },
  pageSub: { marginTop: 4, fontSize: 13, color: T.muted, fontWeight: "500" },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: T.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
    paddingTop: 6,
    paddingHorizontal: 2,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 4,
    minHeight: WHOLESALE_UI.touchTargetMin,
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
  tabLabel: { color: T.muted, fontSize: 11, fontWeight: "700" },
  tabLabelOn: { color: T.forest },
});
