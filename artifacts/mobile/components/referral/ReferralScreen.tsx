import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Share,
  ActivityIndicator,
  type RefreshControlProps,
} from "react-native";

export type ReferralData = {
  currency: string;
  totalEarned: number;
  available: number;
  pending: number;
  paid: number;
  code: string;
  inviteUrl: string;
  referrals: number;
  points: number;
  rank: number;
  qualifiedSales?: number;
  payoutMode: "stripe" | "web" | "unavailable";
  leaderboard: {
    id: string;
    name: string;
    referrals: number;
    points: number;
  }[];
};

type Props = {
  data: ReferralData;
  payoutLoading: boolean;
  onRequestPayout: () => void;
  onCopy: (code: string) => void;
  onHistory: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
  refreshControl?: React.ReactElement<RefreshControlProps>;
};

export default function ReferralScreen({
  data,
  payoutLoading,
  onRequestPayout,
  onCopy,
  onHistory,
  t,
  refreshControl,
}: Props) {
  const money = (amount: number) =>
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: data.currency || "USD",
    }).format(amount);

  const stats: [string, string][] = [
    ["referral.pending", money(data.pending)],
    ["referral.paid", money(data.paid)],
    ["referral.count", String(data.referrals)],
    ["referral.rank", `#${data.rank}`],
  ];

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      testID="referral-dashboard"
      refreshControl={refreshControl}
    >
      <Text style={s.title}>{t("referral.earnings")}</Text>

      <View style={s.hero} testID="referral-hero">
        <Text style={s.light}>{t("referral.available")}</Text>
        <Text style={s.amount} testID="referral-available-amount">
          {money(data.available)}
        </Text>
        <Text style={s.light}>
          {t("referral.totalEarned")}: {money(data.totalEarned)}
        </Text>

        <Pressable
          accessibilityRole="button"
          testID="referral-request-payout"
          disabled={
            payoutLoading ||
            data.available <= 0 ||
            data.payoutMode === "unavailable"
          }
          onPress={onRequestPayout}
          style={({ pressed }) => [
            s.payout,
            (payoutLoading ||
              data.available <= 0 ||
              data.payoutMode === "unavailable") && { opacity: 0.5 },
            pressed && { opacity: 0.8 },
          ]}
        >
          {payoutLoading ? (
            <ActivityIndicator color="#146744" />
          ) : (
            <Text style={s.greenText}>
              {t(
                data.payoutMode === "web"
                  ? "referral.payoutOnWeb"
                  : "referral.requestPayout",
              )}
            </Text>
          )}
        </Pressable>
      </View>

      <View style={s.grid}>
        {stats.map(([label, value]) => (
          <View key={label} style={s.stat}>
            <Text style={s.label}>{t(label)}</Text>
            <Text style={s.value}>{value}</Text>
          </View>
        ))}
      </View>

      <View style={s.card}>
        <Text style={s.section}>{t("referral.inviteFriends")}</Text>
        <Text style={s.label}>{t("referral.yourCode")}</Text>
        <Text style={s.code} testID="referral-code">
          {data.code || "—"}
        </Text>

        <View style={s.row}>
          <Pressable
            style={s.outline}
            onPress={() => onCopy(data.code)}
            testID="referral-copy"
          >
            <Text style={s.greenText}>{t("common.copy")}</Text>
          </Pressable>

          <Pressable
            style={s.button}
            testID="referral-share"
            onPress={() =>
              Share.share({
                message: data.inviteUrl,
              })
            }
          >
            <Text style={s.white}>{t("common.share")}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable style={s.card} onPress={onHistory} testID="referral-history-link">
        <Text style={s.section}>
          {t("referral.commissionHistory")} ›
        </Text>
      </Pressable>

      <Text style={s.section}>{t("referral.leaderboard")}</Text>
      <Text style={s.label}>
        {t("referral.yourPoints")}: {data.points}
      </Text>

      {data.leaderboard.length === 0 ? (
        <Text style={s.label}>{t("referral.leaderboardEmpty")}</Text>
      ) : (
        data.leaderboard.map((item, index) => (
          <View key={item.id} style={s.leader} testID={`referral-leader-${item.id}`}>
            <Text style={s.rank}>{index + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{item.name}</Text>
              <Text style={s.label}>
                {item.referrals} {t("referral.count")}
                {" · "}
                {item.points} pts
              </Text>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, paddingBottom: 100, gap: 12 },
  title: { fontSize: 24, fontWeight: "700", color: "#13251D" },
  hero: { backgroundColor: "#146744", borderRadius: 18, padding: 20 },
  light: { color: "#DDEFE5", fontSize: 13 },
  amount: {
    color: "#FFFFFF",
    fontSize: 36,
    fontWeight: "700",
    marginVertical: 8,
  },
  payout: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 16,
    minHeight: 44,
    justifyContent: "center",
  },
  greenText: { color: "#146744", fontWeight: "700", fontSize: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: {
    flexGrow: 1,
    flexBasis: "45%",
    padding: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
  },
  label: { color: "#65736C", fontSize: 13 },
  value: { color: "#13251D", fontSize: 21, fontWeight: "700", marginTop: 5 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  section: { color: "#13251D", fontSize: 17, fontWeight: "700" },
  code: { color: "#146744", fontSize: 23, fontWeight: "700" },
  row: { flexDirection: "row", gap: 10 },
  button: {
    flex: 1,
    backgroundColor: "#146744",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  outline: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#146744",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  white: { color: "#FFFFFF", fontWeight: "700" },
  leader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
  },
  rank: { color: "#146744", fontSize: 18, fontWeight: "700", minWidth: 26 },
  name: { color: "#13251D", fontWeight: "600", fontSize: 15 },
});
