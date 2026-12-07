import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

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

  const recent = series.slice(-14);
  const periodBookings = recent.reduce((sum, row) => sum + row.count, 0);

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
        style={styles.backRow}
      >
        <Feather name="arrow-left" size={16} color={FOREST} />
        <Text style={styles.back}>{t("beauty_tabCenter") || "Center"}</Text>
      </Pressable>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 16 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : (
          <>
            <LinearGradient
              colors={[FOREST, FOREST_DARK]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <Text style={styles.heroEyebrow}>{t("beauty_revenue") || "Revenue"}</Text>
              <Text style={styles.heroLabel}>{t("beauty_totalRevenue") || "Total"}</Text>
              <Text style={styles.heroTotal}>{formatBeautyMoney(total, currency)}</Text>
              {recent.length > 0 ? (
                <View style={styles.heroMeta}>
                  <Feather name="trending-up" size={14} color={MINT} />
                  <Text style={styles.heroMetaText}>
                    {periodBookings} {t("beauty_appointments")} · {recent.length} days
                  </Text>
                </View>
              ) : null}
            </LinearGradient>

            {recent.length === 0 ? (
              <Text style={styles.mutedEmpty}>{t("beauty_noAppointments")}</Text>
            ) : (
              <View style={styles.listCard}>
                <Text style={styles.listTitle}>{t("beauty_revenue") || "Revenue"}</Text>
                {recent.map((row, idx) => (
                  <View
                    key={row.day}
                    style={[styles.row, idx === recent.length - 1 && styles.rowLast]}
                  >
                    <View style={styles.rowLeft}>
                      <View style={styles.rowDot} />
                      <Text style={styles.day}>{row.day}</Text>
                    </View>
                    <Text style={styles.amt}>
                      {formatBeautyMoney(row.total, currency)} · {row.count}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  back: { color: FOREST, fontWeight: "700", fontSize: 13 },
  hero: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 20,
    marginBottom: 12,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  heroLabel: { color: MINT, fontSize: 13, fontWeight: "700" },
  heroTotal: { marginTop: 6, fontSize: 32, fontWeight: "900", color: "#FFFFFF" },
  heroMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
  heroMetaText: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  listCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    overflow: "hidden",
  },
  listTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
    gap: 8,
  },
  rowLast: { borderBottomWidth: 0 },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 },
  rowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: FOREST,
  },
  day: { color: T.ink, fontWeight: "700", fontSize: 13 },
  amt: { color: T.muted, fontWeight: "600", fontSize: 12, fontVariant: ["tabular-nums"] },
  mutedEmpty: { color: T.muted, fontSize: 13, paddingHorizontal: 4 },
  err: { color: "#b91c1c" },
});