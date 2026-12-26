import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { getApiBase } from "@/lib/api";

const GREEN = "#0B3D32";

export default function DigitalDevisPayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Number(params.id);
  const [partial, setPartial] = useState("");
  const [partialOpen, setPartialOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardStep, setCardStep] = useState(false);

  async function start(mode: "full" | "partial") {
    if (!token || !Number.isInteger(id) || id <= 0) {
      setError("Connectez-vous pour payer ce devis.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/chat/payment-requests/${id}/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode,
          amountCents: mode === "partial" ? Math.round(Number(partial) * 100) : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not start payment");
      setCardStep(true);
      await Linking.openURL(String(data.checkoutUrl));
    } catch (err: any) {
      setError(err?.message || "Could not start payment");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </Pressable>
        <Text style={styles.headerTitle}>Paiement du devis</Text>
        <View style={{ width: 22 }} />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>Choisir le montant</Text>
        <Text style={styles.sub}>Payez le total, ou une partie maintenant. Le solde reste payable ensuite.</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={styles.primary} disabled={busy} onPress={() => void start("full")}>
          <Text style={styles.primaryText}>Payer le montant total</Text>
        </Pressable>
        <Pressable style={styles.secondary} disabled={busy} onPress={() => setPartialOpen(true)}>
          <Text style={styles.secondaryText}>Payer une partie</Text>
        </Pressable>
        {partialOpen ? (
          <View style={styles.partialBox}>
            <Text style={styles.label}>Montant à payer</Text>
            <TextInput value={partial} onChangeText={(v) => setPartial(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" style={styles.input} placeholder="0.00" />
            <Pressable style={styles.primary} disabled={busy || !partial} onPress={() => void start("partial")}>
              <Text style={styles.primaryText}>Continuer vers le paiement</Text>
            </Pressable>
          </View>
        ) : null}
        {cardStep ? (
          <View style={styles.secure}>
            <Text style={styles.secureTitle}>Paiement sécurisé</Text>
            <Text style={styles.sub}>Stripe ouvre la page de paiement. Saisissez le numéro de carte, la date d’expiration et le code de sécurité.</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F5F4" },
  header: { backgroundColor: GREEN, paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  body: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: "800", color: "#12201A" },
  sub: { color: "#5C6762", lineHeight: 20 },
  error: { color: "#b91c1c" },
  primary: { backgroundColor: GREEN, borderRadius: 12, padding: 14, alignItems: "center" },
  primaryText: { color: "#fff", fontWeight: "800" },
  secondary: { borderWidth: 1.5, borderColor: GREEN, borderRadius: 12, padding: 14, alignItems: "center", backgroundColor: "#fff" },
  secondaryText: { color: GREEN, fontWeight: "800" },
  partialBox: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: "#E4E8E6" },
  label: { fontWeight: "700", color: "#12201A" },
  input: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, padding: 12, backgroundColor: "#fff", fontSize: 18, fontWeight: "700" },
  secure: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 6, borderWidth: 1, borderColor: "#E4E8E6" },
  secureTitle: { fontWeight: "800", color: GREEN },
});
