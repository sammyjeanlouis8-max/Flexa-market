import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchBeautyCenterRevenue,
  fetchMyBeautyBusinesses,
  formatBeautyMoney,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";

export default function BeautyCenterRevenueScreen() {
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
      const mine = await fetchMyBeautyBusinesses({ token });
      id = mine[0]?.id || 0;
      setBusinessId(id);
    }
    if (!id) {
      setSeries([]);
      setTotal(0);
      return;
    }
    const data = await fetchBeautyCenterRevenue(id, { token });
    setCurrency(data.currency || "USD");
    setTotal(data.total || 0);
    setSeries((data.series || []).map((r) => ({ day: r.day, total: r.total, count: r.count })));
  }, [bidParam, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: any) => setError(e?.message || t("beauty_loadError")))
      .finally(() => setLoading(false));
  }, [load, t]);

  return (
    <BeautyShell title={t("beauty_revenue") || "Revenue"}>
      <Pressable
        onPress={() =>
          router.push(
            businessId ? (`/beauty/center?businessId=${businessId}` as any) : ("/beauty/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("beauty_centerTitle") || "Provider center"}</Text>
      </Pressable>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>{t("beauty_revenue") || "Revenue"} (30d)</Text>
            <Text style={styles.total}>{formatBeautyMoney(total, currency)}</Text>
          </View>
          {!series.length ? (
            <Text style={styles.muted}>{t("beauty_noRevenue") || "No paid appointments in this period."}</Text>
          ) : (
            series.map((row) => (
              <View key={row.day} style={styles.row}>
                <Text style={styles.day}>{row.day}</Text>
                <Text style={styles.meta}>
                  {row.count} · {formatBeautyMoney(row.total, currency)}
                </Text>
              </View>
            ))
          )}
        </>
      )}
    </BeautyShell>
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
