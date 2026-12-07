/**
 * Flexa Market Referral Program — authenticated dashboard.
 * Uses GET /api/referral/me + POST /api/referral/payout (country-gated).
 */
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import ReferralScreen, {
  type ReferralData,
} from "@/components/referral/ReferralScreen";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";

const FALLBACK: Record<string, string> = {
  "referral.earnings": "Referral earnings",
  "referral.available": "Available",
  "referral.totalEarned": "Total earned",
  "referral.pending": "Pending",
  "referral.paid": "Paid out",
  "referral.count": "Referrals",
  "referral.rank": "Your rank",
  "referral.inviteFriends": "Invite friends",
  "referral.yourCode": "Your referral code",
  "referral.requestPayout": "Request payout",
  "referral.payoutOnWeb": "Request payout on website",
  "referral.commissionHistory": "Referral history",
  "referral.leaderboard": "Top referrers",
  "referral.yourPoints": "Your points",
  "referral.leaderboardEmpty": "No leaderboard yet",
  "referral.loadError": "Could not load referral dashboard",
  "referral.retry": "Retry",
  "referral.copied": "Code copied",
  "referral.payoutOk": "Payout submitted",
  "referral.payoutWebHint": "Open flexamarket.com to finish Haiti / web payouts.",
  "common.copy": "Copy",
  "common.share": "Share",
};

export default function ReferralRoute() {
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const { t: tLang } = useLanguage();
  const t = useCallback(
    (key: string) => {
      const v = tLang(key);
      if (v && v !== key) return v;
      return FALLBACK[key] || key;
    },
    [tLang],
  );

  const [data, setData] = useState<ReferralData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payoutLoading, setPayoutLoading] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(`${getApiBase()}/referral/me`, {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || t("referral.loadError"));
        setData({
          currency: body.currency || "USD",
          totalEarned: Number(body.totalEarned) || 0,
          available: Number(body.available) || 0,
          pending: Number(body.pending) || 0,
          paid: Number(body.paid) || 0,
          code: body.code || "",
          inviteUrl: body.inviteUrl || "",
          referrals: Number(body.referrals) || 0,
          points: Number(body.points) || 0,
          rank: Number(body.rank) || 0,
          qualifiedSales: Number(body.qualifiedSales) || 0,
          payoutMode: body.payoutMode || "unavailable",
          leaderboard: Array.isArray(body.leaderboard) ? body.leaderboard : [],
        });
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : t("referral.loadError"));
        setData(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, t],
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

  const onCopy = async (code: string) => {
    if (!code) return;
    // Share sheet doubles as a reliable cross-platform "copy/send" without extra deps.
    await Share.share({ message: code });
    Alert.alert(t("referral.copied"));
  };

  const onRequestPayout = async () => {
    if (!token || !data) return;
    if (data.payoutMode === "web") {
      const url = "https://flexamarket.com/referral";
      Alert.alert(t("referral.payoutOnWeb"), t("referral.payoutWebHint"), [
        { text: "OK", style: "cancel" },
        {
          text: "Open",
          onPress: () => {
            void WebBrowser.openBrowserAsync(url);
          },
        },
      ]);
      return;
    }
    if (data.payoutMode === "unavailable") {
      Alert.alert(t("referral.payoutOnWeb"), t("referral.payoutWebHint"));
      return;
    }
    setPayoutLoading(true);
    try {
      const res = await fetch(`${getApiBase()}/referral/payout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          idempotencyKey: `native-${Date.now()}`,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.code === "REFERRAL_PAYOUT_WEB_ONLY" && body.payoutWebUrl) {
          await WebBrowser.openBrowserAsync(String(body.payoutWebUrl));
          return;
        }
        throw new Error(body.error || "Payout failed");
      }
      Alert.alert(t("referral.payoutOk"));
      await load("refresh");
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Payout failed");
    } finally {
      setPayoutLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <AppHeader title="Flexa Market" showBack showBrand showCart={false} />
      {loading && !data ? (
        <View style={styles.center}>
          <ActivityIndicator color="#146744" />
        </View>
      ) : error && !data ? (
        <View style={styles.center}>
          <Text style={styles.err}>{error}</Text>
          <Pressable style={styles.retry} onPress={() => void load()} testID="referral-retry">
            <Text style={styles.retryText}>{t("referral.retry")}</Text>
          </Pressable>
        </View>
      ) : data ? (
        <ReferralScreen
          data={data}
          payoutLoading={payoutLoading}
          onRequestPayout={() => void onRequestPayout()}
          onCopy={(c) => void onCopy(c)}
          onHistory={() => router.push("/referral/history" as any)}
          t={t}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor="#146744"
            />
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  err: { color: "#b91c1c", textAlign: "center", fontWeight: "600" },
  retry: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: "#146744",
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: "#fff", fontWeight: "700" },
});
