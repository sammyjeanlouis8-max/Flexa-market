import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useTheme } from "@/context/ThemeContext";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { resolveMediaUrl } from "@/lib/mediaUrl";

type Row = { label: string; value: string; href: string; icon: keyof typeof Feather.glyphMap };

const ACCOUNT_ROWS: Row[] = [
  { label: "Profile & Identity", value: "Edit profile & KYC", href: "/edit-profile", icon: "user" },
  { label: "Security & Login", value: "Password & recovery", href: "/settings/security", icon: "lock" },
  { label: "Delivery addresses", value: "Address book", href: "/addresses", icon: "map-pin" },
  { label: "Add a product", value: "Create a listing", href: "/sell", icon: "plus-square" },
  { label: "My videos", value: "Promotional clips", href: "/my-videos", icon: "video" },
  { label: "My boosts", value: "Active campaigns", href: "/my-boosts", icon: "zap" },
  { label: "My Drafts", value: "Unpublished listings", href: "/my-drafts", icon: "file-text" },
  { label: "My listings", value: "Manage products", href: "/my-listings", icon: "package" },
  { label: "Analytics & Statistics", value: "Seller insights", href: "/analytics", icon: "bar-chart-2" },
];

const PREF_ROWS: Row[] = [
  { label: "Notifications", value: "Push, email, SMS", href: "/settings/notifications", icon: "bell" },
  { label: "Privacy", value: "Policies & data", href: "/settings/privacy", icon: "eye-off" },
  { label: "Appearance & Accessibility", value: "Theme & text size", href: "/language-picker", icon: "sliders" },
  { label: "Language", value: "App language", href: "/language-picker", icon: "globe" },
];

const SUPPORT_ROWS: Row[] = [
  { label: "Help & Support", value: "FAQ & tickets", href: "/settings/help", icon: "help-circle" },
  { label: "Orders and delivery tracking", value: "Track purchases", href: "/orders", icon: "truck" },
  { label: "Payments", value: "Stripe & orders", href: "/settings/payments", icon: "credit-card" },
  { label: "Delete account", value: "Permanent removal", href: "/delete-account", icon: "trash-2" },
];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { country, setCountry } = useMarketplace();
  const { isDark, toggleDark } = useTheme();
  const [open, setOpen] = useState(false);
  const avatar = resolveMediaUrl((user as any)?.avatar || (user as any)?.photoUrl);
  const verified = user?.kycStatus === "approved";

  const renderRows = (rows: Row[]) =>
    rows.map((item) => (
      <Pressable testID="auto-settings-91e21bdb"
        key={item.href + item.label}
        style={styles.row}
        onPress={() => router.push(item.href as any)}
      >
        <View style={styles.iconBox}>
          <Feather name={item.icon} size={16} color="#0F766E" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.label}>{item.label}</Text>
          <Text style={styles.value}>{item.value}</Text>
        </View>
        <Feather name="chevron-right" size={18} color="#94A3B8" />
      </Pressable>
    ));

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topBar}>
        <Pressable testID="auto-settings-ecbf5b35"
          style={styles.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <Feather name="arrow-left" size={22} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {user ? (
          <View style={styles.profileCard}>
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarPh]}>
                <Feather name="user" size={26} color="#94A3B8" />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.profileName} numberOfLines={1}>
                {user.name} {verified ? "✓" : ""}
              </Text>
              <Text style={styles.profileMeta}>
                {verified ? "Verified" : "Unverified"} · {user.country ?? country}
              </Text>
            </View>
          </View>
        ) : null}

        <Text style={styles.section}>Country & Region</Text>
        <Pressable testID="auto-settings-9d80ab01" style={styles.row} onPress={() => setOpen(true)}>
          <View style={styles.iconBox}>
            <Feather name="globe" size={16} color="#0F766E" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Country & Region</Text>
            <Text style={styles.value}>
              {COUNTRY_FLAGS[country] ?? ""} {country}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>

        <Text style={styles.section}>Account</Text>
        {renderRows(ACCOUNT_ROWS)}

        <Text style={styles.section}>Preferences</Text>
        {renderRows(PREF_ROWS)}
        <Pressable testID="auto-settings-332c36b2" style={styles.row} onPress={() => toggleDark()}>
          <View style={styles.iconBox}>
            <Feather name={isDark ? "sun" : "moon"} size={16} color="#0F766E" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Dark mode</Text>
            <Text style={styles.value}>{isDark ? "On" : "Off"}</Text>
          </View>
        </Pressable>

        <Text style={styles.section}>Support</Text>
        {renderRows(SUPPORT_ROWS)}

        {user ? (
          <Pressable testID="auto-settings-f13292c9"
            style={styles.signOut}
            onPress={async () => {
              await logout();
              router.replace("/");
            }}
          >
            <Feather name="log-out" size={16} color="#EF4444" />
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        ) : null}

        <Text style={styles.hint}>
          Wallet, MonCash, FM Card, recharge and transfers are not available in the native apps.
          Guests browse the selected marketplace country; signed-in shoppers use their account country.
        </Text>
      </ScrollView>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable testID="auto-settings-fa270bba" style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.sheetTitle}>Country & Region</Text>
            <FlatList
              data={SUPPORTED_COUNTRIES}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <Pressable testID="auto-settings-d7c69e60"
                  style={styles.countryRow}
                  onPress={async () => {
                    await setCountry(item);
                    setOpen(false);
                  }}
                >
                  <Text style={styles.flag}>{COUNTRY_FLAGS[item]}</Text>
                  <Text style={styles.countryName}>{item}</Text>
                  {item === country ? <Feather name="check" size={18} color="#F97316" /> : null}
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  profileCard: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 8,
  },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#E2E8F0" },
  avatarPh: { alignItems: "center", justifyContent: "center" },
  profileName: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  profileMeta: { fontSize: 12, color: "#64748B", marginTop: 2 },
  section: {
    marginTop: 14,
    marginBottom: 6,
    marginLeft: 4,
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 8,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  value: { fontSize: 12, color: "#64748B", marginTop: 2 },
  hint: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 19,
    color: "#64748B",
  },
  signOut: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FFFFFF",
    paddingVertical: 14,
  },
  signOutText: { color: "#EF4444", fontWeight: "700" },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,0.4)",
  },
  sheet: {
    maxHeight: "70%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  flag: { fontSize: 22 },
  countryName: { flex: 1, fontSize: 16, color: "#0F172A" },
});
