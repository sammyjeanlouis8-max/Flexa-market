import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchBeautyReviews,
  fetchMyBeautyBusinesses,
  replyToBeautyReview,
} from "@/lib/beautyApi";
import { reportContent } from "@/lib/engagementApi";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type ReviewRow = {
  id: number;
  overallRating?: number;
  comment?: string | null;
  ownerReply?: string | null;
};

export default function BeautyCenterReviewsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [businessId, setBusinessId] = useState(bidParam);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyBeautyBusinesses({ token });
      id = mine[0]?.id || 0;
    }
    setBusinessId(id);
    if (!id) {
      setRows([]);
      return;
    }
    setRows(await fetchBeautyReviews(id, { token }));
  }, [bidParam, token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: any) => {
          setError(e?.message || t("beauty_loadError"));
          setRows([]);
        })
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  const avgRating = useMemo(() => {
    const rated = rows.filter((r) => (r.overallRating ?? 0) > 0);
    if (!rated.length) return null;
    return rated.reduce((s, r) => s + (r.overallRating ?? 0), 0) / rated.length;
  }, [rows]);

  async function sendReply(reviewId: number) {
    if (!token) return;
    const reply = replyMap[reviewId]?.trim();
    if (!reply) return;
    setBusyId(reviewId);
    try {
      await replyToBeautyReview(reviewId, { token }, { reply });
      setReplyMap((m) => ({ ...m, [reviewId]: "" }));
      await load();
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <BeautyShell title={t("beauty_reviews") || "Reviews"} scroll={false}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <Pressable
          onPress={() =>
            router.push(
              businessId
                ? (`/beauty/center?businessId=${businessId}` as any)
                : ("/beauty/center" as any),
            )
          }
          style={styles.backRow}
        >
          <Feather name="arrow-left" size={16} color={FOREST} />
          <Text style={styles.back}>{t("beauty_tabCenter") || "Center"}</Text>
        </Pressable>

        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("beauty_reviewsManage") || t("beauty_reviews")}</Text>
          <Text style={styles.heroTitle}>{t("beauty_reviews") || "Reviews"}</Text>
          {!loading ? (
            <View style={styles.heroMeta}>
              <View style={styles.heroPill}>
                <Feather name="message-circle" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>
                  {rows.length} {t("beauty_reviews") || "reviews"}
                </Text>
              </View>
              {avgRating != null ? (
                <View style={styles.heroPill}>
                  <Feather name="star" size={13} color={ORANGE} />
                  <Text style={styles.heroPillText}>{avgRating.toFixed(1)}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </LinearGradient>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <View style={styles.emptyCard}>
            <Feather name="alert-circle" size={22} color="#b91c1c" />
            <Text style={styles.err}>{error}</Text>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconTile}>
              <Feather name="star" size={22} color={FOREST_DARK} />
            </View>
            <Text style={styles.emptyTitle}>{t("beauty_emptyReviewsTitle") || "No reviews yet"}</Text>
          </View>
        ) : (
          rows.map((r) => (
            <View key={r.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.ratingTile}>
                  <Feather name="star" size={14} color={ORANGE} />
                  <Text style={styles.rating}>{r.overallRating ?? "—"}</Text>
                </View>
                {token ? (
                  <Pressable
                    testID={`beauty-center-review-report-${r.id}`}
                    hitSlop={8}
                    onPress={() =>
                      Alert.alert(
                        t("beauty_reportReview") || "Report review",
                        t("beauty_reportReviewBody") || "Report this review as inappropriate?",
                        [
                          { text: t("common_cancel") || "Cancel", style: "cancel" },
                          {
                            text: t("beauty_report") || "Report",
                            style: "destructive",
                            onPress: () =>
                              void reportContent(
                                {
                                  targetType: "beauty_review",
                                  targetId: r.id,
                                  reason: "Inappropriate beauty center review",
                                },
                                token,
                              )
                                .then(() =>
                                  Alert.alert(
                                    t("beauty_reported") || "Reported",
                                    t("beauty_reportedBody") || "Thanks — moderators will review.",
                                  ),
                                )
                                .catch((e: unknown) =>
                                  Alert.alert(
                                    t("beauty_reportFailed") || "Report failed",
                                    e instanceof Error ? e.message : tr("Try again"),
                                  ),
                                ),
                          },
                        ],
                      )
                    }
                  >
                    <Text style={{ color: "#b91c1c", fontWeight: "700", fontSize: 12 }}>
                      {t("beauty_report") || "Report"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {r.comment ? <Text style={styles.comment}>{r.comment}</Text> : null}
              {r.ownerReply ? (
                <View style={styles.replyBox}>
                  <Feather name="corner-down-right" size={14} color={FOREST} />
                  <Text style={styles.reply}>{r.ownerReply}</Text>
                </View>
              ) : (
                <View style={styles.form}>
                  <TextInput
                    style={styles.input}
                    value={replyMap[r.id] || ""}
                    onChangeText={(v) => setReplyMap((m) => ({ ...m, [r.id]: v }))}
                    placeholder={t("beauty_reply") || "Reply"}
                    placeholderTextColor={T.muted}
                  />
                  <Pressable
                    style={[styles.btn, (busyId === r.id || !replyMap[r.id]?.trim()) && { opacity: 0.6 }]}
                    disabled={busyId === r.id || !replyMap[r.id]?.trim()}
                    onPress={() => void sendReply(r.id)}
                  >
                    <Feather name="send" size={14} color={T.white} />
                    <Text style={styles.btnText}>{t("beauty_reply") || "Reply"}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  back: { color: FOREST, fontWeight: "800", fontSize: 13 },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  ratingTile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  rating: { fontWeight: "800", color: FOREST_DARK, fontSize: 14 },
  comment: { marginTop: 6, color: T.ink, fontSize: 14, lineHeight: 20 },
  replyBox: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    backgroundColor: MINT,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  reply: { flex: 1, color: T.ink, fontSize: 13, lineHeight: 18 },
  form: { marginTop: 10, gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    backgroundColor: T.white,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: FOREST,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  emptyCard: {
    marginTop: 8,
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
  },
  emptyIconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyTitle: { color: T.ink, fontWeight: "900", fontSize: 15 },
  err: { color: "#b91c1c", fontWeight: "700" },
});