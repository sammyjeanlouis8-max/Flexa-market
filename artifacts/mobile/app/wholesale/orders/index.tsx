import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchWholesaleOrders, formatMoney } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

function OrderList({ role }: { role: "buyer" | "seller" }) {
  const { token } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setOrders(await fetchWholesaleOrders(role, { token }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Failed");
    } finally {
      setLoading(false);
    }
  }, [token, role]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading) return <ActivityIndicator color={T.accent} />;
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!orders.length) return <Text style={styles.meta}>No orders yet.</Text>;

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
    </View>
  );
}

export default function WholesaleOrdersScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleOrders") || "Wholesale orders"} subtitle={t("wholesale_subtitleOrders") || "Buyer and seller dashboards"}>
        <Text style={styles.section}>Buyer</Text>
        <OrderList role="buyer" />
        <Text style={[styles.section, { marginTop: 18 }]}>Seller</Text>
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
