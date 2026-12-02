import { useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchBeautyCenterOverview,
  fetchMyBeautyBusinesses,
  formatBeautyMoney,
  type BeautyCenterStats,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { getApiBase } from "@/lib/api";

async function fetchRevenue(
  businessId: number,
  token?: string | null,
): Promise<{ currency: string; total: number; series: Array<{ day: string; total: number; count: number }> }> {
  const res = await fetch(`${getApiBase()}/beauty/center/${businessId}/revenue`, {
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load revenue");
  return {
    currency: data.currency || "USD",
    total: Number(data.total) || 0,
    series: Array.isArray(data.series)
      ? data.series.map((s: any) => ({
          day: String(s.day || ""),
          total: Number(s.total) || 0,
          count: Number(s.count) || 0,
        }))
      : [],
  };
}

export default function BeautyCenterRevenueScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [stats, setStats] = useState<BeautyCenterStats | null>(null);
  const [revenue, setRevenue] = useState<{
    currency: string;
    total: number;
    series: Array<{ day: string; total: number; count: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const mine = await fetchMyBeautyBusinesses({ token });
    const current = mine.find((b) => (bidParam ? b.id === bidParam : true)) ?? mine[0];
    if (!current) {
      setStats(null);
      setRevenue(null);
      setError(t("beauty_notFound") || "No business found");
      return;
    }
    const [overview, rev] = await Promise.all([
      fetchBeautyCenterOverview(current.id, { token }),
      fetchRevenue(current.id, token).catch(() => null),
    ]);
    setStats(overview.stats);
    setRevenue(rev);
  }, [bidParam, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  return (
    <BeautyShell title={t("beauty_revenue") || "Revenue"} scroll={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.rose}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
        testID="beauty-center-revenue"
      >
        {loading ? (
          <ActivityIndicator color={T.rose} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroLabel}>{t("beauty_totalRevenue") || "Period total"}</Text>
              <Text style={styles.heroValue}>
                {formatBeautyMoney(revenue?.total ?? 0, revenue?.currency || "USD")}
              </Text>
            </View>
            {stats ? (
              <View style={styles.grid}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{stats.todayAppointments ?? 0}</Text>
                  <Text style={styles.statLabel}>{t("beauty_today") || "Today"}</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{stats.pendingConfirmation ?? 0}</Text>
                  <Text style={styles.statLabel}>{t("beauty_pending") || "Pending"}</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{stats.completedAllTime ?? 0}</Text>
                  <Text style={styles.statLabel}>{t("beauty_completed") || "Completed"}</Text>
                </View>
              </View>
            ) : null}
            {(revenue?.series || []).slice(-14).map((s) => (
              <View key={s.day} style={styles.row}>
                <Text style={styles.day}>{s.day}</Text>
                <Text style={styles.meta}>{s.count} appt</Text>
                <Text style={styles.amount}>{formatBeautyMoney(s.total, revenue?.currency || "USD")}</Text>
              </View>
            ))}
            {!revenue?.series?.length ? (
              <Text style={styles.empty}>{t("beauty_noRevenueSeries") || "No daily revenue series yet."}</Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  err: { color: "#B91C1C", fontWeight: "700" },
  hero: {
    backgroundColor: T.rose,
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
  },
  heroLabel: { color: "rgba(255,255,255,0.8)", fontWeight: "700", fontSize: 12 },
  heroValue: { color: "#fff", fontWeight: "900", fontSize: 28, marginTop: 4 },
  grid: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  statValue: { fontWeight: "900", color: T.ink, fontSize: 18 },
  statLabel: { color: T.muted, fontSize: 11, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  day: { flex: 1, fontWeight: "700", color: T.ink, fontSize: 12 },
  meta: { color: T.muted, fontSize: 11, marginRight: 10 },
  amount: { fontWeight: "800", color: T.rose },
  empty: { color: T.muted, textAlign: "center", marginTop: 16 },
});
