/**
 * Commission promo — GET/POST /api/promo-purchase-commissions/*
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, formatWhen, money } from "@/lib/request";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type HistoryRow = {
  id: number;
  commissionAmount?: number;
  purchaseAmount?: number;
  cycleMonth?: string;
  status?: string;
  isAvailable?: boolean;
  createdAt?: string;
};

type Data = {
  pendingAmount?: number;
  pendingCount?: number;
  availableAmount?: number;
  availableCount?: number;
  totalReferrals?: number;
  buyersWhoSpent?: number;
  referralCode?: string | null;
  referralLink?: string | null;
  currentMonth?: string;
  history?: HistoryRow[];
};

export default function CommissionPromoScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        setData(await apiRequest<Data>("/promo-purchase-commissions/my", { token }));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load commissions"));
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
      if (token) void load();
    }, [authLoading, token, router, load]),
  );

  const onWithdrawBlocked = () => {
    Alert.alert(
      tr("Withdraw unavailable in app"),
      tr("Commission withdrawals are not available in the App Store / Play app (digital goods / payouts policy)."),
    );
  };

  const regen = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ referralCode?: string }>("/promo-purchase-commissions/regenerate-code", {
        token,
        method: "POST",
        body: {},
      });
      Alert.alert(tr("New code"), res.referralCode || tr("Code updated"));
      await load();
    } catch (e) {
      Alert.alert(tr("Error"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setBusy(false);
    }
  };

  const monthLabel = data?.currentMonth || "—";

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Commission promo")} showBack showBrand={false} showCart={false} />
      {!data && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={FOREST} />
          }
        >
          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroGrad}
          >
            <Text style={styles.heroEyebrow}>{tr("Referral earnings")}</Text>
            <Text style={styles.heroTitle}>{tr("Commission promo")}</Text>
            <Text style={styles.heroSub}>
              {tr("Share your code. Pending commissions unlock the following month.")}
            </Text>
          </LinearGradient>

          <View style={styles.body}>
            {error ? (
              <View style={styles.banner}>
                <View style={styles.bannerIcon}>
                  <Feather name="alert-circle" size={18} color="#B91C1C" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerText}>{error}</Text>
                  <Pressable testID="auto-commission-promo-8229828e" onPress={() => void load()}>
                    <Text style={styles.retry}>{tr("Retry")}</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={styles.statsGrid}>
              <View style={styles.statTile}>
                <View style={[styles.iconTile, { backgroundColor: "#FFFBEB" }]}>
                  <Feather name="clock" size={16} color="#B45309" />
                </View>
                <Text style={styles.statValue}>{money(data?.pendingAmount)}</Text>
                <Text style={styles.statLabel}>{tr("Pending")} ({monthLabel})</Text>
                <Text style={styles.statMeta}>{tr("{0} sales", data?.pendingCount ?? 0)}</Text>
              </View>
              <View style={styles.statTile}>
                <View style={[styles.iconTile, { backgroundColor: MINT }]}>
                  <Feather name="check-circle" size={16} color={FOREST_DARK} />
                </View>
                <Text style={[styles.statValue, { color: FOREST }]}>{money(data?.availableAmount)}</Text>
                <Text style={styles.statLabel}>{tr("Available")}</Text>
                <Text style={styles.statMeta}>{tr("{0} ready", data?.availableCount ?? 0)}</Text>
              </View>
              <View style={styles.statTile}>
                <View style={[styles.iconTile, { backgroundColor: "#EFF6FF" }]}>
                  <Feather name="users" size={16} color="#1D4ED8" />
                </View>
                <Text style={styles.statValue}>{data?.totalReferrals ?? 0}</Text>
                <Text style={styles.statLabel}>{tr("Signups")}</Text>
                <Text style={styles.statMeta}>{tr("via your link")}</Text>
              </View>
              <View style={styles.statTile}>
                <View style={[styles.iconTile, { backgroundColor: "#FFF7ED" }]}>
                  <Feather name="shopping-cart" size={16} color={ORANGE} />
                </View>
                <Text style={styles.statValue}>{data?.buyersWhoSpent ?? 0}</Text>
                <Text style={styles.statLabel}>{tr("Buyers")}</Text>
                <Text style={styles.statMeta}>{tr("who spent")}</Text>
              </View>
            </View>

            <View style={styles.premiumCard}>
              <View style={styles.cardAccent} />
              <View style={styles.cardHead}>
                <View style={[styles.iconTile, { backgroundColor: MINT }]}>
                  <Feather name="link-2" size={18} color={FOREST_DARK} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardEyebrow}>{tr("Your referral code")}</Text>
                  <Text style={styles.code}>{data?.referralCode || "—"}</Text>
                </View>
              </View>
              <Text style={styles.meta}>
                {tr("{0} signups · {1} buyers", data?.totalReferrals ?? 0, data?.buyersWhoSpent ?? 0)}
              </Text>
              <View style={styles.actions}>
                <Pressable
                  testID="auto-commission-promo-bf7aa47c"
                  style={styles.btn}
                  onPress={() =>
                    void Share.share({
                      message:
                        data?.referralLink ||
                        `https://flexamarket.com/auth/register?ref=${data?.referralCode}`,
                    })
                  }
                >
                  <Feather name="share-2" size={16} color="#fff" />
                  <Text style={styles.btnText}>{tr("Share")}</Text>
                </Pressable>
                <Pressable
                  testID="auto-commission-promo-70682641"
                  style={styles.btnGhost}
                  onPress={() => void regen()}
                  disabled={busy}
                >
                  <Feather name="refresh-cw" size={15} color={FOREST_DARK} />
                  <Text style={styles.btnGhostText}>{tr("New code")}</Text>
                </Pressable>
              </View>
              <Pressable
                testID="commission-withdraw-blocked"
                style={[styles.withdraw, styles.withdrawBlocked]}
                onPress={onWithdrawBlocked}
              >
                <Feather name="lock" size={14} color="#64748B" />
                <Text style={styles.btnTextBlocked}>
                  {tr("Withdraw unavailable in app")}
                  {data?.availableAmount ? ` · ${money(data.availableAmount)}` : ""}
                </Text>
              </Pressable>
              <Text style={styles.withdrawHint}>
                {tr("Share and track your commissions here. Withdrawals are not available in the app.")}
              </Text>
            </View>

            <View style={styles.sectionHead}>
              <Feather name="list" size={16} color={FOREST_DARK} />
              <Text style={styles.section}>{tr("History")}</Text>
            </View>
            {(data?.history ?? []).length === 0 ? (
              <View style={styles.emptyCard}>
                <Feather name="inbox" size={24} color="#94A3B8" />
                <Text style={styles.empty}>{tr("No commission history yet.")}</Text>
              </View>
            ) : (
              (data?.history ?? []).map((h) => (
                <View key={h.id} style={styles.historyCard}>
                  <View style={styles.historyLeft}>
                    <View style={[styles.iconTile, { backgroundColor: h.isAvailable ? MINT : "#F1F5F9" }]}>
                      <Feather name="dollar-sign" size={16} color={h.isAvailable ? FOREST : "#64748B"} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{money(h.commissionAmount)}</Text>
                      <Text style={styles.rowMeta}>
                        {tr("Purchase")} {money(h.purchaseAmount)} · {h.cycleMonth} · {h.status}
                      </Text>
                      <Text style={styles.rowWhen}>{formatWhen(h.createdAt)}</Text>
                    </View>
                  </View>
                  {h.isAvailable ? (
                    <View style={styles.readyPill}>
                      <Text style={styles.ready}>{tr("Ready")}</Text>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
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
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 6 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 8, lineHeight: 19 },
  body: { paddingHorizontal: 16, paddingTop: 14 },
  banner: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: "#FEF2F2",
    padding: 12,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  bannerText: { color: "#B91C1C", fontWeight: "600", fontSize: 13 },
  retry: { color: FOREST, fontWeight: "800", marginTop: 6, fontSize: 13 },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 14,
  },
  statTile: {
    width: "47%",
    flexGrow: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    padding: 12,
    alignItems: "center",
    gap: 4,
  },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  statLabel: { fontSize: 10, color: "#64748B", fontWeight: "700", textAlign: "center" },
  statValue: { fontSize: 17, fontWeight: "900", color: FOREST_DARK, textAlign: "center" },
  statMeta: { fontSize: 11, color: "#94A3B8", fontWeight: "600" },
  premiumCard: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    marginBottom: 16,
    overflow: "hidden",
  },
  cardAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: FOREST,
  },
  cardHead: { flexDirection: "row", gap: 12, alignItems: "center" },
  cardEyebrow: { fontSize: 11, color: "#94A3B8", fontWeight: "800", textTransform: "uppercase" },
  code: { fontSize: 24, fontWeight: "900", color: FOREST, marginTop: 2 },
  meta: { color: "#64748B", marginTop: 10, fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: FOREST,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnText: { color: "#fff", fontWeight: "800" },
  btnGhost: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    backgroundColor: MINT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnGhostText: { fontWeight: "800", color: FOREST_DARK, fontSize: 13 },
  withdraw: {
    marginTop: 12,
    minHeight: 44,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  withdrawBlocked: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  btnTextBlocked: { color: "#64748B", fontWeight: "800", textAlign: "center", fontSize: 12, flexShrink: 1 },
  withdrawHint: { marginTop: 10, fontSize: 12, color: "#64748B", lineHeight: 17 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  section: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  emptyCard: {
    alignItems: "center",
    padding: 24,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    gap: 8,
  },
  empty: { color: "#64748B", fontWeight: "600" },
  historyCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
  },
  historyLeft: { flex: 1, flexDirection: "row", gap: 10, alignItems: "flex-start" },
  rowTitle: { fontWeight: "900", color: "#0F172A", fontSize: 15 },
  rowMeta: { fontSize: 12, color: "#64748B", marginTop: 2, lineHeight: 17 },
  rowWhen: { fontSize: 11, color: "#94A3B8", marginTop: 2 },
  readyPill: {
    backgroundColor: MINT,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  ready: { color: FOREST, fontWeight: "800", fontSize: 11 },
});