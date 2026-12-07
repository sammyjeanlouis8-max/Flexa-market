/**
 * Native My Boosts — GET /api/boost/my-active
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import {
  cancelBoost,
  fetchMyActiveBoosts,
  type ActiveBoost,
} from "@/lib/boostApi";
import { formatMoney } from "@/lib/orderUi";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

function summarizeBoosts(rows: ActiveBoost[]) {
  let active = 0;
  let expired = 0;
  let impressions = 0;
  let clicks = 0;
  let budgetTotal = 0;
  for (const r of rows) {
    if (r.isExpired) expired += 1;
    else active += 1;
    impressions += r.impressions ?? 0;
    clicks += r.clicks ?? 0;
    budgetTotal += r.budget ?? 0;
  }
  return { active, expired, impressions, clicks, budgetTotal, total: rows.length };
}

export default function MyBoostsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<ActiveBoost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const data = await fetchMyActiveBoosts({ token });
        setRows(data);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load boosts");
        setRows((p) => p ?? []);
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

  const summary = useMemo(() => (rows && rows.length ? summarizeBoosts(rows) : null), [rows]);

  const onCancel = (item: ActiveBoost) => {
    Alert.alert("Cancel boost?", item.title, [
      { text: "Keep", style: "cancel" },
      {
        text: "Cancel boost",
        style: "destructive",
        onPress: async () => {
          if (!token) return;
          try {
            await cancelBoost(item.boostId, { token });
            void load("refresh");
          } catch (e) {
            Alert.alert("Could not cancel", e instanceof Error ? e.message : "Try again");
          }
        },
      },
    ]);
  };

  const listHeader = (
    <View>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroGrad}
      >
        <Text style={styles.heroEyebrow}>Visibility</Text>
        <Text style={styles.heroTitle}>My boosts</Text>
        <Text style={styles.heroSub}>Active campaigns, reach, and budget across your listings.</Text>
        {summary ? (
          <View style={styles.statsGrid}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{summary.active}</Text>
              <Text style={styles.heroStatLabel}>Active</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{summary.impressions}</Text>
              <Text style={styles.heroStatLabel}>Impressions</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{summary.clicks}</Text>
              <Text style={styles.heroStatLabel}>Clicks</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{formatMoney(summary.budgetTotal)}</Text>
              <Text style={styles.heroStatLabel}>Budget</Text>
            </View>
          </View>
        ) : null}
      </LinearGradient>
    </View>
  );

  const renderItem = ({ item }: { item: ActiveBoost }) => (
    <View style={styles.card}>
      <View style={[styles.cardAccent, { backgroundColor: item.isExpired ? "#94A3B8" : ORANGE }]} />
      <Pressable
        testID="auto-my-boosts-f2d7a2e5"
        style={styles.main}
        onPress={() => router.push(`/listing/${item.listingId}`)}
      >
        {item.thumbnail ? (
          <Image source={{ uri: item.thumbnail }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Feather name="zap" size={18} color={ORANGE} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.statusPill,
                item.isExpired ? styles.statusExpired : styles.statusActive,
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  item.isExpired ? styles.statusExpiredText : styles.statusActiveText,
                ]}
              >
                {item.isExpired ? "Expired" : "Active"}
              </Text>
            </View>
            <Text style={styles.sub}>{item.plan || "boost"}</Text>
          </View>
          <View style={styles.metricRow}>
            <View style={styles.miniMetric}>
              <Feather name="eye" size={12} color="#64748B" />
              <Text style={styles.stats}>{item.impressions}</Text>
            </View>
            <View style={styles.miniMetric}>
              <Feather name="mouse-pointer" size={12} color="#64748B" />
              <Text style={styles.stats}>{item.clicks}</Text>
            </View>
            <Text style={styles.stats}>Budget {formatMoney(item.budget)}</Text>
          </View>
          {item.remainingBudgetUsd != null ? (
            <Text style={styles.remain}>Remaining {formatMoney(item.remainingBudgetUsd)}</Text>
          ) : null}
        </View>
        <Feather name="chevron-right" size={18} color="#94A3B8" />
      </Pressable>
      <View style={styles.actions}>
        <Pressable
          testID="auto-my-boosts-7fb412e2"
          style={styles.actionBtn}
          onPress={() => router.push("/boost-analytics")}
        >
          <Feather name="bar-chart-2" size={15} color={FOREST} />
          <Text style={styles.actionText}>Analytics</Text>
        </Pressable>
        {!item.isExpired ? (
          <Pressable testID="auto-my-boosts-8a52100b" style={styles.actionBtn} onPress={() => onCancel(item)}>
            <Feather name="x-circle" size={15} color="#B91C1C" />
            <Text style={[styles.actionText, { color: "#B91C1C" }]}>Cancel</Text>
          </Pressable>
        ) : (
          <Pressable
            testID="auto-my-boosts-9d3934dd"
            style={styles.actionBtn}
            onPress={() =>
              router.push({ pathname: "/boost", params: { listingId: String(item.listingId) } })
            }
          >
            <Feather name="zap" size={15} color={ORANGE} />
            <Text style={[styles.actionText, { color: ORANGE }]}>Reboost</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title="My boosts" showBrand={false} showBack showCart={false} />
      {rows === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <FlatList
          data={rows ?? []}
          keyExtractor={(item) => String(item.boostId)}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 40 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="zap" size={28} color={ORANGE} />
              </View>
              <Text style={styles.emptyTitle}>{error ? "Could not load boosts" : "No active boosts yet"}</Text>
              <Text style={styles.emptySub}>
                {error || "Promote a listing to reach more buyers in search and feeds."}
              </Text>
              <Pressable
                testID="auto-my-boosts-empty-cta"
                style={styles.ctaPrimary}
                onPress={() => router.push("/boost")}
              >
                <Feather name="zap" size={18} color="#fff" />
                <Text style={styles.ctaPrimaryText}>Create a boost</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 12, paddingTop: 0 },
  heroGrad: {
    marginHorizontal: -12,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
  },
  heroStat: {
    width: "47%",
    flexGrow: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
  },
  heroStatValue: { fontSize: 16, fontWeight: "900", color: "#FFFFFF" },
  heroStatLabel: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 12,
    overflow: "hidden",
  },
  cardAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    zIndex: 1,
  },
  main: { flexDirection: "row", gap: 12, padding: 12, alignItems: "center" },
  thumb: { width: 72, height: 72, borderRadius: 14, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  statusPill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  statusActive: { backgroundColor: MINT, borderWidth: 1, borderColor: "#A7F3D0" },
  statusActiveText: { color: FOREST_DARK },
  statusExpired: { backgroundColor: "#F1F5F9" },
  statusExpiredText: { color: "#64748B" },
  statusPillText: { fontSize: 10, fontWeight: "800", textTransform: "uppercase" },
  sub: { fontSize: 12, color: "#64748B", textTransform: "capitalize", fontWeight: "600" },
  metricRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8, alignItems: "center" },
  miniMetric: { flexDirection: "row", alignItems: "center", gap: 4 },
  stats: { fontSize: 12, color: "#334155", fontWeight: "600" },
  remain: { marginTop: 4, fontSize: 12, color: FOREST, fontWeight: "700" },
  actions: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
  },
  actionText: { fontWeight: "800", color: FOREST, fontSize: 13 },
  emptyCard: {
    alignItems: "center",
    padding: 28,
    gap: 10,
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
    borderColor: "#FED7AA",
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  emptySub: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  ctaPrimary: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: FOREST,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  ctaPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
});