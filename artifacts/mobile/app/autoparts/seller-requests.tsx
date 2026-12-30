import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import {
  createAutopartsOffer,
  fetchMyAutopartsStores,
  fetchOpenAutopartsRequests,
  type AutopartsPartRequest,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AutopartsSellerRequestsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsPartRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);
  const [openId, setOpenId] = useState<number | null>(null);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [listingId, setListingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Record<number, boolean>>({});
  const [currency, setCurrency] = useState("USD");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [requests, stores] = await Promise.all([
        fetchOpenAutopartsRequests({ token }),
        fetchMyAutopartsStores({ token }).catch(() => []),
      ]);
      setRows(requests);
      const store = stores.find((s) => s.status === "approved") || stores[0];
      if (store?.currency) setCurrency(store.currency);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || tr("Error"));
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function send(requestId: number) {
    const amount = Number(price);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t("autoparts_offerPriceRequired") || "Enter a price for this offer.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createAutopartsOffer(
        requestId,
        {
          price: amount,
          currency,
          message: message.trim() || undefined,
          listingId: listingId.trim() ? Number(listingId) : undefined,
        },
        { token },
      );
      setSent((prev) => ({ ...prev, [requestId]: true }));
      setOpenId(null);
      setPrice("");
      setMessage("");
      setListingId("");
    } catch (e: any) {
      setError(e?.message || tr("Could not send offer"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_partsRequests") || "Parts Requests"}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error && rows.length === 0 ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyOpenRequests") || "No open part requests in your country."}</Text>
      ) : (
        rows.map((row) => (
          <View key={row.id} style={styles.card}>
            <Text style={styles.title}>{row.title}</Text>
            <Text style={styles.meta}>
              {[row.year ?? row.vehicleYear, row.make ?? row.vehicleMake, row.model ?? row.vehicleModel]
                .filter(Boolean)
                .join(" ")}
              {row.oem || row.oemNumber ? ` · ${row.oem || row.oemNumber}` : ""}
            </Text>
            {row.description ? <Text style={styles.body}>{row.description}</Text> : null}
            {sent[row.id] ? (
              <Text style={styles.sent}>{t("autoparts_offerSent") || "Offer sent"}</Text>
            ) : (
              <Pressable style={styles.btn} onPress={() => setOpenId(openId === row.id ? null : row.id)}>
                <Text style={styles.btnText}>{t("autoparts_sendOffer") || "Send offer"}</Text>
              </Pressable>
            )}
            {openId === row.id ? (
              <View style={styles.form}>
                <TextInput
                  style={styles.input}
                  value={price}
                  onChangeText={setPrice}
                  keyboardType="decimal-pad"
                  placeholder={t("autoparts_price") || "Price"}
                  placeholderTextColor={T.muted}
                />
                <TextInput
                  style={styles.input}
                  value={listingId}
                  onChangeText={setListingId}
                  keyboardType="number-pad"
                  placeholder={t("autoparts_listingIdOptional") || "Listing ID (optional)"}
                  placeholderTextColor={T.muted}
                />
                <TextInput
                  style={styles.input}
                  value={message}
                  onChangeText={setMessage}
                  placeholder={t("autoparts_offerMessage") || "Message"}
                  placeholderTextColor={T.muted}
                />
                <Pressable style={styles.btn} disabled={busy} onPress={() => void send(row.id)}>
                  <Text style={styles.btnText}>{t("autoparts_submitOffer") || "Submit offer"}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ))
      )}
      {error && rows.length ? <Text style={styles.err}>{error}</Text> : null}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  body: { marginTop: 6, color: T.ink, fontSize: 13 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", marginTop: 8 },
  sent: { marginTop: 8, color: T.greenSoft, fontWeight: "800" },
  btn: {
    marginTop: 8,
    backgroundColor: T.greenSoft,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "800" },
  form: { marginTop: 8, gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: T.ink,
    backgroundColor: T.blushSoft,
  },
});
