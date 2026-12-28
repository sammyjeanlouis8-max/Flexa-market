/**
 * Notification preferences — GET/PUT /api/users/me/preferences
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fillI18n } from "@/lib/i18nLabel";
import * as Notifications from "expo-notifications";
import { PUSH_CHANNELS } from "@/lib/pushChannels";
import { getActivePushUserId, getPushPrepStatus, registerExpoPushToken } from "@/lib/pushPrep";
import { apiRequest } from "@/lib/request";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

type Prefs = { notifyPush?: boolean; notifyEmail?: boolean; notifySms?: boolean };

const ROWS = [
  { key: "notifyPush" as const, titleKey: "settings_notifyPush", subKey: "settings_notifyPushSub", icon: "bell" as const },
  { key: "notifyEmail" as const, titleKey: "settings_notifyEmail", subKey: "settings_notifyEmailSub", icon: "mail" as const },
  { key: "notifySms" as const, titleKey: "settings_notifySms", subKey: "settings_notifySmsSub", icon: "message-square" as const },
];

export default function SettingsNotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user, isLoading: authLoading } = useAuth();
  const { t } = useLanguage();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [issue, setIssue] = useState<"blocked" | "retry" | null>(null);
  const userId = user?.id;
  const [pushSaving, setPushSaving] = useState(false);
  const enabled = prefs?.notifyPush;
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setIssue(null);
    if ((Platform.OS !== "android" && Platform.OS !== "ios") || !enabled || !token || !userId || pushSaving) return;
    let disposed = false;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const permission = await Notifications.getPermissionsAsync();
        if (disposed || getActivePushUserId() !== userId) return;
        if (!permission.granted && permission.status === "denied") {
          setIssue("blocked");
          return;
        }
        const registered = await registerExpoPushToken(token, userId);
        if (disposed) return;
        if (!registered) {
          setIssue(getPushPrepStatus().permissionStatus === "denied" ? "blocked" : "retry");
          return;
        }
        const channel = await Notifications.getNotificationChannelAsync(PUSH_CHANNELS.MESSAGES);
        if (!disposed) setIssue(channel?.importance === Notifications.AndroidImportance.NONE ? "blocked" : null);
      } catch {
        if (!disposed) setIssue("retry");
      } finally {
        checking = false;
      }
    };
    void check();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void check();
    });
    return () => { disposed = true; subscription.remove(); };
  }, [token, userId, enabled, pushSaving, retry]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setPrefs(await apiRequest<Prefs>("/users/me/preferences", { token }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("settings_notifyLoadFailed"));
      setPrefs({ notifyPush: true, notifyEmail: true, notifySms: false });
    }
  }, [token, t]);

  useEffect(() => {
    if (!authLoading && !token) router.replace("/auth/login");
    else if (token) void load();
  }, [authLoading, token, router, load]);

  const update = async (key: keyof Prefs, value: boolean) => {
    if (!token || !prefs) return;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSaving(true);
    if (key === "notifyPush") setPushSaving(true);
    try {
      const saved = await apiRequest<Prefs>("/users/me/preferences", {
        token,
        method: "PUT",
        body: { [key]: value },
      });
      setPrefs(saved);
      setError(null);
    } catch (e) {
      setPrefs(prefs);
      setError(e instanceof Error ? e.message : t("settings_notifySaveFailed"));
    } finally {
      setSaving(false);
      if (key === "notifyPush") setPushSaving(false);
    }
  };

  const enabledCount = prefs
    ? [prefs.notifyPush, prefs.notifyEmail, prefs.notifySms].filter(Boolean).length
    : 0;

  return (
    <View style={styles.root}>
      <AppHeader title={t("sNotifications")} showBack showCart={false} />
      {!prefs ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <Text style={styles.heroEyebrow}>{t("sPreferences")}</Text>
            <Text style={styles.heroTitle}>{t("settings_notifyHero")}</Text>
            <View style={styles.heroPill}>
              <Feather name="sliders" size={13} color={FOREST_DARK} />
              <Text style={styles.heroPillText}>{fillI18n(t("settings_notifyChannels"), { count: enabledCount })}</Text>
            </View>
          </LinearGradient>

          {error ? (
            <View style={styles.errCard}>
              <Feather name="alert-circle" size={16} color="#DC2626" />
              <Text style={styles.err}>{error}</Text>
            </View>
          ) : null}

          {issue && enabled ? (
            <Pressable
              accessibilityRole="button"
              style={styles.linkCard}
              onPress={() => {
                if (issue === "retry") setRetry(n => n + 1);
                else if (Platform.OS === "ios") void Linking.openSettings().catch(() => setError(t("settings_notifyLoadFailed")));
                else void Linking.sendIntent("android.settings.APP_NOTIFICATION_SETTINGS", [
                  { key: "android.provider.extra.APP_PACKAGE", value: getPushPrepStatus().androidPackage },
                ]).catch(() => Linking.openSettings()).catch(() => setError(t("settings_notifyLoadFailed")));
              }}
            >
              <Feather name="bell-off" size={18} color={FOREST_DARK} />
              <Text style={styles.link}>{t(issue === "blocked" ? "push_openAndroid" : "push_retry")}</Text>
              <Feather name="chevron-right" size={18} color={FOREST_DARK} />
            </Pressable>
          ) : null}

          {ROWS.map(({ key, titleKey, subKey, icon }) => (
            <View key={key} style={styles.row}>
              <View style={styles.iconTile}>
                <Feather name={icon} size={18} color={FOREST_DARK} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t(titleKey)}</Text>
                <Text style={styles.sub}>{t(subKey)}</Text>
              </View>
              <Switch
                value={!!prefs[key]}
                onValueChange={(v) => void update(key, v)}
                trackColor={{ true: FOREST, false: "#CBD5E1" }}
                thumbColor="#FFFFFF"
                disabled={saving}
              />
            </View>
          ))}

          <Pressable
            testID="auto-notifications-2456a59c"
            style={styles.linkCard}
            onPress={() => router.push("/notifications")}
          >
            <Feather name="inbox" size={18} color={FOREST} />
            <Text style={styles.link}>{t("settings_openNotifyCenter")}</Text>
            <Feather name="chevron-right" size={18} color="#94A3B8" />
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16 },
  hero: {
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 15, fontWeight: "700", color: MINT, lineHeight: 21 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  errCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  err: { flex: 1, color: "#DC2626", fontWeight: "600", fontSize: 13 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  title: { fontWeight: "800", color: colors.light.text, fontSize: 15 },
  sub: { color: "#64748B", fontSize: 12, marginTop: 3, lineHeight: 17 },
  linkCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 14,
  },
  link: { flex: 1, color: FOREST_DARK, fontWeight: "800", fontSize: 14 },
});