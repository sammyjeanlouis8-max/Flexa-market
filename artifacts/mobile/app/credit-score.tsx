/**
 * Credit score — GET /api/credit-score/my
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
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
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/request";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

type Score = {
  score?: number;
  grade?: string;
  band?: string;
  factors?: {
    label?: string;
    name?: string;
    impact?: string;
    value?: string | number;
    points?: number;
  }[];
  updatedAt?: string;
  explanation?: string;
};

function meterRatio(score: number): number {
  if (!score || score <= 0) return 0;
  return Math.min(1, Math.max(0, score / 100));
}

export default function CreditScoreScreen() {
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const [data, setData] = useState<Score | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        setData(await apiRequest<Score>("/credit-score/my", { token }));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load credit score");
        setData(null);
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

  const score = Number(data?.score ?? 0);
  const grade = data?.grade || data?.band || "—";
  const fill = useMemo(() => meterRatio(score), [score]);

  return (
    <View style={styles.root}>
      <AppHeader title="Credit Score" showBack />
      {!data && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
        >
          {error ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>{error}</Text>
              <Pressable testID="auto-credit-score-50f4e92a" onPress={() => void load()}>
                <Text style={styles.retry}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <LinearGradient
            colors={[FOREST, FOREST_DARK]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <Text style={styles.label}>Flexa seller score</Text>
            <View style={styles.scoreRow}>
              <Text style={styles.score}>{score > 0 ? score : "—"}</Text>
              <View style={styles.gradePill}>
                <Feather name="award" size={14} color="#fff" />
                <Text style={styles.grade}>Grade {grade}</Text>
              </View>
            </View>
            <View style={styles.meterTrack}>
              <View style={[styles.meterFill, { width: `${Math.round(fill * 100)}%` }]} />
            </View>
            <Text style={styles.meterHint}>
              {score > 0 ? `Score position on a 0–100 scale` : "Score will appear when available"}
            </Text>
            {data?.explanation ? <Text style={styles.explain}>{data.explanation}</Text> : null}
            {data?.updatedAt ? (
              <Text style={styles.updated}>Updated {new Date(data.updatedAt).toLocaleDateString()}</Text>
            ) : null}
          </LinearGradient>

          <Text style={styles.section}>Factors</Text>
          {(data?.factors ?? []).length === 0 && !error ? (
            <View style={styles.emptyCard}>
              <Feather name="bar-chart-2" size={22} color={FOREST} />
              <Text style={styles.empty}>No factor breakdown returned.</Text>
            </View>
          ) : (
            (data?.factors ?? []).map((f, i) => {
              const pts = f.points;
              const positive = typeof pts === "number" ? pts >= 0 : true;
              return (
                <View key={i} style={styles.row}>
                  <View style={styles.factorIcon}>
                    <Feather name="trending-up" size={16} color={FOREST} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{f.label || f.name || `Factor ${i + 1}`}</Text>
                    {f.value != null ? <Text style={styles.rowMeta}>{String(f.value)}</Text> : null}
                  </View>
                  <Text style={[styles.points, !positive && styles.pointsNeg]}>
                    {f.points != null ? `${f.points > 0 ? "+" : ""}${f.points}` : f.impact || ""}
                  </Text>
                </View>
              );
            })
          )}
          <Pressable testID="auto-credit-score-47bbec23" style={styles.linkBtn} onPress={() => router.push("/loans")}>
            <Text style={styles.linkText}>Check loan eligibility</Text>
            <Feather name="chevron-right" size={18} color={FOREST} />
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  banner: {
    backgroundColor: "#FEF2F2",
    padding: 12,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  bannerText: { color: "#B91C1C" },
  retry: { color: FOREST, fontWeight: "700", marginTop: 4 },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  label: { color: "rgba(255,255,255,0.8)", fontWeight: "700", fontSize: 12, textTransform: "uppercase" },
  scoreRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: 6,
    gap: 12,
  },
  score: { fontSize: 52, fontWeight: "900", color: "#fff", lineHeight: 56 },
  gradePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    marginBottom: 8,
  },
  grade: { color: "#fff", fontWeight: "800", fontSize: 14 },
  meterTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginTop: 14,
    overflow: "hidden",
  },
  meterFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#fff",
  },
  meterHint: { marginTop: 8, fontSize: 11, color: "rgba(255,255,255,0.75)", fontWeight: "600" },
  explain: { marginTop: 10, color: "rgba(255,255,255,0.92)", lineHeight: 20, fontSize: 13 },
  updated: { marginTop: 8, fontSize: 11, color: "rgba(255,255,255,0.65)", fontWeight: "600" },
  section: {
    fontWeight: "800",
    fontSize: 11,
    marginBottom: 8,
    marginLeft: 4,
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  emptyCard: {
    alignItems: "center",
    gap: 8,
    padding: 20,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  empty: { color: "#64748B", fontWeight: "600" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
  },
  factorIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  rowTitle: { fontWeight: "700", color: colors.light.text },
  rowMeta: { color: "#64748B", fontSize: 12, marginTop: 2 },
  points: { fontWeight: "800", color: FOREST, fontSize: 15 },
  pointsNeg: { color: colors.light.destructive },
  linkBtn: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingVertical: 14,
  },
  linkText: { color: FOREST, fontWeight: "800" },
});