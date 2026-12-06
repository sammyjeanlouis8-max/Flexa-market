import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useTabContentPaddingBottom } from "@/hooks/useTabContentInsets";

type Link = { label: string; href: string; icon: keyof typeof Feather.glyphMap; section: string };

const LINKS: Link[] = [
  { section: "Sell", label: "Add a product", href: "/sell", icon: "plus-square" },
  { section: "Sell", label: "My videos", href: "/my-videos", icon: "video" },
  { section: "Sell", label: "My boosts", href: "/my-boosts", icon: "zap" },
  { section: "Sell", label: "My Drafts", href: "/my-drafts", icon: "file-text" },
  { section: "Sell", label: "My listings", href: "/my-listings", icon: "package" },
  { section: "Sell", label: "Analytics & Statistics", href: "/analytics", icon: "bar-chart-2" },
  { section: "Account", label: "Profile & Identity", href: "/edit-profile", icon: "user" },
  { section: "Account", label: "Country & Region", href: "/settings", icon: "globe" },
  { section: "Account", label: "Security & Login", href: "/settings/security", icon: "lock" },
  { section: "Account", label: "Delivery addresses", href: "/addresses", icon: "map-pin" },
  { section: "Account", label: "Orders & delivery tracking", href: "/orders", icon: "truck" },
  { section: "Account", label: "Notifications", href: "/notifications", icon: "bell" },
  { section: "Account", label: "Privacy", href: "/settings/privacy", icon: "eye-off" },
  { section: "Account", label: "Appearance & Accessibility", href: "/settings", icon: "sliders" },
  { section: "Support", label: "Help & Support", href: "/settings/help", icon: "help-circle" },
  { section: "Support", label: "Settings", href: "/settings", icon: "settings" },
  { section: "Support", label: "Delete account", href: "/delete-account", icon: "trash-2" },
];

export default function ProfileTab() {
  const insets = useSafeAreaInsets();
  const padBottom = useTabContentPaddingBottom(32);
  const router = useRouter();
  const { user, token, logout, isLoading } = useAuth();
  const { country } = useMarketplace();
  const avatar = resolveMediaUrl((user as any)?.avatar || (user as any)?.photoUrl);
  const verified = user?.kycStatus === "approved";

  const sections = ["Sell", "Account", "Support"] as const;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: padBottom }}
      testID="account-tab"
    >
      <Text style={styles.title}>My Account</Text>

      {isLoading ? (
        <Text style={styles.muted}>Loading…</Text>
      ) : user && token ? (
        <View style={styles.card}>
          <View style={styles.identity}>
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarPh]}>
                <Feather name="user" size={28} color="#94A3B8" />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>
                {user.name} {verified ? <Text style={styles.verified}>✓</Text> : null}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {user.email}
              </Text>
              <Text style={styles.meta}>
                Country & Region: {user.country ?? country}
                {user.city ? ` · ${user.city}` : ""}
              </Text>
              <Text style={styles.verifyStatus}>
                {verified ? "Identity verified" : "Verification pending or incomplete"}
              </Text>
            </View>
          </View>
          <Pressable style={styles.secondaryBtn} onPress={() => logout()} testID="account-sign-out">
            <Text style={styles.secondaryBtnText}>Sign out</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.name}>Welcome to Flexa Market</Text>
          <Text style={styles.muted}>
            Sign in to buy, sell, chat, and track orders in {country}.
          </Text>
          <Pressable testID="auto-profile-0fb96df0" style={styles.primaryBtn} onPress={() => router.push("/auth/login")}>
            <Text style={styles.primaryBtnText}>Sign in</Text>
          </Pressable>
          <Pressable testID="auto-profile-806b9a35" style={styles.linkBtn} onPress={() => router.push("/auth/register")}>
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
              {items.map((item) => (
                <Pressable testID="auto-profile-edd3eb32"
                  key={item.href + item.label}
                  style={styles.row}
                  onPress={() => {
                    if (!token && item.href !== "/settings" && item.href !== "/settings/help") {
                      router.push("/auth/login");
                      return;
                    }
                    router.push(item.href as any);
                  }}
                >
                  <View style={styles.rowLeft}>
                    <Feather name={item.icon} size={18} color="#0F172A" />
                    <Text style={styles.rowLabel}>{item.label}</Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94A3B8" />
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 14,
    letterSpacing: -0.3,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 6,
    marginBottom: 16,
  },
  identity: { flexDirection: "row", gap: 12, alignItems: "center" },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#E2E8F0" },
  avatarPh: { alignItems: "center", justifyContent: "center" },
  name: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  verified: { color: "#059669", fontWeight: "900" },
  email: { fontSize: 14, color: "#475569" },
  meta: { fontSize: 13, color: "#94A3B8", marginTop: 2 },
  verifyStatus: { fontSize: 12, color: "#0F766E", fontWeight: "600", marginTop: 4 },
  muted: { fontSize: 14, color: "#64748B", lineHeight: 20 },
  primaryBtn: {
    marginTop: 10,
    height: 48,
    borderRadius: 999,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondaryBtn: {
    marginTop: 10,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { color: "#0F172A", fontWeight: "700" },
  linkBtn: { marginTop: 8, alignItems: "center", paddingVertical: 8 },
  linkBtnText: { color: "#F97316", fontWeight: "700" },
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
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 },
  rowLabel: { fontSize: 15, fontWeight: "600", color: "#0F172A", flexShrink: 1 },
});
