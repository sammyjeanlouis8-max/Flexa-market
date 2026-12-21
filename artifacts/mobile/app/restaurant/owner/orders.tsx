import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  assignRestaurantOrderStaff,
  confirmRestaurantOrderPin,
  deliveryMethodCustomerLabel,
  fetchRestaurantDeliveryStaff,
  fetchRestaurantOrders,
  formatMoney,
  patchOrderStatus,
  refundRestaurantOrder,
  reportRestaurantFailedDelivery,
  statusLabel,
  type Order,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const NEXT: Record<string, string[]> = {
  pending_payment: [],
  order_placed: ["confirmed", "rejected"],
  pending: ["confirmed", "rejected"],
  confirmed: ["preparing"],
  preparing: ["ready_for_pickup", "out_for_delivery"],
  ready_for_pickup: ["out_for_delivery"],
  out_for_delivery: [],
  delivered: ["completed"],
  completed: [],
  rejected: [],
  canceled: [],
  refund_pending: [],
  refunded: [],
};

export default function OwnerOrdersScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const { rid, id: focusId } = useLocalSearchParams<{ rid?: string; id?: string }>();
  const restaurantId = Number(rid) || 0;
  const highlightId = Number(focusId) || 0;
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actionLock = React.useRef(false);
  const [pinByOrder, setPinByOrder] = useState<Record<number, string>>({});
  const [staff, setStaff] = useState<Array<{ id: number; displayName: string; phone: string; active: boolean }>>([]);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setError(null);
    try {
      setOrders(await fetchRestaurantOrders({ restaurantId }, { token }));
      setStaff(await fetchRestaurantDeliveryStaff(restaurantId, { token }).catch(() => []));
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError"));
    }
  }, [restaurantId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function setStatus(id: number, status: string) {
    if (!token || actionLock.current) return;
    actionLock.current = true;
    setError(null);
    try {
      const updated = await patchOrderStatus(id, status, { token: token! });
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (e: any) {
      setError(e?.message || t("restaurant_updateErrorLabel"));
    } finally {
      actionLock.current = false;
    }
  }

  async function confirmPin(id: number) {
    const pin = pinByOrder[id] || "";
    if (!token || actionLock.current) return;
    actionLock.current = true;
    setError(null);
    try {
      const updated = await confirmRestaurantOrderPin(id, pin, { token: token! });
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (e: any) {
      setError(e?.message || t("restaurant_pinErrorLabel"));
    } finally {
      actionLock.current = false;
    }
  }

  async function refund(id: number) {
    if (!token || actionLock.current) return;
    actionLock.current = true;
    setError(null);
    try {
      const updated = await refundRestaurantOrder(id, { token: token! }, "Owner refund");
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (e: any) {
      setError(e?.message || t("restaurant_refundErrorLabel"));
    } finally {
      actionLock.current = false;
    }
  }

  return (
    <RestaurantShell title={t("restaurant_orders") || "Orders"} subtitle={t("restaurant_myOrdersSubtitle")} scroll={false}>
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
        <Text style={styles.note}>{t("restaurant_deliveryManagedByBusiness")}</Text>
        {error && <Text style={styles.err}>{error}</Text>}
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : orders.length === 0 ? (
          <Text style={styles.muted}>{t("restaurant_noOrders")}</Text>
        ) : (
          orders.map((o) => (
            <View key={o.id} style={[styles.card, highlightId === o.id ? { borderColor: "#146C43", borderWidth: 2 } : null]}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>#{o.id}</Text>
                <Text style={styles.badge}>{statusLabel(o.status, t)}</Text>
              </View>
              <Text style={styles.muted}>
                {formatMoney(o.total, o.currency)} · {deliveryMethodCustomerLabel(o.deliveryMethod, o.fulfillment, t)}
                {o.paymentStatus ? ` · ${statusLabel(o.paymentStatus, t)}` : ""}
              </Text>
              <Text style={styles.muted}>{new Date(o.createdAt).toLocaleString()}</Text>
              <View style={styles.row}>
                {(NEXT[o.status] || [])
                  .filter((s) => {
                    if (s === "out_for_delivery" && o.fulfillment !== "delivery") return false;
                    if (s === "ready_for_pickup" && o.fulfillment === "delivery") return false;
                    if ((s === "delivered" || s === "completed") && o.fulfillment === "delivery" && !o.pinConfirmedAt) {
                      return false;
                    }
                    return true;
                  })
                  .map((s) => (
                    <Pressable testID="auto-orders-af88aabf" key={s} style={styles.mini} onPress={() => void setStatus(o.id, s)}>
                      <Text style={styles.miniText}>{t("restaurant_action_" + s)}</Text>
                    </Pressable>
                  ))}
                {o.fulfillment === "pickup" && o.status === "ready_for_pickup" ? (
                  <Pressable testID="auto-orders-37baea07" style={styles.mini} onPress={() => void setStatus(o.id, "completed")}>
                    <Text style={styles.miniText}>{t("restaurant_action_completed")}</Text>
                  </Pressable>
                ) : null}
              </View>
              {staff.length > 0
                && ["confirmed", "preparing", "ready_for_pickup", "out_for_delivery"].includes(o.status)
                && o.fulfillment === "delivery" ? (
                <View style={styles.row}>
                  {staff.filter((s) => s.active).map((s) => (
                    <Pressable testID="auto-orders-23cb5944"
                      key={s.id}
                      style={styles.mini}
                      onPress={() => {
                        void assignRestaurantOrderStaff(o.id, s.id, { token: token! })
                          .then((updated) => setOrders((prev) => prev.map((x) => (x.id === o.id ? updated : x))))
                          .catch((e: any) => setError(e?.message || t("restaurant_assignErrorLabel")));
                      }}
                    >
                      <Text style={styles.miniText}>{t("restaurant_assignLabel")} {s.displayName}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {["ready_for_pickup", "out_for_delivery"].includes(o.status) ? (
                <View style={styles.pinRow}>
                  <TextInput
                    value={pinByOrder[o.id] || ""}
                    onChangeText={(v) => setPinByOrder((p) => ({ ...p, [o.id]: v }))}
                    placeholder={t("restaurant_pinLabel")}
                    placeholderTextColor={T.muted}
                    style={styles.input}
                    keyboardType="number-pad"
                  />
                  <Pressable testID="auto-orders-37d899de" style={styles.btn} onPress={() => void confirmPin(o.id)}>
                    <Text style={styles.btnText}>PIN</Text>
                  </Pressable>
                  {o.fulfillment === "delivery" ? (
                    <Pressable testID="auto-orders-86c3eb8d"
                      style={styles.mini}
                      onPress={() => {
                        void reportRestaurantFailedDelivery(o.id, "Failed delivery attempt", { token: token! })
                          .then((updated) => setOrders((prev) => prev.map((x) => (x.id === o.id ? updated : x))))
                          .catch((e: any) => setError(e?.message || t("restaurant_reportErrorLabel")));
                      }}
                    >
                      <Text style={styles.miniText}>{t("restaurant_failedLabel")}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {o.paymentStatus === "paid" && ["completed", "delivered", "order_placed", "confirmed", "rejected", "canceled"].includes(o.status) ? (
                <Pressable testID="auto-orders-66e2a8fb" accessibilityRole="button" style={{minHeight:44}} onPress={() => Alert.alert(
                  t("restaurant_refundQuestion"), "#" + o.id, [
                    {text:t("restaurant_action_cancelled"),style:"cancel"},
                    {text:t("restaurant_refundAction"),style:"destructive",onPress:() => void refund(o.id)},
                  ])}>
                  <Text style={styles.refund}>{t("restaurant_refundAction")}</Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 12, color: T.accent, marginBottom: 10, lineHeight: 17 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between" },
  title: { fontWeight: "900", color: T.ink },
  badge: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    color: T.accent,
    backgroundColor: "rgba(26,107,71,0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  muted: { marginTop: 4, fontSize: 12, color: T.muted },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  mini: {
    minHeight: 44, justifyContent: "center",
    backgroundColor: "rgba(26,107,71,0.08)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  miniText: { fontSize: 12, fontWeight: "800", color: T.accent },
  pinRow: { flexDirection: "row", gap: 8, marginTop: 10, alignItems: "center" },
  input: {
    flex: 1,
    backgroundColor: T.mintSoft,
    borderRadius: 10,
    padding: 10,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnText: { color: T.white, fontWeight: "900" },
  refund: { marginTop: 10, color: "#b91c1c", fontWeight: "800", fontSize: 12 },
  err: { color: "#b91c1c" },
});
