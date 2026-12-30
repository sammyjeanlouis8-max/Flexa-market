import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { ChatKeyboardFrame } from "@/components/chat/ChatKeyboardFrame";
import { fetchDigitalDevisStatus, presentDigitalDevisPayment, startDigitalDevisCheckout, type DigitalDevisStatus } from "@/lib/digitalDevisPayment";
import { useScreenText } from "@/hooks/useScreenText";

const GREEN = "#0B3D32";
function money(cents: number, currency: string) {
  const value = (cents / 100).toFixed(2);
  return currency === "USD" ? `US$ ${value}` : `${value} ${currency}`;
}
export default function DigitalDevisPayScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Number(params.id);
  const [quote, setQuote] = useState<DigitalDevisStatus | null>(null);
  const [partial, setPartial] = useState("");
  const [partialOpen, setPartialOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    setQuote(null);
    setLoading(true);
    setError("");
    if (!token || !Number.isSafeInteger(id) || id <= 0) {
      setLoading(false);
      setError(tr("Connectez-vous comme client pour payer ce devis."));
      return () => ctl.abort();
    }
    void fetchDigitalDevisStatus(id, token, ctl.signal).then(data => { if (!ctl.signal.aborted) setQuote(data); }).catch(err => {
      if (!ctl.signal.aborted) setError(err.message);
    }).finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    return () => ctl.abort();
  }, [id, token, refresh]);

  const remaining = quote ? Math.max(0, quote.amountCents - quote.amountPaidCents) : 0;
  const partialCents = Math.round(Number(partial) * 100);
  const payable = !!quote && (quote.status === "pending" || quote.status === "partial") && remaining > 0 && !quote.paymentPendingConfirmation;
  const partialValid = Number.isInteger(partialCents) && partialCents >= 50 && partialCents <= remaining &&
    (partialCents === remaining || remaining - partialCents >= 50);
  async function start(mode: "full" | "partial") {
    if (!token || !quote || !payable || inFlight.current || (mode === "partial" && !partialValid)) return;
    inFlight.current = true;
    Keyboard.dismiss();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const before = quote.amountPaidCents;
      const checkout = await startDigitalDevisCheckout(id, token, mode, mode === "partial" ? partialCents : undefined);
      const result = await presentDigitalDevisPayment(checkout);
      if (result === "canceled") { setNotice(tr("Paiement annulé. Aucun nouveau paiement confirmé.")); return; }
      // PaymentSheet success alone is not a local ledger confirmation.
      setNotice(tr("Paiement envoyé. Vérification en cours…"));
      for (let attempt = 0; attempt < 6; attempt++) {
        const verified = await fetchDigitalDevisStatus(id, token);
        setQuote(verified);
        if (verified.amountPaidCents >= before + checkout.amountCents) {
          setNotice(verified.status === "paid" ? tr("Paiement confirmé.") : tr("Paiement partiel confirmé."));
          setPartialOpen(false);
          setPartial("");
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      setNotice(tr("Confirmation en cours. Actualisez le statut avant de réessayer."));
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Impossible de démarrer le paiement."));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <ChatKeyboardFrame top={insets.top} bottom={insets.bottom} reserveBottomOnIOS backgroundColor="#F3F5F4">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={8}><Feather name="arrow-left" size={22} color="#fff" /></Pressable>
        <Text style={styles.headerTitle}>{tr("Paiement du devis")}</Text>
        <View style={{ width: 22 }} />
      </View>
      <ScrollView style={{flex: 1}} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        {loading ? <ActivityIndicator color={GREEN} /> : null}
        {quote ? (
          <View style={styles.partialBox}>
            <Text style={styles.label}>{tr("Montant restant à payer")}</Text>
            <Text testID="digital-devis-balance" style={styles.title}>{money(remaining, quote.currency)}</Text>
            <Text style={styles.sub}>{tr("Total :")} {money(quote.amountCents, quote.currency)} {tr("· Déjà payé :")} {money(quote.amountPaidCents, quote.currency)}</Text>
          </View>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="alert" style={styles.sub}>{notice}</Text> : null}
        {quote?.paymentPendingConfirmation ? <Text style={styles.sub}>{tr("Paiement en cours de confirmation. Actualisez le statut.")}</Text> : null}
        {quote?.status === "paid" ? <Text style={styles.title}>{tr("Devis payé")}</Text> : null}
        {payable ? (
          <>
            <Text style={styles.sub}>{tr("Paiement sécurisé par carte Stripe dans l’application.")}</Text>
            <Pressable style={styles.primary} disabled={busy || loading} testID="digital-devis-pay-full" onPress={() => void start("full")}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{tr("Payer")} {money(remaining, quote!.currency)}</Text>}
            </Pressable>
            <Pressable style={styles.secondary} disabled={busy} onPress={() => setPartialOpen(v => !v)}>
              <Text style={styles.secondaryText}>{tr("Payer une partie")}</Text>
            </Pressable>
            {partialOpen ? <View style={styles.partialBox}>
              <Text style={styles.label}>{tr("Montant à payer (")}{quote!.currency})</Text>
              <TextInput value={partial} onChangeText={v => setPartial(v.replace(",", ".").replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" style={styles.input} placeholder="0.00" editable={!busy} />
              <Pressable style={[styles.primary, !partialValid && {opacity: 0.5}]} disabled={busy || !partialValid} onPress={() => void start("partial")}>
                <Text style={styles.primaryText}>{tr("Continuer vers le paiement")}</Text>
              </Pressable>
            </View> : null}
          </>
        ) : null}
        {!loading && !busy ? <Pressable onPress={() => setRefresh(v => v + 1)} style={styles.secondary}><Text style={styles.secondaryText}>{tr("Actualiser le statut")}</Text></Pressable> : null}
      </ScrollView>
    </ChatKeyboardFrame>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: GREEN, paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  body: { padding: 16, gap: 12, paddingBottom: 24 },
  title: { fontSize: 24, fontWeight: "800", color: "#12201A" },
  sub: { color: "#5C6762", lineHeight: 20 },
  error: { color: "#b91c1c" },
  primary: { backgroundColor: GREEN, borderRadius: 12, padding: 14, alignItems: "center" },
  primaryText: { color: "#fff", fontWeight: "800" },
  secondary: { borderWidth: 1.5, borderColor: GREEN, borderRadius: 12, padding: 14, alignItems: "center", backgroundColor: "#fff" },
  secondaryText: { color: GREEN, fontWeight: "800" },
  partialBox: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: "#E4E8E6" },
  label: { fontWeight: "700", color: "#12201A" },
  input: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, padding: 12, backgroundColor: "#fff", fontSize: 18, fontWeight: "700" },
});
