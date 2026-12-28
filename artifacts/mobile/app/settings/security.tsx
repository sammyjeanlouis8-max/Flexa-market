/**
 * Security settings — change password, link to delete account / recovery.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { apiRequest } from "@/lib/request";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

export default function SettingsSecurityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, login, isLoading: authLoading } = useAuth();
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasQuestions, setHasQuestions] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !token) router.replace("/auth/login");
  }, [authLoading, token, router]);

  useEffect(() => {
    if (!token) return;
    apiRequest<{ hasQuestions?: boolean }>("/recovery/has-questions", { token })
      .then((d) => setHasQuestions(!!d.hasQuestions))
      .catch(() => setHasQuestions(false));
  }, [token]);

  const recoveryLabel = useMemo(() => {
    if (hasQuestions == null) return t("settings_recoveryChecking");
    return hasQuestions ? t("settings_recoveryOn") : t("settings_recoveryOff");
  }, [hasQuestions, t]);

  const changePassword = async () => {
    if (!token) return;
    if (newPassword.length < 8) {
      setError(t("settings_newPasswordMin8"));
      return;
    }
    if (newPassword !== confirm) {
      setError(t("auth_passwordsDoNotMatch"));
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await apiRequest<{ token?: string }>("/auth/change-password", {
        token,
        method: "POST",
        body: { currentPassword, newPassword },
      });
      if (res.token) await login(res.token);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      setOk(t("settings_passwordUpdated"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("settings_passwordChangeFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <AppHeader title={t("settings_securityTitle")} showBack showCart={false} />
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
          <Text style={styles.heroEyebrow}>{t("settings_securityEyebrow")}</Text>
          <Text style={styles.heroTitle}>
            {t("settings_securityHero")}
          </Text>
          <View style={styles.heroPill}>
            <Feather name={hasQuestions ? "check-circle" : "shield"} size={13} color={FOREST_DARK} />
            <Text style={styles.heroPillText}>{recoveryLabel}</Text>
          </View>
        </LinearGradient>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <View style={styles.iconTile}>
              <Feather name="lock" size={18} color={FOREST_DARK} />
            </View>
            <Text style={styles.section}>{t("settings_changePassword")}</Text>
          </View>
          <Text style={styles.label}>{t("settings_currentPassword")}</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholderTextColor="#94A3B8"
            placeholder="••••••••"
          />
          <Text style={styles.label}>{t("auth_newPassword")}</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            placeholderTextColor="#94A3B8"
            placeholder={t("auth_passwordMin8Placeholder")}
          />
          <Text style={styles.label}>{t("settings_confirm")}</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={confirm}
            onChangeText={setConfirm}
            placeholderTextColor="#94A3B8"
            placeholder={t("settings_repeatNewPassword")}
          />
          {error ? (
            <View style={styles.errCard}>
              <Feather name="alert-circle" size={14} color="#DC2626" />
              <Text style={styles.err}>{error}</Text>
            </View>
          ) : null}
          {ok ? (
            <View style={styles.okCard}>
              <Feather name="check" size={14} color={FOREST_DARK} />
              <Text style={styles.ok}>{ok}</Text>
            </View>
          ) : null}
          <Pressable
            testID="auto-security-52258b2b"
            style={[styles.btn, busy && { opacity: 0.6 }]}
            onPress={() => void changePassword()}
            disabled={busy}
          >
            <Text style={styles.btnText}>{busy ? t("settings_saving") : t("auth_updatePassword")}</Text>
          </Pressable>
        </View>

        <Pressable
          testID="auto-security-e6f46eac"
          style={styles.row}
          onPress={() => router.push("/auth/forgot-password")}
        >
          <View style={styles.iconTile}>
            <Feather name="key" size={18} color={FOREST_DARK} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{t("settings_accountRecovery")}</Text>
            <Text style={styles.meta}>{t("settings_forgotFlow")}</Text>
          </View>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>

        <View style={styles.row}>
          <View style={styles.iconTile}>
            <Feather name="shield" size={18} color={FOREST_DARK} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{t("settings_securityQuestions")}</Text>
            <Text style={styles.meta}>
              {hasQuestions == null ? t("settings_checking") : hasQuestions ? t("settings_configured") : t("settings_notSetUp")}
            </Text>
          </View>
        </View>

        <Pressable
          testID="auto-security-4c02e74e"
          style={[styles.row, styles.rowDestructive]}
          onPress={() => router.push("/delete-account")}
        >
          <View style={[styles.iconTile, styles.iconTileDestructive]}>
            <Feather name="trash-2" size={18} color="#DC2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: "#DC2626" }]}>{t("settings_deleteMyAccount")}</Text>
            <Text style={styles.meta}>{t("settings_permanentAnonymization")}</Text>
          </View>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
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
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    marginBottom: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  section: { fontWeight: "800", color: colors.light.text, fontSize: 15 },
  label: { fontSize: 12, fontWeight: "700", color: "#94A3B8", marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    height: 46,
    paddingHorizontal: 12,
    backgroundColor: colors.light.background,
    color: colors.light.text,
    fontSize: 14,
  },
  errCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  err: { flex: 1, color: "#DC2626", fontWeight: "600", fontSize: 13 },
  okCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    backgroundColor: MINT,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  ok: { color: FOREST_DARK, fontWeight: "700", fontSize: 13 },
  btn: {
    marginTop: 14,
    height: 48,
    borderRadius: 14,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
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
  rowDestructive: { borderColor: "#FECACA", backgroundColor: "#FFFBEB" },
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
  iconTileDestructive: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  rowTitle: { fontWeight: "800", color: colors.light.text, fontSize: 15 },
  meta: { color: "#64748B", fontSize: 12, marginTop: 3, lineHeight: 17 },
});