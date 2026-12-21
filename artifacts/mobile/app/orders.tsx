/**
 * Native Orders — GET /api/orders/purchases
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { label } from "../../../lib/finance/fulfillment";
import { useLanguage } from "@/context/LanguageContext";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import {
  fetchPurchases,
  type PurchaseOrder,
} from "@/lib/ordersApi";
import {
  ORDER_FILTERS,
  ORDER_FILTER_LABELS,
  formatDate,
  formatMoney,
  listStatusLabel,
  matchesOrderFilter,
  orderRef,
  type OrderFilterKey,
} from "@/lib/orderUi";

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;

function orderKpis(rows: PurchaseOrder[]) {
  const counts = { all: rows.length, processing: 0, shipped: 0, delivered: 0 };
  for (const o of rows) {
    if (matchesOrderFilter("processing", o)) counts.processing += 1;
    if (matchesOrderFilter("shipped", o)) counts.shipped += 1;
    if (matchesOrderFilter("delivered", o)) counts.delivered += 1;
  }
  return counts;
}

export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { lang } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const [orders, setOrders] = useState<PurchaseOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<OrderFilterKey>("all");

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setError(null);
      try {
        const rows = await fetchPurchases({ token });
        setOrders(rows);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load orders");
        setOrders((prev) => prev ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const filtered = useMemo(() => {
    if (!orders) return null;
    return orders.filter((o) =>
      matchesOrderFilter(filter, {
        orderStatus: o.orderStatus,
        deliveryStatus: o.deliveryStatus,
        trackingStatus: o.trackingStatus,
      }),
    );
  }, [orders, filter]);

  const kpis = useMemo(() => (orders ? orderKpis(orders) : null), [orders]);

  const renderItem = ({ item }: { item: PurchaseOrder }) => {
    const img = item.listingImages?.[0] ?? null;
    const status = listStatusLabel(item);
    return (
      <Pressable
        testID="auto-orders-829e9c9e"
        style={styles.card}
        onPress={() => router.push(`/orders/${item.id}`)}
      >
        <View style={styles.cardAccent} />
        {img ? (
          <Image source={{ uri: img }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Feather name="package" size={20} color="#94A3B8" />
          </View>
        )}
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={2}>
            {item.listingTitle}
          </Text>
          <Text style={styles.sub}>
            {orderRef(item.id)} · {formatDate(item.createdAt)}
          </Text>
          <Text style={styles.price}>
            {formatMoney(item.amount, item.currency)}
            {item.sellerName ? ` · ${item.sellerName}` : ""}
          </Text>
          <View style={[styles.badge, { backgroundColor: status.bg }]}>
            <Text style={[styles.badgeText, { color: status.color }]}>
              {status.label}
            </Text>
          </View>
        </View>
        <Feather name="chevron-right" size={18} color="#94A3B8" />
      </Pressable>
    );
  };

  const listHeader = (
    <>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>Purchases</Text>
        <Text style={styles.heroTitle}>My orders</Text>
        <Text style={styles.heroSub}>
          Track shipments and delivery status for card checkouts.
        </Text>
        {kpis ? (
          <View style={styles.kpiRow}>
            {(
              [
                ["all", "Total", kpis.all],
                ["processing", "Processing", kpis.processing],
                ["shipped", "In transit", kpis.shipped],
                ["delivered", "Delivered", kpis.delivered],
              ] as const
            ).map(([key, label, count]) => (
              <View key={key} style={styles.kpiChip}>
                <Text style={styles.kpiValue}>{count}</Text>
                <Text style={styles.kpiLabel}>{label}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.filters}>
        {ORDER_FILTERS.map((key) => {
          const on = filter === key;
          return (
            <Pressable
              testID="auto-orders-846470a6"
              key={key}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => setFilter(key)}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {ORDER_FILTER_LABELS[key]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );

  return (
    <View style={styles.root}>
      <AppHeader title="My orders" showBack showBrand={false} showCart={false} />
      <Pressable accessibilityRole="button" style={{padding:16,backgroundColor:"#e3f6ec"}} onPress={()=>router.push({pathname:"/fulfillment",params:{view:"orders"}})}><Text style={{fontWeight:"700",color:"#146c43"}}>{label(lang,"orders")} · {label(lang,"delivery")}</Text></Pressable>

      {authLoading || (token && orders === null && !error) ? (
        <ActivityIndicator color={colors.flexaOrange} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.emptyCard}>
          <Feather name="alert-circle" size={36} color="#B91C1C" />
          <Text style={styles.error}>{error}</Text>
          <Pressable
            testID="auto-orders-23ca784e"
            style={styles.ctaPrimary}
            onPress={() => load("initial")}
          >
            <Text style={styles.ctaPrimaryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filtered ?? []}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingBottom: insets.bottom + 24,
            flexGrow: 1,
          }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load("refresh")}
              tintColor={FOREST}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="shopping-bag" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>
                {orders && orders.length > 0
                  ? "No orders in this filter"
                  : "No orders yet"}
              </Text>
              <Text style={styles.emptySub}>
                {orders && orders.length > 0
                  ? "Try another status filter or show all orders."
                  : user
                    ? "Purchases paid with card appear here after checkout."
                    : "Sign in to view your purchases."}
              </Text>
              {orders && orders.length > 0 ? (
                <Pressable style={styles.ctaOutline} onPress={() => setFilter("all")}>
                  <Text style={styles.ctaOutlineText}>Show all orders</Text>
                </Pressable>
              ) : (
                <Pressable
                  testID="auto-orders-2516dd8b"
                  style={styles.ctaPrimary}
                  onPress={() => router.replace("/")}
                >
                  <Text style={styles.ctaPrimaryText}>Browse marketplace</Text>
                </Pressable>
              )}
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    marginTop: 4,
    marginBottom: 12,
    borderRadius: 20,
    padding: 16,
    backgroundColor: FOREST,
    overflow: "hidden",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroSub: {
    fontSize: 13,
    color: "rgba(255,255,255,0.88)",
    marginTop: 6,
    lineHeight: 18,
  },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  kpiChip: {
    flexGrow: 1,
    minWidth: "22%",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  kpiValue: { fontSize: 18, fontWeight: "900", color: "#FFFFFF" },
  kpiLabel: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingBottom: 12,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipOn: { backgroundColor: FOREST_DEEP, borderColor: FOREST_DEEP },
  chipText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  chipTextOn: { color: "#FFFFFF" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: FOREST,
  },
  thumb: { width: 72, height: 72, borderRadius: 14, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, gap: 3 },
  title: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  sub: { fontSize: 12, color: "#64748B" },
  price: { fontSize: 14, fontWeight: "800", color: FOREST_DEEP },
  badge: {
    alignSelf: "flex-start",
    marginTop: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 11, fontWeight: "800" },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
    minHeight: 260,
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  emptySub: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
    lineHeight: 20,
  },
  error: { color: "#B91C1C", textAlign: "center", fontWeight: "700" },
  ctaPrimary: {
    marginTop: 8,
    backgroundColor: FOREST,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  ctaPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  ctaOutline: {
    marginTop: 8,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: FOREST,
    backgroundColor: "#FFFFFF",
  },
  ctaOutlineText: { color: FOREST, fontWeight: "800", fontSize: 14 },
});