import { useControlUI } from "@/components/admin/ControlUI";
import { useLocalSearchParams, useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminReports } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

function reportPages(data: Awaited<ReturnType<typeof fetchAdminReports>>) {
  return Math.max(1, Math.ceil(Math.max(
    data.overview.totalReports, data.overview.totalDisputes,
  ) / (data.pageSize || 100)));
}

export default function AdminReportsScreen() {
  const { t } = useLanguage();
  const ui = useControlUI();
  const { token } = useAuth();
  const { country } = useLocalSearchParams<{ country?: string }>();
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAdminReports>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [attempt, retry] = React.useReducer(n => n + 1, 0);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(null);
    fetchAdminReports({ token, page, signal, country })
      .then(result => {
        if (signal.aborted) return;
        const last = reportPages(result);
        if (page > last) {
          setPage(last);
          return;
        }
        setData(result);
      })
      .catch(() => { if (!signal.aborted) setError(t("wholesale_adminLoadFailed")); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, page, attempt, t, country]));

  const pages = data ? reportPages(data) : 1;

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminReports") || "Reports"} subtitle={t("wholesale_subtitleAdminReports")}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Pressable style={styles.row} accessibilityRole="button" onPress={() => retry()}>
            <Text style={styles.error}>{error} · {t("wholesale_retry")}</Text>
          </Pressable>
        ) : !data ? null : (
          <View style={styles.wrap}>
            <View style={styles.stats}>
              <View style={styles.stat}>
                <Text style={styles.label}>{t("wholesale_openReports")}</Text>
                <Text style={styles.value}>{data.overview.openReports}</Text>
                <Text style={styles.meta}>{t("wholesale_totalReports")} · {data.overview.totalReports}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.label}>{t("wholesale_openDisputes")}</Text>
                <Text style={styles.value}>{data.overview.openDisputes}</Text>
                <Text style={styles.meta}>{t("wholesale_totalDisputes")} · {data.overview.totalDisputes}</Text>
              </View>
            </View>
            <View style={styles.list}>
              <Text style={styles.title}>{t("wholesale_titleAdminReports")}</Text>
              {data.reports.map(r => (
                <View key={r.id} style={styles.row}>
                  <Text style={styles.title}>#{r.id} · {ui.tr(String(r.status), String(r.status).replace(/_/g, " "))}</Text>
                  <Text style={styles.meta}>{r.reason}</Text>
                  {!!r.details && <Text style={styles.meta}>{r.details}</Text>}
                  <Text style={styles.meta}>{[
                    r.productId && t("wholesale_targetProduct") + " #" + r.productId,
                    r.sellerId && t("wholesale_targetSeller") + " #" + r.sellerId,
                    r.reviewId && t("wholesale_targetReview") + " #" + r.reviewId,
                    r.orderId && t("wholesale_targetOrder") + " #" + r.orderId,
                  ].filter(Boolean).join(" · ")}</Text>
                </View>
              ))}
              {!data.reports.length && <Text style={styles.empty}>{t("wholesale_noReportsHere")}</Text>}
            </View>
            <View style={styles.list}>
              <Text style={styles.title}>{t("wholesale_disputeList")}</Text>
              {data.disputes.map(d => (
                <View key={d.id} style={styles.row}>
                  <Text style={styles.title}>#{d.id} · {ui.tr(String(d.status), String(d.status).replace(/_/g, " "))}</Text>
                  <Text style={styles.meta}>{t("wholesale_targetOrder")} #{d.orderId} · {d.reason}</Text>
                </View>
              ))}
              {!data.disputes.length && <Text style={styles.empty}>{t("wholesale_noDisputesHere")}</Text>}
            </View>
            {(page > 1 || pages > 1) && (
              <View style={styles.pager}>
                <Pressable accessibilityRole="button" disabled={page <= 1} style={styles.row} onPress={() => setPage(page - 1)}>
                  <Text style={[styles.title, page <= 1 && styles.disabled]}>{t("wholesale_prevPage")}</Text>
                </Pressable>
                <Text style={styles.title}>{page} / {pages}</Text>
                <Pressable accessibilityRole="button" disabled={page >= pages} style={styles.row} onPress={() => setPage(page + 1)}>
                  <Text style={[styles.title, page >= pages && styles.disabled]}>{t("wholesale_nextPage")}</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  pager: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  disabled: { opacity: 0.4 },
  stats: { flexDirection: "row", gap: 10 },
  stat: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: { fontSize: 11, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  value: { marginTop: 4, fontSize: 22, fontWeight: "800", color: T.accent },
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    minHeight: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
