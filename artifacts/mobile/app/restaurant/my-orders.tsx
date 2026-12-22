import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchRestaurantOrders,
  formatMoney,
  patchOrderStatus,
  rateRestaurant,
  restaurantOrderProgressSteps,
  statusLabel,
  type Order,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const ACTIVE = new Set([
  "order_placed",
  "pending_payment",
  "confirmed",
  "pending",
  "preparing",
  "ready",
  "ready_for_pickup",
  "out_for_delivery",
]);

export default function RestaurantMyOrdersScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { id: focusId } = useLocalSearchParams<{ id?: string }>();
  const highlightId = Number(focusId) || 0;
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ratedIds, setRatedIds] = useState<Record<number, number>>({});
  const [ratingBusy, setRatingBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setOrders(await fetchRestaurantOrders({ mine: true }, { token }));
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError"));
      setOrders([]);
    }
  }, [token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const summary = useMemo(() => {
    let active = 0;
    let completed = 0;
    for (const o of orders) {
      if (o.status === "completed") completed += 1;
      else if (ACTIVE.has(o.status)) active += 1;
    }
    return { total: orders.length, active, completed };
  }, [orders]);

  async function cancel(orderId: number) {
    try {
      const updated = await patchOrderStatus(orderId, "canceled", { token: token! });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (e: any) {
      setError(e?.message || "Cancel failed");
    }
  }

  async function rate(order: Order, stars: number) {
    if (!token || ratingBusy) return;
    setRatingBusy(order.id);
    setError(null);
    try {
      await rateRestaurant(order.restaurantId, { orderId: order.id, stars }, { token });
      setRatedIds((prev) => ({ ...prev, [order.id]: stars }));
    } catch (e: any) {
      setError(e?.message || "Rating failed");
    } finally {
      setRatingBusy(null);
    }
  }

  return (
    <RestaurantShell title={t("restaurant_myOrdersTitle")} subtitle={t("restaurant_myOrdersSubtitle")} scroll={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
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
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("restaurant_myOrdersTitle")}</Text>
          <Text style={styles.heroTitle}>{t("restaurant_myOrdersSubtitle")}</Text>
          {!loading && orders.length > 0 ? (
            <View style={styles.heroPill}>
              <Feather name="shopping-bag" size={14} color={FOREST_DARK} />
              <Text style={styles.heroPillText}>{summary.total} orders</Text>
            </View>
          ) : null}
        </LinearGradient>

        {!loading && orders.length > 0 ? (
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.total}</Text>
              <Text style={styles.statLabel}>{t("common_all") || "Total"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.active}</Text>
              <Text style={styles.statLabel}>{t("restaurant_activeOrdersLabel")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.completed}</Text>
              <Text style={styles.statLabel}>{t("restaurant_completedOrdersLabel")}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.noteCard}>
          <Feather name="info" size={14} color={FOREST} />
          <Text style={styles.note}>{t("restaurant_deliveryManagedByBusiness")}</Text>
        </View>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : orders.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconTile}>
              <Feather name="package" size={22} color={FOREST_DARK} />
            </View>
            <Text style={styles.text}>{t("restaurant_noOrders")}</Text>
            <Pressable testID="auto-my-orders-c1474164" style={styles.btn} onPress={() => router.push("/restaurant/discover" as any)}>
              <Text style={styles.btnText}>{t("restaurant_discoverTitle")}</Text>
            </Pressable>
          </View>
        ) : (
          orders.map((o) => (
            <View key={o.id} style={[styles.card, highlightId === o.id ? { borderColor: FOREST, borderWidth: 2 } : null]}>
              <View style={styles.rowBetween}>
                <View style={styles.idRow}>
                  <View style={styles.iconTile}>
                    <Feather name="hash" size={14} color={FOREST_DARK} />
                  </View>
                  <Text style={styles.title}>#{o.id}</Text>
                </View>
                <Text style={styles.badge}>{statusLabel(o.status, t)}</Text>
              </View>
              <View style={styles.metaRow}>
                <Feather name="dollar-sign" size={13} color={T.muted} />
                <Text style={styles.muted}>
                  {formatMoney(o.total, o.currency)} · {t(o.fulfillment === "delivery" ? "restaurant_delivery" : "restaurant_pickup")}
                  {o.paymentStatus ? ` · ${statusLabel(o.paymentStatus, t)}` : ""}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Feather name="clock" size={13} color={T.muted} />
                <Text style={styles.muted}>{new Date(o.createdAt).toLocaleString()}</Text>
              </View>
              {o.confirmationPin && !o.pinConfirmedAt && o.fulfillment === "delivery" ? (
                <View style={styles.pinBox} testID={`restaurant-order-pin-${o.id}`}>
                  <Text style={styles.pinLabel}>{t("restaurant_deliveryPin") || "Delivery PIN"}</Text>
                  <Text style={styles.pinValue}>{o.confirmationPin}</Text>
                  <Text style={styles.pinHint}>
                    {t("restaurant_deliveryPinHint") || "Give this PIN to the restaurant courier when your order arrives."}
                  </Text>
                </View>
              ) : null}
              {o.estimatedDeliveryMinutes ? (
                <View style={styles.metaRow}>
                  <Feather name="navigation" size={13} color={T.muted} />
                  <Text style={styles.muted}>
                    {t("restaurant_etaMinutes") || "ETA"} ~{o.estimatedDeliveryMinutes} min
                  </Text>
                </View>
              ) : null}
              <View style={styles.progressRow} testID={`restaurant-order-progress-${o.id}`}>
                {restaurantOrderProgressSteps(o.status).map((step) => (
                  <View key={step.key} style={styles.progressStep}>
                    <View
                      style={[
                        styles.progressDot,
                        step.done && styles.progressDotDone,
                        step.active && styles.progressDotActive,
                      ]}
                    />
                    <Text
                      style={[
                        styles.progressLabel,
                        (step.done || step.active) && styles.progressLabelOn,
                      ]}
                      numberOfLines={1}
                    >
                      {step.label}
                    </Text>
                  </View>
                ))}
              </View>
              {["order_placed", "pending_payment", "confirmed", "pending"].includes(o.status) ? (
                <Pressable testID="auto-my-orders-d0794398" style={styles.cancel} onPress={() => void cancel(o.id)}>
                  <Text style={styles.cancelText}>{t("restaurant_orderCancelled") || "Cancel"}</Text>
                </Pressable>
              ) : null}
              {o.status === "completed" ? (
                <View style={styles.rateRow}>
                  <Text style={styles.rateLabel}>
                    {ratedIds[o.id]
                      ? t("restaurant_ratingThanks") || "Thanks for your rating"
                      : t("restaurant_rateOrder") || "Rate this order"}
                  </Text>
                  <View style={styles.stars}>
                    {[1, 2, 3, 4, 5].map((n) => {
                      const active = (ratedIds[o.id] || 0) >= n;
                      return (
                        <Pressable
                          key={n}
                          testID={`auto-my-orders-rate-${n}`}
                          disabled={!!ratedIds[o.id] || ratingBusy === o.id}
                          onPress={() => void rate(o, n)}
                          style={styles.starBtn}
                        >
                          <Text style={[styles.star, active && styles.starOn]}>{active ? "★" : "☆"}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 28 },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 16, fontWeight: "700", color: MINT, lineHeight: 22 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  statTile: {
    flex: 1,
    minWidth: "30%",
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  statVal: { fontWeight: "900", color: FOREST_DARK, fontSize: 16 },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 4, fontWeight: "700", textAlign: "center" },
  noteCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: MINT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 12,
    marginBottom: 10,
  },
  note: { flex: 1, fontSize: 12, color: FOREST_DARK, lineHeight: 17, fontWeight: "600" },
  text: { fontWeight: "700", color: T.ink },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  idRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconTile: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  title: { fontWeight: "900", color: T.ink, fontSize: 15 },
  badge: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    color: FOREST,
    backgroundColor: MINT,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  muted: { fontSize: 12, color: T.muted, flex: 1 },
  pinBox: {
    marginTop: 10,
    backgroundColor: MINT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 10,
    gap: 4,
  },
  pinLabel: { fontSize: 11, fontWeight: "800", color: FOREST_DARK, textTransform: "uppercase" },
  pinValue: { fontSize: 22, fontWeight: "900", color: FOREST, letterSpacing: 2 },
  pinHint: { fontSize: 11, color: "#64748B", lineHeight: 15 },
  progressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 4,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  progressStep: { flex: 1, alignItems: "center", gap: 4 },
  progressDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#CBD5E1",
  },
  progressDotDone: { backgroundColor: FOREST },
  progressDotActive: { backgroundColor: ORANGE, transform: [{ scale: 1.2 }] },
  progressLabel: { fontSize: 9, color: "#94A3B8", fontWeight: "700", textAlign: "center" },
  progressLabelOn: { color: FOREST_DARK },
  err: { color: "#b91c1c", marginTop: 8 },
  emptyCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 10,
  },
  emptyIconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  btn: {
    marginTop: 8,
    backgroundColor: ORANGE,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
  },
  btnText: { color: T.white, fontWeight: "900" },
  cancel: { marginTop: 10, alignSelf: "flex-start" },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 12 },
  rateRow: { marginTop: 12, gap: 6 },
  rateLabel: { fontSize: 12, fontWeight: "700", color: T.ink },
  stars: { flexDirection: "row", gap: 4 },
  starBtn: { padding: 2 },
  star: { fontSize: 22, color: "#CBD5E1" },
  starOn: { color: "#F59E0B" },
});