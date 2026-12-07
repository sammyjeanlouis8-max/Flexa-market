import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";
import { COUNTRY_FLAGS } from "@/lib/countries";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type Link = {
  label: string;
  href: string;
  icon: keyof typeof Feather.glyphMap;
  section: string;
  tone: keyof typeof TONE_BG;
};

const TONE_BG = {
  emerald: { bg: "#ECFDF5", fg: "#065F46" },
  blue: { bg: "#EFF6FF", fg: "#1D4ED8" },
  amber: { bg: "#FFFBEB", fg: "#B45309" },
  violet: { bg: "#F5F3FF", fg: "#6D28D9" },
  rose: { bg: "#FFF1F2", fg: "#E11D48" },
  slate: { bg: "#F1F5F9", fg: "#475569" },
  orange: { bg: "#FFF7ED", fg: "#C2410C" },
} as const;

const LINKS: Link[] = [
  { section: "Sell", label: "Add a product", href: "/sell", icon: "plus-square", tone: "emerald" },
  { section: "Sell", label: "My videos", href: "/my-videos", icon: "video", tone: "violet" },
  { section: "Sell", label: "My boosts", href: "/my-boosts", icon: "zap", tone: "orange" },
  { section: "Sell", label: "My Drafts", href: "/my-drafts", icon: "file-text", tone: "violet" },
  { section: "Sell", label: "My listings", href: "/my-listings", icon: "package", tone: "amber" },
  { section: "Sell", label: "Analytics & Statistics", href: "/analytics", icon: "bar-chart-2", tone: "blue" },
  { section: "Account", label: "Profile & Identity", href: "/edit-profile", icon: "user", tone: "blue" },
  { section: "Account", label: "Country & Region", href: "/settings", icon: "globe", tone: "emerald" },
  { section: "Account", label: "Security & Login", href: "/settings/security", icon: "lock", tone: "violet" },
  { section: "Account", label: "Delivery addresses", href: "/addresses", icon: "map-pin", tone: "blue" },
  { section: "Account", label: "Orders & delivery tracking", href: "/orders", icon: "truck", tone: "emerald" },
  { section: "Account", label: "My Favorites", href: "/favorites", icon: "heart", tone: "rose" },
  { section: "Account", label: "Notifications", href: "/notifications", icon: "bell", tone: "amber" },
  { section: "Account", label: "Privacy", href: "/settings/privacy", icon: "eye-off", tone: "slate" },
  { section: "Account", label: "Appearance & Accessibility", href: "/settings", icon: "sliders", tone: "slate" },
  { section: "Support", label: "Help & Support", href: "/settings/help", icon: "help-circle", tone: "blue" },
  { section: "Support", label: "Settings", href: "/settings", icon: "settings", tone: "slate" },
  { section: "Support", label: "Delete account", href: "/delete-account", icon: "trash-2", tone: "rose" },
];

export default function ProfileTab() {
  const insets = useSafeAreaInsets();
  const padBottom = useTabContentPaddingBottom(32);
  const router = useRouter();
  const { user, token, logout, isLoading } = useAuth();
  const { country } = useMarketplace();
  const { t } = useLanguage();
  const avatar = resolveMediaUrl((user as any)?.avatar || (user as any)?.photoUrl || user?.avatarUrl);
  const verified = user?.kycStatus === "approved";

  const stats = useMemo(() => {
    if (!user) return null;
    const u = user as unknown as Record<string, unknown>;
    const rows: { label: string; value: string }[] = [];
    if (typeof u.listingCount === "number") {
      rows.push({ label: t("listingsCount"), value: String(u.listingCount) });
    }
    if (typeof u.rating === "number" && u.rating > 0) {
      rows.push({ label: t("rating"), value: u.rating.toFixed(1) });
    }
    if (typeof u.reviewCount === "number" && u.reviewCount > 0) {
      rows.push({ label: t("myReviews"), value: String(u.reviewCount) });
    }
    return rows.length ? rows : null;
  }, [user, t]);

  const quickActions = useMemo(
    () => [
      { label: t("tabSell"), icon: "plus-circle" as const, href: "/sell", filled: true },
      { label: t("myOrders"), icon: "package" as const, href: "/orders", filled: false },
      { label: t("sFinances"), icon: "credit-card" as const, href: "/settings/payments", filled: false },
      { label: t("mySettings"), icon: "settings" as const, href: "/settings", filled: false },
    ],
    [t],
  );

  const sections = ["Sell", "Account", "Support"] as const;
  const countryFlag = user?.country ? (COUNTRY_FLAGS[user.country] ?? "🌍") : (COUNTRY_FLAGS[country] ?? "🌍");

  const openLink = (href: string) => {
    if (!token && href !== "/settings" && !href.startsWith("/settings/help")) {
      router.push("/auth/login");
      return;
    }
    router.push(href as any);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: padBottom }}
      testID="account-tab"
    >
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, { paddingTop: insets.top + 14 }]}
      >
        <Text style={styles.heroEyebrow}>{t("tabAccount")}</Text>
        {isLoading ? (
          <Text style={styles.heroMuted}>{t("loading")}</Text>
        ) : user && token ? (
          <View style={styles.heroBody}>
            <View style={styles.avatarRing}>
              {avatar ? (
                <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" />
              ) : (
                <View style={[styles.avatar, styles.avatarPh]}>
                  <Feather name="user" size={32} color="rgba(255,255,255,0.7)" />
                </View>
              )}
              {verified ? (
                <View style={styles.verifyBadge}>
                  <Feather name="check" size={12} color="#fff" />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.heroName} numberOfLines={1}>
                {user.name}
              </Text>
              <Text style={styles.heroEmail} numberOfLines={1}>
                {user.email}
              </Text>
              <View style={styles.locationRow}>
                <Text style={styles.locationFlag}>{countryFlag}</Text>
                <Text style={styles.heroMeta} numberOfLines={1}>
                  {user.country ?? country}
                  {user.city ? ` · ${user.city}` : ""}
                </Text>
              </View>
              <Text style={styles.verifyLine}>
                {verified ? t("verified") : t("notVerified")}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.guestHero}>
            <Text style={styles.heroName}>{t("tabAccount")}</Text>
            <Text style={styles.heroMuted}>
              Sign in to buy, sell, chat, and track orders in {country}.
            </Text>
          </View>
        )}
      </LinearGradient>

      <View style={styles.body}>
        {user && token ? (
          <>
            {stats ? (
              <View style={styles.statsRow}>
                {stats.map((s) => (
                  <View key={s.label} style={styles.statTile}>
                    <Text style={styles.statValue}>{s.value}</Text>
                    <Text style={styles.statLabel}>{s.label}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.quickGrid}>
              {quickActions.map((qa) => (
                <Pressable
                  key={qa.href}
                  testID={`profile-quick-${qa.href.replace(/\//g, "-")}`}
                  style={[styles.quickTile, qa.filled && styles.quickTileFilled]}
                  onPress={() => openLink(qa.href)}
                >
                  <Feather
                    name={qa.icon}
                    size={20}
                    color={qa.filled ? "#fff" : FOREST}
                  />
                  <Text
                    style={[styles.quickLabel, qa.filled && styles.quickLabelFilled]}
                    numberOfLines={2}
                  >
                    {qa.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={styles.signOutBtn} onPress={() => logout()} testID="account-sign-out">
              <Feather name="log-out" size={16} color="#64748B" />
              <Text style={styles.signOutText}>{t("logout")}</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.guestCard}>
            <Pressable
              testID="auto-profile-0fb96df0"
              style={styles.primaryBtn}
              onPress={() => router.push("/auth/login")}
            >
              <Text style={styles.primaryBtnText}>Sign in</Text>
            </Pressable>
            <Pressable
              testID="auto-profile-806b9a35"
              style={styles.linkBtn}
              onPress={() => router.push("/auth/register")}
            >
              <Text style={styles.linkBtnText}>Create an account</Text>
            </Pressable>
          </View>
        )}

        {sections.map((section) => {
          const items = LINKS.filter((l) => l.section === section);
          return (
            <View key={section} style={styles.block}>
              <Text style={styles.section}>{section}</Text>
              <View style={styles.list}>
                {items.map((item, idx) => {
                  const tone = TONE_BG[item.tone];
                  return (
                    <Pressable
                      testID="auto-profile-edd3eb32"
                      key={item.href + item.label}
                      style={[styles.row, idx === items.length - 1 && styles.rowLast]}
                      onPress={() => openLink(item.href)}
                    >
                      <View style={[styles.iconTile, { backgroundColor: tone.bg }]}>
                        <Feather name={item.icon} size={17} color={tone.fg} />
                      </View>
                      <Text style={styles.rowLabel}>{item.label}</Text>
                      <Feather name="chevron-right" size={18} color="#94A3B8" />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  heroBody: { flexDirection: "row", gap: 14, alignItems: "center" },
  guestHero: { gap: 6 },
  heroName: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroEmail: { fontSize: 13, color: "rgba(255,255,255,0.85)", marginTop: 2 },
  heroMeta: { fontSize: 12, color: "rgba(255,255,255,0.75)", flex: 1 },
  heroMuted: { fontSize: 14, color: "rgba(255,255,255,0.85)", lineHeight: 20 },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  locationFlag: { fontSize: 14 },
  verifyLine: {
    fontSize: 11,
    fontWeight: "700",
    color: MINT,
    marginTop: 6,
  },
  avatarRing: { position: "relative" },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
  },
  avatarPh: { alignItems: "center", justifyContent: "center" },
  verifyBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#059669",
    borderWidth: 2,
    borderColor: FOREST_DARK,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { paddingHorizontal: 16, paddingTop: 14, gap: 4 },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  statTile: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statValue: { fontSize: 18, fontWeight: "900", color: FOREST_DARK },
  statLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748B",
    marginTop: 2,
    textAlign: "center",
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  quickTile: {
    width: "47%",
    flexGrow: 1,
    minHeight: 76,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  quickTileFilled: {
    backgroundColor: FOREST_DARK,
    borderColor: FOREST_DARK,
  },
  quickLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: FOREST_DARK,
    textAlign: "center",
  },
  quickLabelFilled: { color: "#FFFFFF" },
  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    marginBottom: 8,
  },
  signOutText: { color: "#64748B", fontWeight: "700", fontSize: 14 },
  guestCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    marginBottom: 14,
    gap: 4,
  },
  primaryBtn: {
    marginTop: 6,
    height: 48,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  linkBtn: { marginTop: 8, alignItems: "center", paddingVertical: 8 },
  linkBtnText: { color: ORANGE, fontWeight: "700" },
  block: { marginBottom: 14 },
  section: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 6,
    marginLeft: 4,
  },
  list: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  rowLast: { borderBottomWidth: 0 },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { fontSize: 15, fontWeight: "600", color: "#0F172A", flex: 1 },
});