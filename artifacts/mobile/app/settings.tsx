import { deliverySettingsCopy } from "../../../lib/marketplace-policy/market-delivery-settings";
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
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  MARKETPLACE_ALL_COUNTRIES,
  isMarketplaceAllCountries,
  useMarketplace,
} from "@/context/MarketplaceContext";
import { useTheme } from "@/context/ThemeContext";
import { fillI18n } from "@/lib/i18nLabel";
import { hasMinRole } from "@/lib/adminAccess";
import {
  canAdminSelectAllCountries,
  isSuperAdminUser,
} from "@/lib/adminCountryAccess";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { resolveMediaUrl } from "@/lib/mediaUrl";

type Row = { labelKey: string; valueKey: string; href: string; icon: keyof typeof Feather.glyphMap };

const ACCOUNT_ROWS: Row[] = [
  { labelKey: "settings_profileIdentity", valueKey: "settings_profileIdentitySub", href: "/edit-profile", icon: "user" },
  { labelKey: "settings_securityLogin", valueKey: "settings_securityLoginSub", href: "/settings/security", icon: "lock" },
  { labelKey: "settings_addresses", valueKey: "settings_addressesSub", href: "/addresses", icon: "map-pin" },
  { labelKey: "sellerDeliverySettings", valueKey: "sellerDeliverySettingsSub", href: "/settings/delivery", icon: "truck" },
  { labelKey: "settings_addProduct", valueKey: "settings_addProductSub", href: "/sell", icon: "plus-square" },
  { labelKey: "settings_myVideos", valueKey: "settings_myVideosSub", href: "/my-videos", icon: "video" },
  { labelKey: "settings_myBoosts", valueKey: "settings_myBoostsSub", href: "/my-boosts", icon: "zap" },
  { labelKey: "settings_myDrafts", valueKey: "settings_myDraftsSub", href: "/my-drafts", icon: "file-text" },
  { labelKey: "settings_myListings", valueKey: "settings_myListingsSub", href: "/my-listings", icon: "package" },
  { labelKey: "settings_analytics", valueKey: "settings_analyticsSub", href: "/analytics", icon: "bar-chart-2" },
];

const PREF_ROWS: Row[] = [
  { labelKey: "sNotifications", valueKey: "settings_notificationsSub", href: "/settings/notifications", icon: "bell" },
  { labelKey: "settings_privacy", valueKey: "settings_privacySub", href: "/settings/privacy", icon: "eye-off" },
  { labelKey: "settings_appearance", valueKey: "settings_appearanceSub", href: "/language-picker", icon: "sliders" },
  { labelKey: "sLanguage", valueKey: "settings_languageSub", href: "/language-picker", icon: "globe" },
];

const QUICK_ACTIONS: { labelKey: string; href: string; icon: keyof typeof Feather.glyphMap }[] = [
  { labelKey: "tabSell", href: "/sell", icon: "plus-square" },
  { labelKey: "settings_myBoosts", href: "/my-boosts", icon: "zap" },
  { labelKey: "ordersTitle", href: "/orders", icon: "package" },
  { labelKey: "settings_payments", href: "/settings/payments", icon: "credit-card" },
];

const SUPPORT_ROWS: Row[] = [
  { labelKey: "sHelpSupport", valueKey: "settings_helpSub", href: "/settings/help", icon: "help-circle" },
  { labelKey: "settings_ordersTrack", valueKey: "settings_ordersTrackSub", href: "/orders", icon: "truck" },
  { labelKey: "settings_payments", valueKey: "settings_paymentsSub", href: "/settings/payments", icon: "credit-card" },
  { labelKey: "settings_delete", valueKey: "settings_deleteSub", href: "/delete-account", icon: "trash-2" },
];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { t, lang } = useLanguage();
  const deliveryCopy = deliverySettingsCopy(lang);
  const { country, setCountry, isAllCountries } = useMarketplace();
  const { isDark, toggleDark } = useTheme();
  const [open, setOpen] = useState(false);
  const avatar = resolveMediaUrl((user as any)?.avatar || (user as any)?.photoUrl);
  const verified = user?.kycStatus === "approved";
  // All users (guests, shoppers, admins, superadmins) may switch storefront browsing country.
  // Account registration country remains unchanged on the user profile.
  const canSwitchMarket = true;
  const isStaff = hasMinRole(user, "moderator");
  const canAllCountries =
    canAdminSelectAllCountries(user) || isSuperAdminUser(user);
  const allCountriesOn = isAllCountries || isMarketplaceAllCountries(country);
  const countryLabel = allCountriesOn
    ? `🌍 ${t("settings_allCountries")}`
    : `${COUNTRY_FLAGS[country] ?? ""} ${country}`.trim();
  const heroMarketLabel = canSwitchMarket
    ? countryLabel.replace(/^🌍\s*/, "")
    : String(user?.country || country || "Haiti");

  const renderRows = (rows: Row[]) =>
    rows.map((item) => (
      <Pressable
        testID={item.href === "/settings/delivery" ? "seller-delivery-settings" : "auto-settings-91e21bdb"}
        key={item.href + item.labelKey}
        style={styles.row}
        onPress={() => router.push(item.href as any)}
      >
        <View style={styles.iconBox}>
          <Feather name={item.icon} size={16} color={colors.flexaGreen} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.label}>{item.href === "/settings/delivery" ? deliveryCopy.title : t(item.labelKey)}</Text>
          <Text style={styles.value}>{item.href === "/settings/delivery" ? deliveryCopy.subtitle : t(item.valueKey)}</Text>
        </View>
        <Feather name="chevron-right" size={18} color="#94A3B8" />
      </Pressable>
    ));

  return (
    <View style={styles.root}>
      <AppHeader title={t("mySettings")} showBack showMenu={false} showBell={false} showCart={false} showProfile={false} />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {user ? (
          <View style={styles.hero}>
            <View style={styles.heroDecorA} />
            <View style={styles.heroDecorB} />
            <View style={styles.heroProfileRow}>
              {avatar ? (
                <Image source={{ uri: avatar }} style={styles.heroAvatar} contentFit="cover" />
              ) : (
                <View style={[styles.heroAvatar, styles.avatarPh]}>
                  <Feather name="user" size={24} color="rgba(255,255,255,0.7)" />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.heroName} numberOfLines={1}>
                  {user.name || t("settings_accountFallback")}
                  {verified ? " ✓" : ""}
                </Text>
                {user.email ? (
                  <Text style={styles.heroEmail} numberOfLines={1}>
                    {user.email}
                  </Text>
                ) : null}
                <Text style={styles.heroMeta}>
                  {verified ? t("verified") : t("notVerified")} · {heroMarketLabel}
                  {user.country && !allCountriesOn && user.country !== country
                    ? ` ${fillI18n(t("settings_profileCountry"), { country: user.country })}`
                    : ""}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.quickGrid}>
          {QUICK_ACTIONS.map((action) => (
            <Pressable
              key={action.href}
              style={styles.quickTile}
              onPress={() => router.push(action.href as any)}
            >
              <View style={styles.quickIcon}>
                <Feather name={action.icon} size={18} color={colors.flexaGreen} />
              </View>
              <Text style={styles.quickLabel}>{t(action.labelKey)}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.groupCard}>
          <Text style={styles.section}>{t("settings_countryRegion")}</Text>
          <Pressable
            testID="auto-settings-9d80ab01"
            style={styles.row}
            onPress={() => {
              if (canSwitchMarket) setOpen(true);
            }}
            disabled={!canSwitchMarket}
          >
            <View style={styles.iconBox}>
              <Feather name="globe" size={16} color={colors.flexaGreen} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>
                {canSwitchMarket ? t("settings_browseMarket") : t("settings_countryRegion")}
              </Text>
              <Text style={styles.value}>{countryLabel}</Text>
            </View>
            {canSwitchMarket ? (
              <Feather name="chevron-right" size={18} color="#94A3B8" />
            ) : null}
          </Pressable>
        </View>

        <View style={styles.groupCard}>
          <Text style={styles.section}>{t("sAccount")}</Text>
          {renderRows(ACCOUNT_ROWS)}
        </View>

        <View style={styles.groupCard}>
          <Text style={styles.section}>{t("sPreferences")}</Text>
          {renderRows(PREF_ROWS)}
          <Pressable testID="auto-settings-332c36b2" style={styles.row} onPress={() => toggleDark()}>
            <View style={styles.iconBox}>
              <Feather name={isDark ? "sun" : "moon"} size={16} color={colors.flexaGreen} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t("sDarkMode")}</Text>
              <Text style={styles.value}>{isDark ? t("settings_darkOn") : t("settings_darkOff")}</Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.groupCard}>
          <Text style={styles.section}>{t("sSupport")}</Text>
          {renderRows(SUPPORT_ROWS)}
        </View>

        {user ? (
          <Pressable testID="auto-settings-f13292c9"
            style={styles.signOut}
            onPress={async () => {
              await logout();
              router.replace("/");
            }}
          >
            <Feather name="log-out" size={16} color="#EF4444" />
            <Text style={styles.signOutText}>{t("sLogout")}</Text>
          </Pressable>
        ) : null}

        <Text style={styles.hint}>
          {t("settings_hintWallet")}
          {canAllCountries
            ? ` ${t("settings_hintSuperAdmin")}`
            : isStaff
              ? ` ${t("settings_hintStaff")}`
              : ""}
        </Text>
      </ScrollView>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable testID="auto-settings-fa270bba" style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.sheetTitle}>{t("settings_countryRegion")}</Text>
            <FlatList
              data={SUPPORTED_COUNTRIES}
              keyExtractor={(item) => item}
              style={styles.countryList}
              ListHeaderComponent={
                canAllCountries ? (
                  <Pressable
                    testID="settings-country-all"
                    style={styles.countryRow}
                    onPress={async () => {
                      await setCountry(MARKETPLACE_ALL_COUNTRIES);
                      setOpen(false);
                    }}
                  >
                    <Text style={styles.flag}>🌍</Text>
                    <Text style={styles.countryName}>{t("settings_allCountries")}</Text>
                    {allCountriesOn ? (
                      <Feather name="check" size={18} color="#F97316" />
                    ) : null}
                  </Pressable>
                ) : null
              }
              renderItem={({ item }) => {
                const selected =
                  !allCountriesOn &&
                  item.toLowerCase() === String(country || "").toLowerCase();
                return (
                  <Pressable
                    testID={`settings-country-${item.replace(/\s+/g, "-").toLowerCase()}`}
                    style={styles.countryRow}
                    onPress={async () => {
                      await setCountry(item);
                      setOpen(false);
                    }}
                  >
                    <Text style={styles.flag}>{COUNTRY_FLAGS[item]}</Text>
                    <Text style={styles.countryName}>{item}</Text>
                    {selected ? (
                      <Feather name="check" size={18} color="#F97316" />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  hero: {
    borderRadius: colors.radius + 4,
    padding: 16,
    marginBottom: 14,
    overflow: "hidden",
    backgroundColor: colors.flexaGreenDeep,
  },
  heroDecorA: {
    position: "absolute",
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "rgba(255,255,255,0.08)",
    top: -20,
    right: -8,
  },
  heroDecorB: {
    position: "absolute",
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(255,255,255,0.06)",
    bottom: 8,
    left: 12,
  },
  heroProfileRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  heroAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  avatarPh: { alignItems: "center", justifyContent: "center" },
  heroName: { fontSize: 18, fontWeight: "900", color: "#fff" },
  heroEmail: { fontSize: 13, color: "rgba(255,255,255,0.85)", marginTop: 2, fontWeight: "600" },
  heroMeta: { fontSize: 12, color: "rgba(255,255,255,0.72)", marginTop: 4, fontWeight: "600" },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 14,
  },
  quickTile: {
    width: "48%",
    flexGrow: 1,
    flexBasis: "46%",
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    gap: 8,
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: { fontSize: 14, fontWeight: "800", color: colors.light.text },
  groupCard: {
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 12,
    marginBottom: 12,
  },
  section: {
    marginTop: 4,
    marginBottom: 8,
    marginLeft: 4,
    fontSize: 11,
    fontWeight: "800",
    color: colors.flexaEmerald,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.light.secondary,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    marginBottom: 8,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 14, fontWeight: "700", color: colors.light.text },
  value: { fontSize: 12, color: colors.light.mutedForeground, marginTop: 2 },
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
  countryList: { flexGrow: 0 },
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
