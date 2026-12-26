import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { getApiBase } from "@/lib/api";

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
    <View style={[styles.page, { paddingTop: insets.top + 12 }]}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>Retour</Text></Pressable>
      <Text style={styles.title}>Peye devis la</Text>
      <Text style={styles.sub}>Ou ka peye tout montan an, oswa yon pati. Apre sa Stripe ap mande kat ou.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={styles.primary} disabled={busy} onPress={() => void start("full")}>
        <Text style={styles.primaryText}>Peye tout</Text>
      </Pressable>
      <Pressable style={styles.secondary} disabled={busy} onPress={() => setPartialOpen(true)}>
        <Text style={styles.secondaryText}>Peye yon pati</Text>
      </Pressable>
      {partialOpen ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Montant ou vle peye</Text>
          <TextInput value={partial} onChangeText={(v) => setPartial(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" style={styles.input} />
          <Pressable style={styles.primary} disabled={busy || !partial} onPress={() => void start("partial")}>
            <Text style={styles.primaryText}>Kontinye</Text>
          </Pressable>
        </View>
      ) : null}
      {cardStep ? (
        <View style={styles.card}>
          <Text style={styles.title}>Antre kat ou</Text>
          <Text style={styles.sub}>Stripe louvri paj peman an. Antre nimewo kat la, dat la, ak kòd sekirite a.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F5F4", padding: 16, gap: 12 },
  back: { color: "#00583B", fontWeight: "700" },
  title: { fontSize: 22, fontWeight: "800", color: "#12201A" },
  sub: { color: "#5C6762" },
  error: { color: "#b91c1c" },
  primary: { backgroundColor: "#00583B", borderRadius: 12, padding: 14, alignItems: "center" },
  primaryText: { color: "#fff", fontWeight: "800" },
  secondary: { borderWidth: 1.5, borderColor: "#00583B", borderRadius: 12, padding: 14, alignItems: "center", backgroundColor: "#fff" },
  secondaryText: { color: "#00583B", fontWeight: "800" },
  label: { fontWeight: "700" },
  input: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, padding: 12, backgroundColor: "#fff" },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 6 },
});
