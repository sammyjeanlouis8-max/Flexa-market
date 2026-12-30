import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { reportContent } from "@/lib/engagementApi";
import {
  fetchMyServicesBusinesses,
  fetchServicesBusinessReviews,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

type Review = {
  id: number;
  overallRating: number;
  comment: string;
  ownerReply?: string | null;
};

export default function ServicesCenterReviewsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [businessId, setBusinessId] = useState(bidParam);

  const load = useCallback(async () => {
    setError(null);
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyServicesBusinesses({ token });
      id = mine[0]?.id || 0;
      setBusinessId(id);
    }
    if (!id) {
      setRows([]);
      return;
    }
    setRows(await fetchServicesBusinessReviews(id, { token }));
  }, [bidParam, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: any) => setError(e?.message || t("services_loadError")))
      .finally(() => setLoading(false));
  }, [load, t]);

  return (
    <ServicesShell title={t("services_reviews") || "Reviews"}>
      <Pressable testID="auto-center-reviews-6322b40a"
        onPress={() =>
          router.push(
            businessId
              ? (`/services/center?businessId=${businessId}` as any)
              : ("/services/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("services_centerTitle") || "Provider center"}</Text>
      </Pressable>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : !rows.length ? (
        <Text style={styles.muted}>{t("services_noReviews") || "No reviews yet."}</Text>
      ) : (
        rows.map((r) => (
          <View key={r.id} style={styles.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={styles.rating}>★ {r.overallRating.toFixed(1)}</Text>
              {token ? (
                <Pressable
                  testID={`services-center-review-report-${r.id}`}
                  hitSlop={8}
                  onPress={() =>
                    Alert.alert(
                      t("services_reportReview") || "Report review",
                      t("services_reportReviewBody") || "Report this review as inappropriate?",
                      [
                        { text: t("common_cancel") || "Cancel", style: "cancel" },
                        {
                          text: t("services_report") || "Report",
                          style: "destructive",
                          onPress: () =>
                            void reportContent(
                              {
                                targetType: "services_review",
                                targetId: r.id,
                                reason: "Inappropriate services review",
                              },
                              token,
                            )
                              .then(() =>
                                Alert.alert(
                                  t("services_reported") || "Reported",
                                  t("services_reportedBody") || "Thanks — moderators will review.",
                                ),
                              )
                              .catch((e: unknown) =>
                                Alert.alert(
                                  t("services_reportFailed") || "Report failed",
                                  e instanceof Error ? e.message : tr("Try again"),
                                ),
                              ),
                        },
                      ],
                    )
                  }
                >
                  <Text style={{ color: "#b91c1c", fontWeight: "700", fontSize: 12 }}>
                    {t("services_report") || "Report"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.comment}>{r.comment || "—"}</Text>
            {r.ownerReply ? <Text style={styles.reply}>{tr("Reply:")} {r.ownerReply}</Text> : null}
          </View>
        ))
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontWeight: "600", fontSize: 13 },
  error: { color: "#b91c1c", fontSize: 13 },
  muted: { color: T.muted, fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 10,
  },
  rating: { fontWeight: "800", color: T.ink, marginBottom: 4 },
  comment: { color: T.ink, fontSize: 13, lineHeight: 18 },
  reply: { marginTop: 8, color: T.muted, fontSize: 12 },
});
