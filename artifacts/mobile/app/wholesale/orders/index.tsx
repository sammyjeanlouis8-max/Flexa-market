import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchWholesaleOrders, formatMoney } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

function OrderList({ role }: { role: "buyer" | "seller" }) {
  const tr = useScreenText();
  const { token } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [attempt, retry] = React.useReducer(n => n + 1, 0);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(null);
    void fetchWholesaleOrders(role, { token, signal }, page).then(data => {
      if (signal.aborted) return;
      if (!data.orders.length && page > 1) {
        setPage(page - 1);
        return;
      }
      setOrders(data.orders);
      setHasMore(data.hasMore);
      setLoading(false);
    }).catch(e => {
      if (signal.aborted) return;
      setError(e?.message || tr("Failed"));
      setLoading(false);
    });
    return () => controller.abort();
  }, [token, role, page, attempt]));

  if (!token || loading) return <ActivityIndicator color={T.accent} />;
  if (error) return (
    <Pressable style={styles.row} onPress={() => retry()}>
      <Text style={styles.error}>{error} · {t("wholesale_retry")}</Text>
    </Pressable>
  );
  if (!orders.length) return <Text style={styles.meta}>{tr("No orders yet.")}</Text>;

  return (
    <View style={{ gap: 8 }}>
      {orders.map((o) => (
        <Pressable
          key={o.id}
          testID={`wholesale-order-${o.id}`}
          style={styles.row}
          onPress={() => router.push(`/wholesale/orders/${o.id}`)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{o.publicRef}</Text>
            <Text style={styles.meta}>{o.status}</Text>
          </View>
          <Text style={styles.price}>{formatMoney(o.total, o.currency)}</Text>
        </Pressable>
      ))}
      {(page > 1 || hasMore) && (
        <View style={styles.row}>
          <Pressable disabled={page === 1} onPress={() => setPage(page - 1)} hitSlop={10}>
            <Text style={[styles.title, page === 1 && { opacity: 0.4 }]}>{t("wholesale_prevPage")}</Text>
          </Pressable>
          <Text style={[styles.meta, { flex: 1, textAlign: "center" }]}>{page}</Text>
          <Pressable disabled={!hasMore} onPress={() => setPage(page + 1)} hitSlop={10}>
            <Text style={[styles.title, !hasMore && { opacity: 0.4 }]}>{t("wholesale_nextPage")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function WholesaleOrdersScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleOrders") || "Wholesale orders"} subtitle={t("wholesale_subtitleOrders") || "Buyer and seller dashboards"}>
        <Text style={styles.section}>{tr("Buyer")}</Text>
        <OrderList role="buyer" />
        <Text style={[styles.section, { marginTop: 18 }]}>{tr("Seller")}</Text>
        <OrderList role="seller" />
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 12, fontWeight: "800", color: T.muted, letterSpacing: 0.4, marginBottom: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { fontSize: 12, color: T.muted },
  price: { fontSize: 14, fontWeight: "800", color: T.accent },
  error: { color: "#b91c1c" },
});
