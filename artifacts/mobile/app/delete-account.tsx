/**
 * Account deletion — DELETE /api/users/me { password }
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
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
import { apiRequest } from "@/lib/request";

import { manageSubscriptionUrl } from "@/lib/revenueCat";
import { useLanguage } from "@/context/LanguageContext";
import { useScreenText } from "@/hooks/useScreenText";

const billing = {
  ht: ["Efase kont lan pa anile abònman ou. Apple oswa Google Play ap kontinye faktire w si w pa anile l nan magazen kote w te achte l la.", "Jere abònman mwen"],
  fr: ["Supprimer le compte ne résilie pas votre abonnement. Apple ou Google Play continuera de vous facturer jusqu’à la résiliation dans la boutique d’origine.", "Gérer mes abonnements"],
  es: ["Eliminar tu cuenta no cancela tu suscripción. Apple o Google Play seguirá cobrándote hasta que la canceles en la tienda original.", "Gestionar suscripciones"],
  en: ["Deleting your account does not cancel subscriptions. Apple or Google Play will keep billing you until you cancel in the original store.", "Manage subscriptions"],
};

const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

const REMOVED_ITEMS = ["Profile & photos", "Listings visibility", "Notifications", "Login access"];

export default function DeleteAccountScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { lang } = useLanguage();
  const [notice, manage] = billing[lang as keyof typeof billing] ?? billing.en;
  const insets = useSafeAreaInsets();
  const { token, logout, isLoading: authLoading } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !token) router.replace("/auth/login");
  }, [authLoading, token, router]);

  const submit = () => {
    if (confirm.trim().toUpperCase() !== "DELETE") {
      setError(tr("Type DELETE to confirm"));
      return;
    }
    if (!password.trim()) {
      setError(tr("Password is required"));
      return;
    }
    Alert.alert(
      tr("Delete account permanently?"),
      notice + `

${tr("Some payment and verification records may be retained for legal or fraud prevention purposes.")}`,
      [
        { text: tr("Cancel"), style: "cancel" },
        {
          text: tr("Delete"),
          style: "destructive",
          onPress: async () => {
            if (!token) return;
            setBusy(true);
            setError(null);
            try {
              await apiRequest("/users/me", {
                token,
                method: "DELETE",
                body: { password },
              });
              await logout();
              Alert.alert(tr("Account deleted"), tr("Your account has been removed."));
              router.replace("/");
            } catch (e) {
              setError(e instanceof Error ? e.message : tr("Deletion failed"));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <AppHeader title={tr("Delete account")} showBack showCart={false} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={["#7F1D1D", "#450A0A"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroIcon}>
            <Feather name="alert-triangle" size={28} color="#FEF2F2" />
          </View>
          <Text style={styles.heroEyebrow}>{tr("Permanent action")}</Text>
          <Text style={styles.heroTitle}>
            {tr("Account deletion is permanent. Listings and messages become inaccessible. Promo credits are not refundable.")}
          </Text>
          <View style={styles.heroPill}>
            <Feather name="info" size={13} color="#7F1D1D" />
            <Text style={styles.heroPillText}>{tr("Cannot be undone")}</Text>
          </View>
        </LinearGradient>

        <View style={styles.infoCard}>
          <Text style={styles.section}>{tr("What gets removed")}</Text>
          {REMOVED_ITEMS.map((t) => (
            <View key={t} style={styles.bulletRow}>
              <Feather name="x-circle" size={14} color="#DC2626" />
              <Text style={styles.bullet}>{tr(t)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.bullet}>{notice}</Text>
          <Pressable accessibilityRole="link" testID="delete-manage-subscriptions"
            style={{ paddingVertical: 12 }}
            onPress={() => Linking.openURL(manageSubscriptionUrl()).catch(() => Alert.alert(manage, manageSubscriptionUrl()))}>
            <Text style={styles.link}>{manage}</Text>
          </Pressable>
        </View>
        <View style={styles.confirmCard}>
          <Text style={styles.section}>{tr("Confirm deletion")}</Text>
          <Text style={styles.label}>{tr("Type DELETE")}</Text>
          <TextInput
            style={styles.input}
            value={confirm}
            onChangeText={setConfirm}
            autoCapitalize="characters"
            placeholder="DELETE"
            placeholderTextColor="#94A3B8"
          />
          <Text style={styles.label}>{tr("Password")}</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder={tr("Current password")}
            placeholderTextColor="#94A3B8"
          />
          <Pressable
            testID="delete-account-forgot-password"
            onPress={() => router.push("/auth/forgot-password" as any)}
            style={{ marginTop: 8 }}
          >
            <Text style={[styles.link, { color: FOREST_DARK }]}>{tr("Forgot password?")}</Text>
          </Pressable>
          {error ? (
            <View style={styles.errCard}>
              <Feather name="alert-circle" size={14} color="#DC2626" />
              <Text style={styles.err}>{error}</Text>
            </View>
          ) : null}
          <Pressable
            testID="auto-delete-account-a55cd5b4"
            style={[styles.btn, busy && { opacity: 0.6 }]}
            onPress={submit}
            disabled={busy}
          >
            <Feather name="trash-2" size={18} color="#fff" />
            <Text style={styles.btnText}>{busy ? tr("Deleting…") : tr("Delete my account")}</Text>
          </Pressable>
        </View>

        <Pressable testID="auto-delete-account-4927e75d" style={styles.supportLink} onPress={() => router.push("/support")}>
          <Feather name="help-circle" size={16} color={FOREST_DARK} />
          <Text style={styles.link}>{tr("Need help? Contact support")}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  scroll: { padding: 16 },
  hero: {
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 20,
    borderRadius: 16,
    alignItems: "flex-start",
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 15, fontWeight: "700", color: MINT, lineHeight: 22 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 14,
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: "#7F1D1D" },
  infoCard: {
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
  confirmCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: 16,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  section: {
    fontWeight: "800",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 10,
    color: "#64748B",
  },
  bulletRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  bullet: { color: "#475569", fontWeight: "600", fontSize: 14 },
  label: { fontSize: 12, fontWeight: "700", color: "#94A3B8", marginTop: 10, marginBottom: 4 },
  input: {
    backgroundColor: colors.light.background,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    height: 46,
    paddingHorizontal: 12,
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
  err: { flex: 1, color: colors.light.destructive, fontWeight: "600", fontSize: 13 },
  btn: {
    marginTop: 18,
    height: 52,
    borderRadius: 14,
    backgroundColor: "#DC2626",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  supportLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 18,
    paddingVertical: 8,
  },
  link: { color: FOREST_DARK, fontWeight: "800", fontSize: 14 },
});