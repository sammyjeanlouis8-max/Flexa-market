import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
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

  const [businessId, setBusinessId] = useState(bidParam);
  const [currency, setCurrency] = useState("USD");
  const [total, setTotal] = useState(0);
  const [series, setSeries] = useState<Array<{ day: string; total: number; count: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyBeautyBusinesses({ token });
      id = mine[0]?.id || 0;
    }
    setBusinessId(id);
    if (!id) {
      setTotal(0);
      setSeries([]);
      return;
    }
    const data = await fetchBeautyCenterRevenue(id, { token });
    setCurrency(data.currency || "USD");
    setTotal(Number(data.total) || 0);
    setSeries(data.series ?? []);
  }, [bidParam, token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: any) => setError(e?.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  return (
    <BeautyShell title={t("beauty_revenue") || "Revenue"} scroll={false}>
      <Pressable
        onPress={() =>
          router.push(
            businessId
              ? (`/beauty/center?businessId=${businessId}` as any)
              : ("/beauty/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("beauty_tabCenter") || "Center"}</Text>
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
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.label}>{t("beauty_totalRevenue") || "Total"}</Text>
              <Text style={styles.total}>{formatBeautyMoney(total, currency)}</Text>
            </View>
            {series.slice(-14).map((row) => (
              <View key={row.day} style={styles.row}>
                <Text style={styles.day}>{row.day}</Text>
                <Text style={styles.amt}>
                  {formatBeautyMoney(row.total, currency)} · {row.count}
                </Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontWeight: "600", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 10,
  },
  label: { color: T.muted, fontSize: 12, fontWeight: "700" },
  total: { marginTop: 6, fontSize: 28, fontWeight: "900", color: T.accent },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  day: { color: T.ink, fontWeight: "700", fontSize: 13 },
  amt: { color: T.muted, fontWeight: "600", fontSize: 12 },
  err: { color: "#b91c1c" },
});
