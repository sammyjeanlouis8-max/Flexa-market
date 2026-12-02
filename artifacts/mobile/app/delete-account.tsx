/**
 * Native account deletion — App Store / Play compliance.
 * Uses existing DELETE /api/users/me (password confirmation).
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { friendlyApiError } from "@/i18n/nativeScreens";
import { getApiBase } from "@/lib/api";

const REQUIRED = "DELETE";

export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, logout } = useAuth();
  const { t } = useLanguage();
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!token) {
      router.replace("/auth/login");
      return;
    }
    if (confirmText !== REQUIRED) {
      Alert.alert(t("delete_account_title"), t("delete_account_confirmLabel"));
      return;
    }
    if (!password) {
      Alert.alert(t("delete_account_title"), t("delete_account_password"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${getApiBase()}/users/me`, {
        method: "DELETE",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Delete failed (${res.status})`);
      }
      Alert.alert(t("delete_account_title"), t("delete_account_success"), [
        {
          text: t("common_ok"),
          onPress: async () => {
            await logout?.();
            router.replace("/");
          },
        },
      ]);
    } catch (e) {
      Alert.alert(
        t("common_error"),
        friendlyApiError(e instanceof Error ? e.message : undefined, t),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
        >
          <Feather name="arrow-left" size={20} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>{t("delete_account_title")}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.card}>
        <Feather name="alert-triangle" size={28} color="#DC2626" />
        <Text style={styles.warning}>{t("delete_account_warning")}</Text>
      </View>

      <Text style={styles.label}>{t("delete_account_password")}</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        placeholder="••••••••"
        placeholderTextColor="#94A3B8"
      />

      <Text style={styles.label}>{t("delete_account_confirmLabel")}</Text>
      <TextInput
        style={styles.input}
        value={confirmText}
        onChangeText={setConfirmText}
        autoCapitalize="characters"
        placeholder={REQUIRED}
        placeholderTextColor="#94A3B8"
      />

      <Pressable
        style={[styles.dangerBtn, busy && { opacity: 0.7 }]}
        disabled={busy || confirmText !== REQUIRED || !password}
        onPress={() => void submit()}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.dangerBtnText}>{t("delete_account_submit")}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  topBar: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, textAlign: "center", fontSize: 18, fontWeight: "900", color: "#0F172A" },
  card: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginBottom: 20,
  },
  warning: { fontSize: 14, color: "#991B1B", lineHeight: 20, fontWeight: "600" },
  label: { fontSize: 12, fontWeight: "800", color: "#475569", marginBottom: 8, marginTop: 8 },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    fontSize: 15,
    color: "#0F172A",
  },
  dangerBtn: {
    marginTop: 24,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center",
  },
  dangerBtnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});
