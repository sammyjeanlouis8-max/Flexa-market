import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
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
import { beautyTheme as T } from "@/lib/beautyTheme";

type ReviewRow = {
  id: number;
  overallRating?: number;
  comment?: string | null;
  ownerReply?: string | null;
};

export default function BeautyCenterReviewsScreen() {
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
      <Pressable
        onPress={() =>
          router.push(
            businessId
              ? (`/beauty/center?businessId=${businessId}` as any)
              : ("/beauty/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("beauty_tabCenter") || "Center"}</Text>
      </Pressable>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.muted}>{t("beauty_emptyReviewsTitle") || "No reviews yet"}</Text>
        ) : (
          rows.map((r) => (
            <View key={r.id} style={styles.card}>
              <Text style={styles.rating}>★ {r.overallRating ?? "—"}</Text>
              {r.comment ? <Text style={styles.comment}>{r.comment}</Text> : null}
              {r.ownerReply ? (
                <Text style={styles.reply}>{r.ownerReply}</Text>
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
                    style={[styles.btn, busyId === r.id && { opacity: 0.6 }]}
                    disabled={busyId === r.id}
                    onPress={() => void sendReply(r.id)}
                  >
                    <Text style={styles.btnText}>{t("beauty_reply") || "Reply"}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontWeight: "600", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rating: { fontWeight: "800", color: T.ink },
  comment: { marginTop: 6, color: T.ink, fontSize: 13 },
  reply: {
    marginTop: 8,
    backgroundColor: T.blushSoft,
    borderRadius: 10,
    padding: 8,
    color: T.ink,
    fontSize: 12,
  },
  form: { marginTop: 8, gap: 8 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: T.ink,
  },
  btn: {
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  muted: { color: T.muted, marginTop: 12 },
  err: { color: "#b91c1c" },
});
