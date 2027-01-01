/**
 * Flexa Boost — campaign dashboard (budget, performances, mes campagnes).
 * Paid history + owner-only draft and Sandbox recovery; no delivery or budget changes.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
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
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  activateNativeVideoBoost,
  cancelBoost,
  fetchBoosterCampaigns,
  fetchBoostAnalytics,
  fetchMyActiveBoosts,
  type ActiveBoost,
  type BoosterCampaign,
} from "@/lib/boostApi";
import { formatMoney } from "@/lib/orderUi";
import { selectRecoveryCampaigns } from "@/lib/ownerBoostRecovery";
import { checkoutVideoBoost, pendingActivation, type Pending } from "@/lib/videoBoostCheckout";
import { recoverBoostReceipt } from "@/lib/revenueCat";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";
const BG = "#F7F8FA";
const LINE = "#E5E7EB";
const INK = "#111827";
const MUTED = "#6B7280";

type FilterTab = "all" | "active" | "finished";

function formatCount(n: number): string {
  try {
    return new Intl.NumberFormat(undefined).format(Math.max(0, Math.round(n)));
  } catch {
    return String(Math.max(0, Math.round(n)));
  }
}

function spentOf(item: ActiveBoost): number {
  if (item.estimatedSpentUsd != null && Number.isFinite(item.estimatedSpentUsd)) {
    return Math.max(0, Number(item.estimatedSpentUsd));
  }
  if (item.remainingBudgetUsd != null && Number.isFinite(item.remainingBudgetUsd)) {
    return Math.max(0, Number(item.budget) - Number(item.remainingBudgetUsd));
  }
  return 0;
}

function remainingOf(item: ActiveBoost): number {
  if (item.remainingBudgetUsd != null && Number.isFinite(item.remainingBudgetUsd)) {
    return Math.max(0, Number(item.remainingBudgetUsd));
  }
  return Math.max(0, Number(item.budget) - spentOf(item));
}

function progressPct(item: ActiveBoost): number {
  const budget = Number(item.budget) || 0;
  if (budget <= 0) return 0;
  return Math.min(100, Math.round((spentOf(item) / budget) * 100));
}

export default function MyBoostsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token, user, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<ActiveBoost[] | null>(null);
  const [recovery, setRecovery] = useState<BoosterCampaign[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [checking, setChecking] = useState<number | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const requestId = useRef(0);
  const currentToken = useRef(token);
  currentToken.current = token;
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<FilterTab>("all");
  const [analyticsTotals, setAnalyticsTotals] = useState({
    impressions: 0,
    clicks: 0,
    videoViews: 0,
    spend: 0,
  });

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || !user?.id || currentToken.current !== token) return;
      const id = ++requestId.current;
      if (mode === "refresh") setRefreshing(true);
      try {
        const [data, analytics, campaigns, record] = await Promise.all([
          fetchMyActiveBoosts({ token }),
          fetchBoostAnalytics({ token }).catch(() => null),
          fetchBoosterCampaigns({ token }),
          pendingActivation(AsyncStorage, user.id).catch(() => null),
        ]);
        if (id !== requestId.current || currentToken.current !== token) return;
        setLoadedFor(token);
        setRows(data);
        setRecovery(selectRecoveryCampaigns(campaigns));
        setPending(record);
        if (analytics?.totals) {
          setAnalyticsTotals({
            impressions: analytics.totals.impressions || 0,
            clicks: analytics.totals.clicks || 0,
            videoViews: analytics.totals.videoViews || 0,
            spend: analytics.totals.spend || 0,
          });
        } else {
          setAnalyticsTotals({
            impressions: data.reduce((s, r) => s + (r.impressions || 0), 0),
            clicks: data.reduce((s, r) => s + (r.clicks || 0), 0),
            videoViews: 0,
            spend: data.reduce((s, r) => s + spentOf(r), 0),
          });
        }
        setError(null);
      } catch (e) {
        if (id !== requestId.current || currentToken.current !== token) return;
        setLoadedFor(token);
        setRows([]);
        setRecovery([]);
        setPending(null);
        setError(e instanceof Error ? e.message : tr("Could not load boosts"));
      } finally {
        if (id === requestId.current) setRefreshing(false);
      }
    },
    [token, user?.id],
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

  const availableBudget = useMemo(() => {
    const list = rows || [];
    return list
      .filter((r) => !r.isExpired)
      .reduce((sum, r) => sum + remainingOf(r), 0);
  }, [rows]);

  const performances = useMemo(() => {
    const list = rows || [];
    const impressions =
      analyticsTotals.impressions
      || list.reduce((s, r) => s + (r.impressions || 0), 0);
    const clicks =
      analyticsTotals.clicks
      || list.reduce((s, r) => s + (r.clicks || 0), 0);
    return { impressions, clicks, videoViews: analyticsTotals.videoViews,
      ctr: impressions > 0 ? (100 * clicks / impressions).toFixed(1) + "%" : "—" };
  }, [rows, analyticsTotals]);

  const filtered = useMemo(() => {
    const list = rows || [];
    if (tab === "active") return list.filter((r) => !r.isExpired);
    if (tab === "finished") return list.filter((r) => r.isExpired);
    return list;
  }, [rows, tab]);

  const onCheckPayment = async (campaign: BoosterCampaign) => {
    if (!token || !user?.id || checking !== null || pending?.boostId !== campaign.boostId) return;
    setChecking(campaign.boostId);
    try {
      const result = await checkoutVideoBoost(
        AsyncStorage, user.id, async () => null,
        record => activateNativeVideoBoost(record, { token }),
        (productId, startedAt) => recoverBoostReceipt(user.id, productId, startedAt),
        campaign.boostId,
      );
      if (result && "duplicate" in result && result.duplicate) {
        Alert.alert(t("boost_title"), `${t("videoDraft_duplicate")} #${result.alreadyAppliedTo}. ${t("videoDraft_duplicateHelp")}`);
      } else if (result && "sandbox" in result && result.sandbox) {
        Alert.alert(t("boost_title"), t("videoDraft_sandbox"));
      } else if (!result) {
        Alert.alert(t("boost_title"), t("videoDraft_unknown"));
      }
    } catch {
      Alert.alert(t("boost_title"), t("videoDraft_pending"));
    } finally {
      await load("refresh");
      setChecking(null);
    }
  };

  const onCancel = (item: ActiveBoost) => {
    Alert.alert(
      tx("boost_cancelTitle", "Annuler la campagne ?"),
      item.title,
      [
        { text: tx("common_keep", "Garder"), style: "cancel" },
        {
          text: tx("boost_cancelConfirm", "Annuler"),
          style: "destructive",
          onPress: async () => {
            if (!token) return;
            try {
              await cancelBoost(item.boostId, { token });
              void load("refresh");
            } catch (e) {
              Alert.alert(
                tx("boost_cancelFailed", "Impossible d’annuler"),
                e instanceof Error ? e.message : tr("Try again"),
              );
            }
          },
        },
      ],
    );
  };

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.topBar}>
        <Pressable accessibilityLabel={tr("Back")}
          onPress={() => router.back()}
          hitSlop={10}
          style={styles.backBtn}
          accessibilityRole="button"
          testID="flexa-boost-back"
        >
          <Feather name="arrow-left" size={20} color={INK} />
        </Pressable>
        <Text style={styles.topTitle}>{tx("boost_flexaBoost", "Flexa Boost")}</Text>
        <Pressable accessibilityLabel={tr("Settings")}
          onPress={() => router.push("/settings" as any)}
          hitSlop={10}
          style={styles.settingsBtn}
          accessibilityRole="button"
          testID="flexa-boost-settings"
        >
          <Feather name="settings" size={20} color={INK} />
        </Pressable>
      </View>

      <View style={styles.budgetCard}>
        <Text style={styles.budgetLabel}>
          {tx("boost_availableBudget", "Budget disponible")}
        </Text>
        <View style={styles.budgetRow}>
          <Text style={styles.budgetValue}>{formatMoney(availableBudget)}</Text>
          <Pressable style={styles.analyticsBtn} accessibilityRole="button"
            onPress={() => router.push("/boost-analytics" as any)} testID="boost-budget-analytics">
            <Feather name="bar-chart-2" size={14} color={FOREST_DARK} />
            <Text style={styles.analyticsText}>{tx("boost_statistics", "Statistiques")}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.tabs}>
        {([
          ["all", tx("boost_tabAll", "Toutes")],
          ["active", tx("boost_tabActive", "Actives")],
          ["finished", tx("boost_tabFinished", "Finies")],
        ] as const).map(([key, label]) => {
          const active = tab === key;
          return (
            <Pressable
              key={key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => setTab(key)}
              testID={`flexa-boost-tab-${key}`}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>{tx("boost_performances", "Performances")}</Text>
      <View style={styles.perfGrid}>
        <View style={styles.perfCell}>
          <Text style={styles.perfLabel}>{tx("boost_impressions", "Impressions")}</Text>
          <Text style={styles.perfValue}>{formatCount(performances.impressions)}</Text>
        </View>
        <View style={styles.perfCell}>
          <Text style={styles.perfLabel}>{tr("CTR")}</Text>
          <Text style={styles.perfValue}>{performances.ctr}</Text>
        </View>
        <View style={styles.perfCell}>
          <Text style={styles.perfLabel}>{tx("boost_clicks", "Clics")}</Text>
          <Text style={styles.perfValue}>{formatCount(performances.clicks)}</Text>
        </View>
        <View style={styles.perfCell}>
          <Text style={styles.perfLabel}>{tx("promoVideoViews", "Vues vidéo")}</Text>
          <Text style={styles.perfValue}>{formatCount(performances.videoViews)}</Text>
        </View>
      </View>

      <View style={styles.campaignHead}>
        <Text style={styles.sectionTitle}>{tx("boost_myCampaigns", "Mes campagnes")}</Text>
        <Pressable
          style={styles.createBtn}
          onPress={() => router.push("/boost-video" as any)}
          testID="flexa-boost-create"
        >
          <Feather name="plus" size={14} color="#fff" />
          <Text style={styles.createBtnText}>{tx("boost_create", "Créer")}</Text>
        </Pressable>
      </View>
      {error && rows !== null ? (
        <Pressable style={styles.card} onPress={() => void load("refresh")} testID="flexa-boost-recovery-error">
          <Text style={styles.statusText}>{tx("boost_loadError", "Could not load boosts")} · {tx("pvRetry", "Retry")}</Text>
        </Pressable>
      ) : null}
      {tab === "all" ? recovery.map(item => {
        const sandbox = item.paymentStatus === "sandbox";
        const matching = pending?.boostId === item.boostId;
        const duplicate = matching ? pending?.alreadyAppliedTo : undefined;
        const thumbnail = resolveMediaUrl(item.thumbnail);
        return (
          <View key={item.boostId} style={styles.card} testID={`flexa-boost-recovery-${item.boostId}`}>
            <View style={styles.cardTop}>
              {thumbnail ? <Image source={{ uri: thumbnail }} style={styles.thumb} contentFit="cover" /> :
                <View style={[styles.thumb, styles.thumbEmpty]}><Feather name="zap" size={18} color={ORANGE} /></View>}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle} numberOfLines={2}>{item.title} · #{item.boostId}</Text>
                <Text style={[styles.statusText, { color: sandbox ? MUTED : ORANGE }]}>
                  {sandbox ? t("boost_testVerified") : duplicate ? `${t("videoDraft_duplicate")} #${duplicate}` :
                    matching ? t("videoDraft_pending") : item.paymentStatus === "draft" ? t("boost_savedDraft") : t("videoDraft_unknown")}
                </Text>
                {sandbox ? <Text style={styles.moneyLabel}>{t("videoDraft_sandbox")}</Text> : duplicate ?
                  <Text style={styles.moneyLabel}>{t("videoDraft_duplicateHelp")}</Text> : null}
              </View>
            </View>
            {!sandbox ? <View style={styles.cardActions}>
              {matching ? <Pressable style={styles.cardAction} disabled={checking !== null}
                onPress={() => void onCheckPayment(item)} testID={`flexa-boost-check-${item.boostId}`}>
                <Feather name="refresh-cw" size={15} color={FOREST} />
                <Text style={styles.cardActionText}>{t(duplicate ? "videoDraft_check" : "videoDraft_activate")}</Text>
              </Pressable> : null}
              <Pressable style={styles.cardAction} onPress={() => router.push("/support" as any)}>
                <Text style={styles.cardActionText}>{t("videoDraft_support")}</Text>
              </Pressable>
            </View> : null}
          </View>
        );
      }) : null}
    </View>
  );

  const renderItem = ({ item }: { item: ActiveBoost }) => {
    const spent = spentOf(item);
    const remaining = remainingOf(item);
    const pct = progressPct(item);
    return (
      <View style={styles.card} testID={`flexa-boost-card-${item.boostId}`}>
        <View style={styles.cardTop}>
          {item.thumbnail ? (
            <Image source={{ uri: item.thumbnail }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, styles.thumbEmpty]}>
              <Feather name="zap" size={18} color={ORANGE} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: item.isExpired ? MUTED : "#22C55E" }]} />
              <Text style={[styles.statusText, item.isExpired && { color: MUTED }]}>
                {item.isExpired
                  ? (tx("boost_statusFinished", "Terminée"))
                  : (tx("boost_statusActive", "Active"))}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.moneyGrid}>
          <View style={styles.moneyRow}>
            <Text style={styles.moneyLabel}>{tx("boost_budget", "Budget")}</Text>
            <Text style={styles.moneyValue}>{formatMoney(item.budget)}</Text>
          </View>
          <View style={styles.moneyRow}>
            <Text style={styles.moneyLabel}>{tx("boost_spent", "Dépensé")}</Text>
            <Text style={styles.moneyValue}>{formatMoney(spent)}</Text>
          </View>
          <View style={styles.moneyRow}>
            <Text style={styles.moneyLabel}>{tx("boost_remaining", "Restant")}</Text>
            <Text style={[styles.moneyValue, { color: FOREST }]}>{formatMoney(remaining)}</Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${pct}%` }]} />
        </View>
        <Text style={styles.progressPct}>{pct}%</Text>

        <View style={styles.cardActions}>
          <Pressable
            style={styles.cardAction}
            onPress={() => router.push({ pathname: "/boost-analytics", params: { boostId: String(item.boostId), listingId: String(item.listingId) } } as any)}
            testID={`flexa-boost-stats-${item.boostId}`}
          >
            <Feather name="bar-chart-2" size={15} color={FOREST} />
            <Text style={styles.cardActionText}>{tx("boost_statistics", "Statistiques")}</Text>
          </Pressable>
          {item.isExpired ? (
            <Pressable
              style={[styles.cardAction, styles.renewAction]}
              onPress={() =>
                router.push({
                  pathname: "/boost-renew",
                  params: {
                    boostId: String(item.boostId),
                    listingId: String(item.listingId),
                  },
                } as any)
              }
              testID={`flexa-boost-renew-${item.boostId}`}
            >
              <Feather name="refresh-cw" size={15} color="#fff" />
              <Text style={[styles.cardActionText, { color: "#fff" }]}>
                {tx("pvRenewBoost", "Renouveler")}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.cardAction}
              onPress={() => {
                Alert.alert(
                  tx("boost_manage", "Gérer"),
                  item.title,
                  [
                    { text: t("common_cancel") || "Fermer", style: "cancel" },
                    {
                      text: tx("boost_viewListing", "Voir l’annonce"),
                      onPress: () => router.push(`/listing/${item.listingId}` as any),
                    },
                    {
                      text: tx("boost_cancelConfirm", "Annuler la campagne"),
                      style: "destructive",
                      onPress: () => onCancel(item),
                    },
                  ],
                );
              }}
              testID={`flexa-boost-manage-${item.boostId}`}
            >
              <Feather name="sliders" size={15} color={INK} />
              <Text style={[styles.cardActionText, { color: INK }]}>
                {tx("boost_manage", "Gérer")}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {loadedFor !== token || (rows === null && !error) ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <FlatList
          data={filtered}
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
          ListEmptyComponent={tab === "all" && recovery.length > 0 ? null : (
            <View style={styles.emptyCard}>
              <Feather name="zap" size={28} color={ORANGE} />
              <Text style={styles.emptyTitle}>
                {error
                  ? (tx("boost_loadError", "Impossible de charger"))
                  : (tx("boost_emptyCampaigns", "Aucune campagne"))}
              </Text>
              <Text style={styles.emptySub}>
                {error || (tx("boost_emptyHint", "Créez une campagne pour booster vos annonces."))}
              </Text>
              <Pressable
                style={styles.ctaPrimary}
                onPress={() => error ? void load("refresh") : router.push("/boost-video" as any)}
                testID="flexa-boost-empty-cta"
              >
                <Feather name={error ? "refresh-cw" : "plus"} size={16} color="#fff" />
                <Text style={styles.ctaPrimaryText}>{error ? tx("pvRetry", "Retry") : tx("boost_create", "Créer")}</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 16, paddingTop: 4 },
  headerBlock: { marginBottom: 8 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    minHeight: 44,
  },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  settingsBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  topTitle: { fontSize: 18, fontWeight: "800", color: INK },
  budgetCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
    padding: 16,
    marginBottom: 14,
  },
  budgetLabel: { fontSize: 13, fontWeight: "600", color: MUTED },
  budgetRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  budgetValue: { fontSize: 28, fontWeight: "900", color: INK },
  analyticsBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  analyticsText: { fontSize: 13, fontWeight: "800", color: FOREST_DARK },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 16 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
  },
  tabActive: { backgroundColor: FOREST, borderColor: FOREST },
  tabText: { fontSize: 13, fontWeight: "700", color: MUTED },
  tabTextActive: { color: "#fff" },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: INK, marginBottom: 10 },
  perfGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
    backgroundColor: "#fff",
    marginBottom: 18,
  },
  perfCell: {
    width: "50%",
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
  },
  perfLabel: { fontSize: 12, fontWeight: "600", color: MUTED },
  perfValue: { marginTop: 4, fontSize: 20, fontWeight: "900", color: INK },
  campaignHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: FOREST,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  createBtnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
    padding: 14,
    marginBottom: 12,
  },
  cardTop: { flexDirection: "row", gap: 12, alignItems: "center" },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 15, fontWeight: "800", color: INK },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 13, fontWeight: "700", color: "#15803D" },
  moneyGrid: { marginTop: 14, gap: 6 },
  moneyRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  moneyLabel: { fontSize: 13, color: MUTED, fontWeight: "600" },
  moneyValue: { fontSize: 13, fontWeight: "800", color: INK },
  progressTrack: {
    marginTop: 12,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#E5E7EB",
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: FOREST, borderRadius: 999 },
  progressPct: { marginTop: 4, fontSize: 11, fontWeight: "700", color: MUTED, textAlign: "right" },
  cardActions: {
    marginTop: 12,
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
    paddingTop: 4,
  },
  cardAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    minHeight: 44,
  },
  renewAction: {
    backgroundColor: ORANGE,
    borderRadius: 12,
    marginVertical: 4,
  },
  cardActionText: { fontWeight: "800", color: FOREST, fontSize: 13 },
  emptyCard: {
    alignItems: "center",
    padding: 28,
    gap: 10,
    marginTop: 8,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: INK },
  emptySub: { fontSize: 13, color: MUTED, textAlign: "center", lineHeight: 18 },
  ctaPrimary: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: FOREST,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
});
