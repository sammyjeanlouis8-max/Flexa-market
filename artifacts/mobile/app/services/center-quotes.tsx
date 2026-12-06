import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchMyServicesBusinesses,
  fetchServicesCenterQuotes,
  formatServicesMoney,
  respondServicesQuote,
  type ServicesQuote,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesCenterQuotesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [businessId, setBusinessId] = useState(bidParam);
  const [rows, setRows] = useState<ServicesQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [priceMap, setPriceMap] = useState<Record<number, string>>({});
  const [notesMap, setNotesMap] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyServicesBusinesses({ token });
      id = mine[0]?.id || 0;
    }
    setBusinessId(id);
    if (!id) {
      setRows([]);
      return;
    }
    setRows(await fetchServicesCenterQuotes(id, { token }));
  }, [bidParam, token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: any) => {
          setError(e?.message || t("services_loadError"));
          setRows([]);
        })
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  async function respond(quote: ServicesQuote) {
    if (!token) return;
    const dollars = Number(priceMap[quote.id]);
    if (!Number.isFinite(dollars) || dollars < 0) {
      setError(t("services_quotePriceRequired") || "Enter a proposed price");
      return;
    }
    setBusyId(quote.id);
    setError(null);
    try {
      await respondServicesQuote(quote.id, { token }, {
        proposedPriceMinor: Math.round(dollars * 100),
        businessNotes: notesMap[quote.id]?.trim() || undefined,
      });
      setPriceMap((m) => ({ ...m, [quote.id]: "" }));
      setNotesMap((m) => ({ ...m, [quote.id]: "" }));
      await load();
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ServicesShell title={t("services_quotes") || "Quotes"} scroll={false}>
      <Pressable
        onPress={() =>
          router.push(
            businessId
              ? (`/services/center?businessId=${businessId}` as any)
              : ("/services/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("services_centerTitle") || "Provider center"}</Text>
      </Pressable>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.muted}>{t("services_emptyCenterQuotes") || "No quote requests"}</Text>
        ) : (
          rows.map((q) => (
            <View key={q.id} style={styles.card} testID={`center-quote-${q.id}`}>
              <Text style={styles.title}>
                {q.title || t("services_quoteRequest") || "Quote"} #{q.id}
              </Text>
              <Text style={styles.badge}>{q.status.replace(/_/g, " ")}</Text>
              {q.description ? <Text style={styles.muted}>{q.description}</Text> : null}
              {q.proposedPrice != null ? (
                <Text style={styles.price}>
                  {formatServicesMoney(q.proposedPrice, q.currency)}
                </Text>
              ) : null}
              {q.status === "requested" ? (
                <View style={styles.form}>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={priceMap[q.id] || ""}
                    onChangeText={(v) => setPriceMap((m) => ({ ...m, [q.id]: v }))}
                    placeholder={t("services_proposedPrice") || "Proposed price"}
                    placeholderTextColor={T.muted}
                  />
                  <TextInput
                    style={styles.input}
                    value={notesMap[q.id] || ""}
                    onChangeText={(v) => setNotesMap((m) => ({ ...m, [q.id]: v }))}
                    placeholder={t("services_businessNotes") || "Notes"}
                    placeholderTextColor={T.muted}
                  />
                  <Pressable
                    style={[styles.btn, busyId === q.id && { opacity: 0.6 }]}
                    disabled={busyId === q.id}
                    onPress={() => void respond(q)}
                  >
                    <Text style={styles.btnText}>{t("services_sendQuote") || "Send quote"}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontWeight: "600", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  badge: {
    marginTop: 6,
    alignSelf: "flex-start",
    color: T.accent,
    fontWeight: "700",
    fontSize: 11,
    textTransform: "uppercase",
    backgroundColor: "rgba(15,92,58,0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  muted: { color: T.muted, fontSize: 12, marginTop: 8 },
  price: { marginTop: 8, fontWeight: "800", color: T.accent },
  form: { marginTop: 10, gap: 8 },
  input: {
    backgroundColor: T.blushSoft,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  err: { color: "#b91c1c", marginTop: 12 },
});
