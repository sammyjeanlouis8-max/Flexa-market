/**
 * Native Boost Analytics — GET /api/boost-analytics
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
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
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { fetchBoostAnalytics, type BoostAnalyticsSummary } from "@/lib/boostApi";
import { formatMoney } from "@/lib/orderUi";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

const RANGES = ["7d", "30d", "90d"] as const;

const RANGE_LABELS: Record<(typeof RANGES)[number], string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
};

function statusStyle(status: string): { bg: string; fg: string } {
  const s = status.toLowerCase();
  if (s === "active" || s === "running") return { bg: MINT, fg: FOREST_DARK };
  if (s === "pending") return { bg: "#DBEAFE", fg: "#1D4ED8" };
  if (s === "paused") return { bg: "#FEF3C7", fg: "#B45309" };
  return { bg: "#F1F5F9", fg: "#475569" };
}

export default function BoostAnalyticsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { t } = useLanguage();
  const { boostId } = useLocalSearchParams<{ boostId?: string }>();
  const requestId = useRef(0);
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const [range, setRange] = useState<(typeof RANGES)[number]>("7d");
  const [data, setData] = useState<BoostAnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      const current = ++requestId.current;
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const rows = await fetchBoostAnalytics({ token }, { range, boostId: Number(boostId) || undefined });
        if (current !== requestId.current) return;
        setData(rows);
        setError(null);
      } catch (e) {
        if (current !== requestId.current) return;
        setError(t("promoStatsError"));
        setData({ campaigns: [], totals: {} });
      } finally {
        if (current === requestId.current) setRefreshing(false);
      }
    },
    [token, range, boostId, t],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
      return () => { requestId.current++; };
    }, [authLoading, token, router, load]),
  );

  const totals = data?.totals || {};
  const campaignCount = data?.campaigns?.length ?? 0;

  const listHeader = (
    <View>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={styles.heroEyebrow}>{tr("Boost performance")}</Text>
        <Text style={styles.heroTitle}>{tr("Boost analytics")}</Text>
        <Text style={styles.heroSub}>
          {t("promoStatsHint")}
        </Text>
      </LinearGradient>

      <View style={styles.tabs}>
        {RANGES.map((r) => {
          const on = range === r;
          return (
            <Pressable
              testID="auto-boost-analytics-8bf700e6"
              key={r}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => setRange(r)}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{RANGE_LABELS[r]}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.statsGrid}>
        <Stat icon="eye" label={tr("Impressions")} value={String(totals.impressions ?? 0)} />
        <Stat icon="mouse-pointer" label={tr("Clicks")} value={String(totals.clicks ?? 0)} />
        <Stat icon="percent" label={tr("CTR")} value={totals.impressions ? ((totals.clicks ?? 0) * 100 / totals.impressions).toFixed(1) + "%" : "—"} />
        <Stat icon="play-circle" label={t("promoVideoViews")} value={String(totals.videoViews ?? 0)} />
      </View>

      <View style={styles.sectionHead}>
        <Feather name="zap" size={16} color={FOREST_DARK} />
        <Text style={styles.sectionTitle}>
          {tr("Campaigns")} {data ? `(${campaignCount})` : ""}
        </Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Boost analytics")} showBrand={false} showBack showCart={false} />
      {!data && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>{tr("Loading analytics…")}</Text>
        </View>
      ) : (
        <FlatList
          data={data?.campaigns ?? []}
          keyExtractor={(item) => String(item.boostId)}
          ListHeaderComponent={listHeader}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="zap" size={26} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>
                {error || t("promoNoCampaigns")}
              </Text>
              {error && (
                <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}
                  onPress={() => void load("refresh")}>
                  <Text style={styles.emptySub}>{t("pvRetry")}</Text>
                </Pressable>
              )}
            </View>
          }
          renderItem={({ item }) => {
            const thumb = resolveMediaUrl(item.thumbnail) || item.thumbnail;
            const chip = statusStyle(item.status);
            const canRenew = Boolean(item.canRenew);
            return (
              <View style={styles.card} testID="auto-boost-analytics-0dbc97d6">
                <Pressable
                  style={styles.cardMain}
                  onPress={() => router.push(`/listing/${item.listingId}`)}
                >
                  {thumb ? (
                    <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Feather name="image" size={18} color={FOREST} />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <View style={[styles.statusPill, { backgroundColor: chip.bg }]}>
                      <Text style={[styles.statusPillText, { color: chip.fg }]}>
                        {item.status} · CTR {item.ctr}%
                      </Text>
                    </View>
                    <Text style={styles.stats}>
                      {item.impressions} {tr("imps ·")} {item.clicks} clicks
                    </Text>
                    <Text style={styles.spendLine}>
                      {t("promoEstimated")} {formatMoney(item.spend)} / {formatMoney(item.budget)}
                    </Text>
                  </View>
                  <View style={styles.chevronTile}>
                    <Feather name="chevron-right" size={18} color={FOREST} />
                  </View>
                </Pressable>
                {canRenew ? (
                  <Pressable
                    style={styles.renewBtn}
                    onPress={() =>
                      router.push({
                        pathname: "/boost-renew",
                        params: {
                          boostId: String(item.boostId),
                          listingId: String(item.listingId),
                        },
                      } as any)
                    }
                    testID={`analytics-renew-${item.boostId}`}
                  >
                    <Feather name="refresh-cw" size={14} color="#fff" />
                    <Text style={styles.renewBtnText}>{t("pvRenewBoost") || "Renew Boost"}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.statIconWrap}>
        <Feather name={icon} size={14} color={FOREST} />
      </View>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    marginBottom: 12,
    borderRadius: 20,
    padding: 16,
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
  tabOn: { backgroundColor: FOREST_DARK, borderColor: FOREST_DARK },
  tabText: { fontSize: 12, fontWeight: "800", color: "#475569" },
  tabTextOn: { color: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  list: { paddingHorizontal: 12, paddingTop: 4 },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  stat: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 12,
  },
  statIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  statValue: { fontSize: 17, fontWeight: "900", color: FOREST_DARK },
  statLabel: { marginTop: 4, fontSize: 11, fontWeight: "700", color: "#64748B" },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    gap: 10,
  },
  cardMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  statusPill: {
    alignSelf: "flex-start",
    marginTop: 6,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusPillText: { fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  stats: { marginTop: 6, fontSize: 12, color: "#64748B", fontWeight: "600" },
  spendLine: { marginTop: 2, fontSize: 13, fontWeight: "800", color: FOREST },
  chevronTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
  },
  renewBtn: {
    backgroundColor: "#F97316",
    borderRadius: 12,
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  renewBtnText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  emptyCard: {
    marginTop: 8,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 24,
    alignItems: "center",
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A", textAlign: "center" },
  emptySub: {
    marginTop: 8,
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 18,
  },
});