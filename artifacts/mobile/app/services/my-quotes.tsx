import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  acceptServicesQuote,
  convertServicesQuoteToBooking,
  fetchMyServicesQuotes,
  formatServicesMoney,
  rejectServicesQuote,
  type ServicesQuote,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesMyQuotesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ServicesQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await fetchMyServicesQuotes({ token }));
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
      setRows([]);
    }
  }, [token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function accept(id: number) {
    if (!token) return;
    setBusyId(id);
    try {
      await acceptServicesQuote(id, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function reject(id: number) {
    if (!token) return;
    setBusyId(id);
    try {
      await rejectServicesQuote(id, { token }, { reason: "declined_by_customer" });
      await load();
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function convert(id: number) {
    if (!token) return;
    setBusyId(id);
    try {
      const result = await convertServicesQuoteToBooking(id, { token });
      router.push(`/services/my-bookings` as any);
      void result;
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ServicesShell
      title={t("services_myQuotes") || "My quotes"}
      subtitle={t("services_myQuotesSubtitle") || "Track quote requests"}
      scroll={false}
    >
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
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.text}>{t("services_emptyQuotes") || "No quotes yet"}</Text>
        ) : (
          rows.map((q) => (
            <View key={q.id} style={styles.card} testID={`services-quote-${q.id}`}>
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
              <View style={styles.actions}>
                {q.status === "quoted" ? (
                  <>
                    <Pressable
                      style={styles.primary}
                      disabled={busyId === q.id}
                      onPress={() => void accept(q.id)}
                    >
                      <Text style={styles.primaryText}>
                        {t("services_acceptQuote") || "Accept"}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.cancel}
                      disabled={busyId === q.id}
                      onPress={() => void reject(q.id)}
                    >
                      <Text style={styles.cancelText}>
                        {t("services_rejectQuote") || "Decline"}
                      </Text>
                    </Pressable>
                  </>
                ) : null}
                {q.status === "accepted" && !q.bookingId ? (
                  <Pressable
                    style={styles.orange}
                    disabled={busyId === q.id}
                    onPress={() => void convert(q.id)}
                  >
                    <Text style={styles.primaryText}>
                      {t("services_bookFromQuote") || "Book"}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => router.push(`/services/${q.businessId}` as any)}
                >
                  <Text style={styles.link}>{t("services_viewBusiness") || "View pro"}</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  text: { fontWeight: "700", color: T.ink, marginTop: 12 },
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
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10, alignItems: "center" },
  primary: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  orange: {
    backgroundColor: T.orange,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  primaryText: { color: T.white, fontWeight: "800", fontSize: 12 },
  cancel: { paddingVertical: 8 },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 13 },
  link: { color: T.green, fontWeight: "800", fontSize: 12 },
  err: { color: "#b91c1c", marginTop: 12 },
});
