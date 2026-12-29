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
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { getApiBase } from "@/lib/api";
import { useScreenText } from "@/hooks/useScreenText";

type CommissionRow = {
  id: number;
  amount: number;
  status: string;
  cycleMonth: string;
  createdAt: string;
};
type SignupRow = {
  id: number;
  referredName: string;
  pointsAwarded: number;
  status: string;
  createdAt: string;
};

export default function ReferralHistoryScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [signups, setSignups] = useState<SignupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(`${getApiBase()}/referral/history`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Failed to load history");
        setCommissions(Array.isArray(body.commissions) ? body.commissions : []);
        setSignups(Array.isArray(body.signups) ? body.signups : []);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Failed to load"));
      } finally {
        setLoading(false);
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

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Referral history")} showBack showBrand={false} showCart={false} />
      {loading ? (
        <ActivityIndicator color="#146744" style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.err}>{error}</Text>
          <Pressable onPress={() => void load()} style={styles.retry}>
            <Text style={styles.retryText}>{tr("Retry")}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 80 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor="#146744"
            />
          }
          testID="referral-history"
        >
          <Text style={styles.h}>{tr("Commissions")}</Text>
          {commissions.length === 0 ? (
            <Text style={styles.muted}>{tr("No commissions yet")}</Text>
          ) : (
            commissions.map((c) => (
              <View key={c.id} style={styles.card}>
                <Text style={styles.amount}>
                  ${Number(c.amount).toFixed(2)} · {c.status}
                </Text>
                <Text style={styles.muted}>
                  {c.cycleMonth} · {new Date(c.createdAt).toLocaleString()}
                </Text>
              </View>
            ))
          )}
          <Text style={[styles.h, { marginTop: 12 }]}>{tr("Signups")}</Text>
          {signups.length === 0 ? (
            <Text style={styles.muted}>{tr("No referrals yet")}</Text>
          ) : (
            signups.map((s) => (
              <View key={s.id} style={styles.card}>
                <Text style={styles.amount}>
                  {s.referredName} · +{s.pointsAwarded} pts
                </Text>
                <Text style={styles.muted}>
                  {s.status} · {new Date(s.createdAt).toLocaleString()}
                </Text>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  center: { padding: 24, alignItems: "center", gap: 12 },
  err: { color: "#b91c1c", fontWeight: "600" },
  retry: {
    minHeight: 44,
    paddingHorizontal: 16,
    backgroundColor: "#146744",
    borderRadius: 10,
    justifyContent: "center",
  },
  retryText: { color: "#fff", fontWeight: "700" },
  h: { fontSize: 17, fontWeight: "700", color: "#13251D" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  amount: { fontWeight: "700", color: "#146744" },
  muted: { color: "#65736C", fontSize: 13, marginTop: 4 },
});
