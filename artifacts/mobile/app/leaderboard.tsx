/**
 * Referral leaderboard — GET /api/referrals/leaderboard + /referrals/my-stats
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/request";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type Row = {
  rank: number;
  id: number;
  name: string;
  referralPoints: number;
  referralCount: number;
};

type MyStats = {
  referralCode?: string | null;
  referralLink?: string | null;
  referralPoints?: number;
  referralCount?: number;
  leaderboardRank?: number;
};

function rankStyle(rank: number) {
  if (rank === 1) return { bg: "#FFFBEB", fg: "#B45309", border: "#FDE68A" };
  if (rank === 2) return { bg: "#F1F5F9", fg: "#475569", border: "#CBD5E1" };
  if (rank === 3) return { bg: "#FFF7ED", fg: ORANGE, border: "#FED7AA" };
  return { bg: MINT, fg: FOREST_DARK, border: "#A7F3D0" };
}

export default function LeaderboardScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mine, setMine] = useState<MyStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "refresh") setRefreshing(true);
      try {
        const board = await apiRequest<{ leaderboard: Row[] }>("/referrals/leaderboard");
        setRows(board.leaderboard ?? []);
        if (token) {
          try {
            setMine(await apiRequest<MyStats>("/referrals/my-stats", { token }));
          } catch {
            setMine(null);
          }
        }
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load leaderboard"));
        setRows((p) => p ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const share = async () => {
    const link = mine?.referralLink || (mine?.referralCode ? `https://flexamarket.com/auth/register?ref=${mine.referralCode}` : null);
    if (!link) {
      if (!token) router.push("/auth/login");
      return;
    }
    await Share.share({ message: tr("Join Flexa Market with my code {0}: {1}", mine?.referralCode, link) });
  };

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Referral Program")} showBack />
      {rows === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <FlatList
          data={rows ?? []}
          keyExtractor={(r) => String(r.id)}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={FOREST} />
          }
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              {error ? (
                <View style={styles.banner}>
                  <Text style={styles.bannerText}>{error}</Text>
                </View>
              ) : null}

              <LinearGradient
                colors={[FOREST, FOREST_DARK]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.hero}
              >
                <Text style={styles.heroEyebrow}>{tr("Growth")}</Text>
                <Text style={styles.heroTitle}>{tr("Top referrers")}</Text>
                <Text style={styles.heroSub}>
                  {tr("Merchants who refer the most earn higher visibility.")}
                </Text>
                {rows && rows.length > 0 ? (
                  <View style={styles.heroStats}>
                    <View style={styles.heroStat}>
                      <Text style={styles.heroStatValue}>{rows.length}</Text>
                      <Text style={styles.heroStatLabel}>{tr("Ranked")}</Text>
                    </View>
                    {mine ? (
                      <>
                        <View style={styles.heroStat}>
                          <Text style={styles.heroStatValue}>{mine.referralPoints ?? 0}</Text>
                          <Text style={styles.heroStatLabel}>{tr("Your pts")}</Text>
                        </View>
                        <View style={styles.heroStat}>
                          <Text style={styles.heroStatValue}>{mine.referralCount ?? 0}</Text>
                          <Text style={styles.heroStatLabel}>{tr("Referrals")}</Text>
                        </View>
                      </>
                    ) : null}
                  </View>
                ) : null}
              </LinearGradient>

              {mine ? (
                <View style={styles.mine}>
                  <View style={styles.mineHead}>
                    <View style={styles.mineIcon}>
                      <Feather name="user" size={16} color={FOREST} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.mineTitle}>{tr("Your rank #")}{mine.leaderboardRank ?? "—"}</Text>
                      <Text style={styles.mineMeta}>
                        {mine.referralPoints ?? 0} {tr("pts ·")} {mine.referralCount ?? 0} referrals
                      </Text>
                    </View>
                  </View>
                  {mine.referralCode ? (
                    <Text style={styles.code}>{tr("Code:")} {mine.referralCode}</Text>
                  ) : null}
                  <Pressable testID="auto-leaderboard-095cf8e0" style={styles.share} onPress={() => void share()}>
                    <Feather name="share-2" size={16} color="#fff" />
                    <Text style={styles.shareText}>{tr("Share invite")}</Text>
                  </Pressable>
                </View>
              ) : !authLoading && !token ? (
                <Pressable
                  testID="auto-leaderboard-d4e24e90"
                  style={styles.share}
                  onPress={() => router.push("/auth/login")}
                >
                  <Text style={styles.shareText}>{tr("Log in to see your rank")}</Text>
                </Pressable>
              ) : null}

              <Text style={styles.leaderLabel}>{tr("Leaderboard")}</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.empty}>{tr("No referral rankings yet")}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const rs = rankStyle(item.rank);
            return (
              <View style={styles.row}>
                <View style={styles.rowAccent} />
                <View style={[styles.rank, { backgroundColor: rs.bg, borderColor: rs.border }]}>
                  <Text style={[styles.rankText, { color: rs.fg }]}>{item.rank}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.meta}>
                    {item.referralCount} {tr("referrals ·")} {item.referralPoints} pts
                  </Text>
                </View>
                {item.rank <= 3 ? <Feather name="award" size={18} color={ORANGE} /> : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { alignItems: "center", justifyContent: "center", padding: 24 },
  hero: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  heroStats: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  heroStat: {
    flexGrow: 1,
    minWidth: "28%",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
  },
  heroStatValue: { fontSize: 18, fontWeight: "900", color: "#fff" },
  heroStatLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.85)",
    marginTop: 2,
    textAlign: "center",
  },
  banner: {
    backgroundColor: "#FEF2F2",
    padding: 12,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  bannerText: { color: "#B91C1C" },
  mine: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 12,
  },
  mineHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  mineIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  mineTitle: { fontWeight: "800", color: colors.light.text, fontSize: 16 },
  mineMeta: { color: "#64748B", marginTop: 2 },
  code: { marginTop: 10, fontWeight: "700", color: FOREST },
  share: {
    marginTop: 12,
    height: 48,
    borderRadius: 14,
    backgroundColor: FOREST,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  shareText: { color: "#fff", fontWeight: "800" },
  leaderLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginLeft: 4,
    marginBottom: 8,
  },
  empty: { color: "#94A3B8", fontWeight: "600" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
    overflow: "hidden",
  },
  rowAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: FOREST,
  },
  rank: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  rankText: { fontWeight: "900", fontSize: 15 },
  name: { fontWeight: "700", color: colors.light.text },
  meta: { fontSize: 12, color: "#64748B", marginTop: 2 },
});