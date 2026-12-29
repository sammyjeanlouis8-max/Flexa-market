import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useLanguage } from "@/context/LanguageContext";
import { fetchDigitalListing, fetchDigitalListings, type DigitalPackage } from "@/lib/digitalServicesApi";
import { getApiBase } from "@/lib/api";
import { useScreenText } from "@/hooks/useScreenText";

type Choice = {
  listingId: number;
  title: string;
  pkg: DigitalPackage;
};

function priceCents(pkg: DigitalPackage): number {
  return Number(pkg.price_cents ?? pkg.price ?? 0);
}

export function DigitalPaymentRequestBar({
  conversationId,
  token,
  onSent,
}: {
  conversationId: number;
  token: string;
  onSent: () => void;
}) {
  const tr = useScreenText();
  const router = useRouter();
  const { t, lang } = useLanguage();
  const ht = lang === "ht";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selected, setSelected] = useState<string>("");

  async function load() {
    setOpen(true);
    setBusy(true);
    setError(null);
    try {
      const listings = await fetchDigitalListings({ mine: true, limit: 40 }, { token });
      const next: Choice[] = [];
      for (const listing of listings.filter((row) => String(row.status || "published") === "published")) {
        const detail = await fetchDigitalListing(listing.id, { token });
        for (const pkg of detail.packages) {
          const currency = String(pkg.currency || "USD").toUpperCase();
          if (priceCents(pkg) > 0 && (currency === "USD" || currency === "DOP")) {
            next.push({ listingId: listing.id, title: listing.title, pkg });
          }
        }
      }
      setChoices(next);
      if (next[0]) setSelected(`${next[0].listingId}:${next[0].pkg.id}`);
    } catch (err: any) {
      setError(err?.message || tr("Could not load services"));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const choice = choices.find((row) => `${row.listingId}:${row.pkg.id}` === selected);
    if (!choice) return;
    setBusy(true);
    setError(null);
    try {
      const currency = String(choice.pkg.currency || "USD").toUpperCase();
      const res = await fetch(`${getApiBase()}/chat/${conversationId}/payment-requests`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
          "Idempotency-Key": `devis-${conversationId}-${choice.listingId}-${choice.pkg.id}-${Date.now()}`,
        },
        body: JSON.stringify({
          serviceId: choice.listingId,
          amountCents: priceCents(choice.pkg),
          currency,
          description: `${choice.title} · ${choice.pkg.title || choice.pkg.tier}`.slice(0, 200),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Could not send quote");
      setOpen(false);
      onSent();
    } catch (err: any) {
      setError(err?.message || tr("Could not send quote"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Pressable style={styles.open} onPress={() => router.push(`/services/digital/devis?conversationId=${conversationId}` as any)} testID="digital-send-quote">
        <Text style={styles.openText}>{ht ? "Voye devis" : t("services_sendQuote") || "Voye devis"}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.modal}>
          <View style={styles.sheet}>
            <Text style={styles.title}>{ht ? "Voye yon devis" : "Send a quote"}</Text>
            <Text style={styles.hint}>
              {ht
                ? "Kliyan an ap peye montan pakè a ak Stripe. Lyen an parèt nan chat la."
                : "The client pays the package amount with Stripe."}
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {busy ? <ActivityIndicator color="#00583B" /> : null}
            <ScrollView style={{ maxHeight: 280 }}>
              {choices.map((choice) => {
                const key = `${choice.listingId}:${choice.pkg.id}`;
                const on = selected === key;
                return (
                  <Pressable key={key} style={[styles.choice, on && styles.choiceOn]} onPress={() => setSelected(key)}>
                    <Text style={styles.choiceTitle}>{choice.title}</Text>
                    <Text style={styles.choiceMeta}>
                      {choice.pkg.title || choice.pkg.tier} · {(priceCents(choice.pkg) / 100).toFixed(2)} {String(choice.pkg.currency || "USD").toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {!busy && choices.length === 0 && !error ? (
              <Text style={styles.hint}>{ht ? "Pa gen sèvis pibliye ak yon pakè USD oswa DOP." : "No published USD or DOP package."}</Text>
            ) : null}
            <Pressable style={styles.send} disabled={busy || !selected} onPress={() => void send()} testID="digital-send-quote-confirm">
              <Text style={styles.sendText}>{ht ? "Voye devis la" : tr("Send quote")}</Text>
            </Pressable>
            <Pressable onPress={() => setOpen(false)}>
              <Text style={styles.close}>{ht ? tr("Fèmen") : tr("Close")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingBottom: 6 },
  open: {
    alignSelf: "flex-start",
    backgroundColor: "#00583B",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  openText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, gap: 10 },
  title: { fontSize: 18, fontWeight: "800", color: "#101020" },
  hint: { fontSize: 13, color: "#626877" },
  error: { color: "#b91c1c", fontSize: 13 },
  choice: { borderWidth: 1, borderColor: "#DFE4E8", borderRadius: 12, padding: 10, marginBottom: 8 },
  choiceOn: { borderColor: "#00583B", backgroundColor: "#EAF5EF" },
  choiceTitle: { fontWeight: "800", color: "#101020" },
  choiceMeta: { color: "#626877", marginTop: 2 },
  send: { backgroundColor: "#00583B", borderRadius: 12, padding: 12, alignItems: "center" },
  sendText: { color: "#fff", fontWeight: "800" },
  close: { textAlign: "center", color: "#00583B", fontWeight: "700", paddingVertical: 6 },
});
