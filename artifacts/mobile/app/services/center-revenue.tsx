import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchMyServicesBusinesses,
  fetchServicesCenterRevenue,
  formatServicesMoney,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesCenterRevenueScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState("USD");
  const [total, setTotal] = useState(0);
  const [series, setSeries] = useState<Array<{ day: string; total: number; count: number }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [businessId, setBusinessId] = useState(bidParam);

  const load = useCallback(async () => {
    setError(null);
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyServicesBusinesses({ token });
      id = mine[0]?.id || 0;
      setBusinessId(id);
    }
    if (!id) {
      setSeries([]);
      setTotal(0);
      return;
    }
    const data = await fetchServicesCenterRevenue(id, { token });
    setCurrency(data.currency || "USD");
    setTotal(data.total || 0);
    setSeries((data.series || []).map((r) => ({ day: r.day, total: r.total, count: r.count })));
  }, [bidParam, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: any) => setError(e?.message || t("services_loadError")))
      .finally(() => setLoading(false));
  }, [load, t]);

  return (
    <ServicesShell title={t("services_revenue") || "Revenue"}>
      <Pressable testID="auto-center-revenue-babc856f"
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
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>{t("services_revenue") || "Revenue"} (30d)</Text>
            <Text style={styles.total}>{formatServicesMoney(total, currency)}</Text>
          </View>
          {!series.length ? (
            <Text style={styles.muted}>{t("services_noRevenue") || "No paid bookings in this period."}</Text>
          ) : (
            series.map((row) => (
              <View key={row.day} style={styles.row}>
                <Text style={styles.day}>{row.day}</Text>
                <Text style={styles.meta}>
                  {row.count} · {formatServicesMoney(row.total, currency)}
                </Text>
              </View>
            ))
          )}
        </>
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontWeight: "600", fontSize: 13 },
  error: { color: "#b91c1c", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 16,
    marginBottom: 14,
  },
  label: { color: T.muted, fontSize: 12, fontWeight: "700" },
  total: { marginTop: 6, fontSize: 28, fontWeight: "900", color: T.ink },
  muted: { color: T.muted, fontSize: 13 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  day: { color: T.ink, fontWeight: "700", fontSize: 13 },
  meta: { color: T.muted, fontSize: 12, fontVariant: ["tabular-nums"] },
});
