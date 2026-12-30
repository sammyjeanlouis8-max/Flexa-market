import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchSellerEarnings, formatMoney } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

/** Paid-order revenue only — never invent chat GMV. */
export default function SellerEarningsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token } = useAuth();
  const { t } = useLanguage();
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchSellerEarnings>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setData(await fetchSellerEarnings({ token }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || tr("Failed"));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_earningsPaidTitle") || "Paid order revenue"}
        subtitle={t("wholesale_earningsPaidSubtitle") || "Verified paid wholesale orders only"}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Pressable accessibilityRole="button" onPress={load} style={styles.row}>
            <Text style={styles.error}>{error} · {t("wholesale_retry")}</Text>
          </Pressable>
        ) : !data || data.deals.length === 0 ? (
          <View style={styles.hero}>
            <Text style={styles.value}>{t("wholesale_paidOrders") || "Paid orders"}</Text>
            <Text style={styles.meta}>{t("wholesale_noPaidSales")}</Text>
            <Pressable
              testID="auto-earnings-9d7ea742"
              style={styles.row}
              onPress={() => router.push("/wholesale/orders")}
            >
              <Text style={styles.title}>{tr("Open orders")}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.wrap}>
            <View style={styles.hero}>
              <Text style={styles.label}>{t("wholesale_paidOrders") || "Paid orders"}</Text>
              <Text style={styles.value}>{data.closedDeals}</Text>
              {data.totals.map(group => (
                <View key={group.currency} style={styles.totalRow}>
                  <Text style={styles.label}>{group.currency} · {group.orderCount}</Text>
                  <Text style={styles.amount}>{formatMoney(group.total, group.currency)}</Text>
                </View>
              ))}
              <Text style={styles.meta}>Stripe Connect · {t(data.connectReady ? "wholesale_connectActive" : "wholesale_connectInactive")}</Text>
              <Text style={styles.meta}>{t("wholesale_earningsBasis")}</Text>
            </View>
            {data.closedDeals > data.deals.length && (
              <Text style={styles.meta}>{t("wholesale_recentOrders")} · {data.deals.length} / {data.closedDeals}</Text>
            )}
            <View style={styles.list}>
              {data.deals.map((d: any) => (
                <Pressable
                  key={d.id}
                  style={styles.row}
                  onPress={() => router.push(`/wholesale/orders/${d.id}`)}
                >
                  <Text style={styles.title}>{d.publicRef}</Text>
                  <Text style={styles.meta}>
                    {d.status} · {formatMoney(d.total, d.currency)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  totalRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginVertical: 6 },
  amount: { fontSize: 18, fontWeight: "800", color: T.accent },
  wrap: { gap: 12 },
  hero: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: { fontSize: 11, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  value: { marginTop: 4, fontSize: 22, fontWeight: "800", color: T.ink },
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  error: { color: "#b91c1c", fontWeight: "700" },
});
