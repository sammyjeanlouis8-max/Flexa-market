import { useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import {
  fetchWholesaleOrder,
  formatMoney,
  patchWholesaleOrderStatus,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

const ACTIONS = ["processing", "ready_for_shipment", "shipped", "delivered", "cancelled", "disputed"] as const;

export default function WholesaleOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(id);
  const { token } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(orderId)) return;
    setLoading(true);
    try {
      setData(await fetchWholesaleOrder(orderId, { token }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Not found");
    } finally {
      setLoading(false);
    }
  }, [token, orderId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const setStatus = async (status: string) => {
    if (!token || busy) return;
    setBusy(true);
    try {
      await patchWholesaleOrderStatus(orderId, { status }, { token });
      await load();
    } catch (e: any) {
      Alert.alert("Order", e?.message || "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const order = data?.order;

  return (
    <WholesaleGate>
      <WholesaleShell title={order?.publicRef || "Order"} subtitle="Receipt JSON + status sync">
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : !order ? (
          <Text style={styles.meta}>Not found</Text>
        ) : (
          <View style={styles.card}>
            <Text style={styles.meta}>Status: {order.status}</Text>
            <Text style={styles.price}>{formatMoney(order.total, order.currency)}</Text>
            <Text style={styles.meta}>
              Invoice/receipt (JSON — PDF download not yet available):
            </Text>
            <Text style={styles.json} selectable>
              {JSON.stringify(order.invoice || order.receipt, null, 2)}
            </Text>
            <View style={styles.actions}>
              {ACTIONS.map((s) => (
                <Pressable
                  key={s}
                  disabled={busy}
                  style={styles.chip}
                  onPress={() => void setStatus(s)}
                >
                  <Text style={styles.chipText}>{s.replaceAll("_", " ")}</Text>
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
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  meta: { fontSize: 13, color: T.muted },
  price: { fontSize: 22, fontWeight: "800", color: T.accent },
  json: {
    fontSize: 11,
    color: T.ink,
    backgroundColor: T.mint,
    padding: 10,
    borderRadius: 8,
    overflow: "hidden",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipText: { fontSize: 11, fontWeight: "700", color: T.ink, textTransform: "capitalize" },
  error: { color: "#b91c1c" },
});
