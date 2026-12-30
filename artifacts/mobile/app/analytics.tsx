/**
 * Native seller analytics — GET /api/seller/analytics
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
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
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { formatMoney } from "@/lib/orderUi";
import { fetchSellerAnalytics, type SellerAnalytics } from "@/lib/sellerAnalyticsApi";
import { useScreenText } from "@/hooks/useScreenText";

const RANGES = ["today", "7d", "30d", "90d"] as const;

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;

const RANGE_LABELS: Record<(typeof RANGES)[number], string> = {
  today: "Today",
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
};

const METRICS: {
  key: keyof NonNullable<SellerAnalytics["overview"]>;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  format?: "money" | "percent";
}[] = [
  { key: "views", label: "Views", icon: "eye" },
  { key: "organicViews", label: "Organic", icon: "trending-up" },
  { key: "sponsoredViews", label: "Sponsored", icon: "zap" },
  { key: "clicks", label: "Clicks", icon: "activity" },
  { key: "sales", label: "Sales", icon: "shopping-bag" },
  { key: "revenue", label: "Revenue", icon: "dollar-sign", format: "money" },
  { key: "ctr", label: "CTR", icon: "percent", format: "percent" },
  { key: "favorites", label: "Favorites", icon: "heart" },
];

export default function AnalyticsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ listingId?: string }>();
  const listingId = params.listingId ? Number(params.listingId) : null;
  const { token, isLoading: authLoading } = useAuth();
  const [range, setRange] = useState<(typeof RANGES)[number]>("7d");
  const [data, setData] = useState<SellerAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [rangeLoading, setRangeLoading] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setRangeLoading(true);
      try {
        const rows = await fetchSellerAnalytics({ token }, range);
        setData(rows);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load analytics"));
      } finally {
        setRefreshing(false);
        setRangeLoading(false);
      }
    },
    [token, range],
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

  const overview = data?.overview;
  const filteredListings = listingId
    ? (data?.listings ?? []).filter((item) => Number(item.id) === listingId)
    : (data?.listings ?? []);

  const formatMetric = (
    key: (typeof METRICS)[number]["key"],
    format?: "money" | "percent",
  ) => {
    const raw = overview?.[key];
    if (format === "money") return formatMoney(Number(raw ?? 0));
    if (format === "percent") return `${raw ?? 0}%`;
    return String(raw ?? 0);
  };

  const listHeader = (
    <View>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>{tr("Seller insights")}</Text>
        <Text style={styles.heroTitle}>{tr("Analytics")}</Text>
        <Text style={styles.heroSub}>
          {tr("Real performance from your listings — views, clicks, sales, and boost spend.")}
        </Text>
      </View>

      <View style={styles.tabs}>
        {RANGES.map((r) => {
          const on = range === r;
          return (
            <Pressable
              testID="auto-analytics-02df6281"
              key={r}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => setRange(r)}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{tr(RANGE_LABELS[r])}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <View style={styles.errorCard}>
          <Feather name="alert-circle" size={20} color="#B91C1C" />
          <Text style={styles.error}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={() => void load("initial")}>
            <Text style={styles.retryText}>{tr("Retry")}</Text>
          </Pressable>
        </View>
      ) : null}

      {rangeLoading && data ? (
        <ActivityIndicator color={FOREST} style={{ marginVertical: 8 }} />
      ) : null}

      <Text style={styles.sectionEyebrow}>{tr("Overview")}</Text>
      <View style={styles.grid}>
        {METRICS.map((m) => (
          <View key={m.key} style={styles.stat}>
            <View style={styles.statIcon}>
              <Feather name={m.icon} size={14} color={FOREST} />
            </View>
            <Text style={styles.statValue}>{formatMetric(m.key, m.format)}</Text>
            <Text style={styles.statLabel}>{tr(m.label)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.channel}>
        <View style={styles.channelHead}>
          <Feather name="zap" size={16} color={FOREST_DEEP} />
          <Text style={styles.channelTitle}>{tr("Boost channel")}</Text>
        </View>
        <Text style={styles.channelLine}>
          {tr("Active campaigns:")} {data?.channels.boosts.activeCampaigns ?? 0}
        </Text>
        <Text style={styles.channelLine}>
          {tr("Ad spend:")} {formatMoney(data?.channels.boosts.adSpend ?? 0)} {tr("· Remaining")}{" "}
          {formatMoney(data?.channels.boosts.remainingBudget ?? 0)}
        </Text>
      </View>

      <Text style={styles.section}>
        {listingId ? tr("Selected listing") : tr("Top listings")}
      </Text>
      <Text style={styles.sectionHint}>
        {tr("Tap a row to open the listing. Metrics reflect the selected date range only.")}
      </Text>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Analytics")} showBrand={false} showBack showCart={false} />

      {!data && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} size="large" />
          <Text style={styles.loadingHint}>{tr("Loading analytics…")}</Text>
        </View>
      ) : (
        <FlatList
          data={filteredListings}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          ListHeaderComponent={listHeader}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="bar-chart-2" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>
                {listingId
                  ? tr("No analytics for this listing")
                  : tr("No listing breakdown yet")}
              </Text>
              <Text style={styles.emptySub}>
                {listingId
                  ? tr("Try a wider date range or check back after more traffic.")
                  : tr("Listing-level stats appear when you have active inventory in this period.")}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              testID="auto-analytics-fcae6972"
              style={styles.card}
              onPress={() => router.push(`/listing/${item.id}`)}
            >
              {item.thumbnail ? (
                <Image source={{ uri: item.thumbnail }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Feather name="image" size={16} color={FOREST} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.sub}>
                  {item.views} {tr("views ·")} {formatMoney(item.price)}
                  {item.isBoosted ? ` · ${tr("Boosted")}` : ""}
                </Text>
              </View>
              <Feather name="chevron-right" size={16} color="#94A3B8" />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  hero: {
    marginTop: 4,
    marginBottom: 12,
    borderRadius: 20,
    padding: 16,
    backgroundColor: FOREST,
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
  tabs: { flexDirection: "row", paddingBottom: 12, gap: 6 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
  },
  tabOn: { backgroundColor: FOREST_DEEP, borderColor: FOREST_DEEP },
  tabText: { fontSize: 12, fontWeight: "800", color: "#475569" },
  tabTextOn: { color: "#fff" },
  errorCard: {
    backgroundColor: "#FEF2F2",
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
    gap: 6,
  },
  error: { color: "#B91C1C", fontWeight: "700" },
  retryBtn: {
    alignSelf: "flex-start",
    backgroundColor: FOREST,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: FOREST_DEEP,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: {
    width: "48%",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
  },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statValue: { fontSize: 20, fontWeight: "900", color: FOREST_DEEP },
  statLabel: { marginTop: 4, fontSize: 12, color: "#64748B", fontWeight: "600" },
  channel: {
    marginTop: 12,
    backgroundColor: MINT,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  channelHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  channelTitle: { fontWeight: "800", color: FOREST_DEEP, fontSize: 15 },
  channelLine: { marginTop: 4, fontSize: 13, color: "#14532D", fontWeight: "600" },
  section: { marginTop: 18, fontSize: 17, fontWeight: "900", color: "#0F172A" },
  sectionHint: { marginTop: 4, marginBottom: 10, fontSize: 12, color: "#64748B", lineHeight: 17 },
  list: { paddingHorizontal: 12 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 10,
    marginBottom: 8,
  },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  title: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  sub: { marginTop: 4, fontSize: 12, color: "#64748B", fontWeight: "600" },
  emptyCard: {
    alignItems: "center",
    padding: 24,
    gap: 8,
    borderRadius: 20,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  emptySub: { fontSize: 13, color: "#475569", textAlign: "center", lineHeight: 18 },
});