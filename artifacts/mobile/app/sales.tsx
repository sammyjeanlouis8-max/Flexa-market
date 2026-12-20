/**
 * Native Sales dashboard — GET /api/sales/dashboard
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { label } from "../../../lib/finance/fulfillment";
import { useLanguage } from "@/context/LanguageContext";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { formatMoney } from "@/lib/orderUi";
import { fetchSalesDashboard, type SalesDashboard } from "@/lib/salesApi";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

type Period = "overview" | "day" | "week" | "month" | "year";

const PERIOD_LABELS: Record<Period, string> = {
  overview: "Overview",
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year",
};

export default function SalesScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const [period, setPeriod] = useState<Period>("overview");
  const [data, setData] = useState<SalesDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const dash = await fetchSalesDashboard(
          { token },
          { period, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        );
        setData(dash);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load sales");
      } finally {
        setRefreshing(false);
      }
    },
    [token, period],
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

  const cards = data?.cards;
  const currency = data?.currency || "USD";
  const heroTotal = cards?.total?.amount ?? 0;
  const heroOrders = cards?.total?.orders ?? 0;

  return (
    <View style={styles.root}>
      <AppHeader title="Sales" showBrand={false} showBack showCart={false} />
      <Pressable accessibilityRole="button" style={{padding:16,backgroundColor:"#e3f6ec"}} onPress={()=>router.push({pathname:"/fulfillment",params:{view:"settings"}})}><Text style={{fontWeight:"700",color:"#146c43"}}>{label(lang,"settings")} · {label(lang,"delivery")}</Text></Pressable>
      {!data && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
        >
          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroGrad}
          >
            <Text style={styles.heroEyebrow}>Seller revenue</Text>
            <Text style={styles.heroAmount}>{formatMoney(heroTotal, currency)}</Text>
            <Text style={styles.heroSub}>
              {heroOrders} orders · {PERIOD_LABELS[period]} view
            </Text>
          </LinearGradient>

          <View style={styles.body}>
            <View style={styles.tabs}>
              {(["overview", "day", "week", "month", "year"] as Period[]).map((p) => (
                <Pressable
                  testID="auto-sales-42088120"
                  key={p}
                  style={[styles.tab, period === p && styles.tabOn]}
                  onPress={() => setPeriod(p)}
                >
                  <Text style={[styles.tabText, period === p && styles.tabTextOn]}>
                    {PERIOD_LABELS[p]}
                  </Text>
                </Pressable>
              ))}
            </View>

            {error ? (
              <View style={styles.errorBanner}>
                <Feather name="alert-circle" size={16} color="#B91C1C" />
                <Text style={styles.error}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.grid}>
              <MoneyCard
                title="Total"
                icon="dollar-sign"
                card={cards?.total}
                currency={currency}
                accent={FOREST}
              />
              <MoneyCard
                title="Today"
                icon="sun"
                card={cards?.today}
                currency={currency}
                accent="#1D4ED8"
              />
              <MoneyCard
                title="Week"
                icon="calendar"
                card={cards?.week}
                currency={currency}
                accent="#6D28D9"
              />
              <MoneyCard
                title="Month"
                icon="trending-up"
                card={cards?.month}
                currency={currency}
                accent="#B45309"
              />
            </View>

            <View style={styles.sectionHead}>
              <Feather name="award" size={16} color={FOREST_DARK} />
              <Text style={styles.section}>Top products</Text>
            </View>
            {(data?.topProducts || []).length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.empty}>No product sales in this period.</Text>
              </View>
            ) : (
              (data?.topProducts || []).map((p) => (
                <Pressable
                  testID="auto-sales-e03ba9f2"
                  key={p.listingId}
                  style={styles.row}
                  onPress={() => router.push(`/listing/${p.listingId}`)}
                >
                  {p.image ? (
                    <Image source={{ uri: p.image }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Feather name="package" size={16} color={FOREST} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {p.title}
                    </Text>
                    <Text style={styles.rowSub}>
                      {p.units} sold · {formatMoney(p.revenue, currency)}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94A3B8" />
                </Pressable>
              ))
            )}

            <View style={styles.sectionHead}>
              <Feather name="shopping-bag" size={16} color={FOREST_DARK} />
              <Text style={styles.section}>Recent sales</Text>
            </View>
            {(data?.recentSales || []).length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.empty}>No recent sales.</Text>
              </View>
            ) : (
              (data?.recentSales || []).slice(0, 20).map((s) => (
                <Pressable
                  testID="auto-sales-338522a4"
                  key={s.id}
                  style={styles.row}
                  onPress={() => router.push(`/orders/${s.id}`)}
                >
                  {s.image ? (
                    <Image source={{ uri: s.image }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Feather name="shopping-bag" size={16} color={FOREST} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {s.title || `Order #${s.id}`}
                    </Text>
                    <Text style={styles.rowSub}>
                      {s.buyerName || "Buyer"} · {s.orderStatus} ·{" "}
                      {formatMoney(s.amount, s.currency || currency)}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94A3B8" />
                </Pressable>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function MoneyCard({
  title,
  icon,
  card,
  currency,
  accent,
}: {
  title: string;
  icon: keyof typeof Feather.glyphMap;
  card?: { amount: number; orders: number; changePct: number | null };
  currency: string;
  accent: string;
}) {
  return (
    <View style={styles.moneyCard}>
      <View style={[styles.moneyIcon, { backgroundColor: MINT }]}>
        <Feather name={icon} size={16} color={accent} />
      </View>
      <Text style={styles.moneyLabel}>{title}</Text>
      <Text style={[styles.moneyValue, { color: accent }]}>{formatMoney(card?.amount ?? 0, currency)}</Text>
      <Text style={styles.moneySub}>{card?.orders ?? 0} orders</Text>
      {card?.changePct != null ? (
        <View style={styles.changeRow}>
          <Feather
            name={card.changePct >= 0 ? "arrow-up-right" : "arrow-down-right"}
            size={12}
            color={card.changePct >= 0 ? "#15803D" : "#B91C1C"}
          />
          <Text
            style={[
              styles.moneyChange,
              { color: card.changePct >= 0 ? "#15803D" : "#B91C1C" },
            ]}
          >
            {card.changePct >= 0 ? "+" : ""}
            {card.changePct.toFixed(1)}%
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  heroGrad: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 22,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroAmount: { fontSize: 32, fontWeight: "900", color: "#FFFFFF", marginTop: 8 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6 },
  body: { paddingHorizontal: 16, paddingTop: 14 },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingBottom: 14,
  },
  tab: {
    flexGrow: 1,
    minWidth: "18%",
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: "#E2E8F0",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
  },
  tabOn: { backgroundColor: FOREST_DARK, borderColor: FOREST_DARK },
  tabText: { fontSize: 12, fontWeight: "800", color: "#475569" },
  tabTextOn: { color: "#fff" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
    padding: 12,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
  },
  error: { color: "#B91C1C", flex: 1, fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  moneyCard: {
    width: "47%",
    flexGrow: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    padding: 14,
  },
  moneyIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  moneyLabel: { fontSize: 12, color: "#64748B", fontWeight: "700" },
  moneyValue: { marginTop: 4, fontSize: 18, fontWeight: "900" },
  moneySub: { marginTop: 4, fontSize: 12, color: "#64748B", fontWeight: "600" },
  changeRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  moneyChange: { fontSize: 12, fontWeight: "800" },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 22, marginBottom: 10 },
  section: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  emptyCard: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
  },
  thumb: { width: 52, height: 52, borderRadius: 12, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  rowSub: { marginTop: 2, fontSize: 12, color: "#64748B", fontWeight: "600" },
  empty: { color: "#64748B", fontWeight: "600" },
});