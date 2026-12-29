import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchAutopartsStoreReviews,
  replyToAutopartsReview,
  type AutopartsReview,
} from "@/lib/autopartsApi";
import { reportContent } from "@/lib/engagementApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AutopartsCenterReviewsScreen() {
  const tr = useScreenText();
  const { storeId } = useLocalSearchParams<{ storeId?: string }>();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const load = async () => {
    const id = Number(storeId);
    if (!Number.isFinite(id)) throw new Error("Missing storeId");
    setRows(await fetchAutopartsStoreReviews(id, { token }));
  };

  useEffect(() => {
    load()
      .then(() => setError(null))
      .catch((e) => setError(e?.message || tr("Error")))
      .finally(() => setLoading(false));
  }, [storeId, token]);

  async function reply(id: number) {
    const text = (drafts[id] || "").trim();
    if (!text || !token) return;
    setBusy(id);
    try {
      await replyToAutopartsReview(id, text, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || tr("Reply failed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_reviews") || "Reviews"}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error && rows.length === 0 ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyReviewsBody") || "No reviews yet."}</Text>
      ) : (
        rows.map((r) => (
          <View key={r.id} style={styles.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={styles.rating}>★ {r.overallRating}</Text>
              {token ? (
                <Pressable
                  testID={`autoparts-center-review-report-${r.id}`}
                  hitSlop={8}
                  onPress={() =>
                    Alert.alert(
                      t("autoparts_reportReview") || "Report review",
                      t("autoparts_reportReviewBody") || "Report this review as inappropriate?",
                      [
                        { text: t("common_cancel") || "Cancel", style: "cancel" },
                        {
                          text: t("autoparts_report") || "Report",
                          style: "destructive",
                          onPress: () =>
                            void reportContent(
                              {
                                targetType: "autoparts_review",
                                targetId: r.id,
                                reason: "Inappropriate autoparts review",
                              },
                              token,
                            )
                              .then(() =>
                                Alert.alert(
                                  t("autoparts_reported") || "Reported",
                                  t("autoparts_reportedBody") || "Thanks — moderators will review.",
                                ),
                              )
                              .catch((e: unknown) =>
                                Alert.alert(
                                  t("autoparts_reportFailed") || "Report failed",
                                  e instanceof Error ? e.message : tr("Try again"),
                                ),
                              ),
                        },
                      ],
                    )
                  }
                >
                  <Text style={{ color: "#b91c1c", fontWeight: "700", fontSize: 12 }}>
                    {t("autoparts_report") || "Report"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.comment}>{r.comment || "—"}</Text>
            {r.ownerReply ? (
              <Text style={styles.reply}>
                {t("autoparts_ownerReply") || "Reply"}: {r.ownerReply}
              </Text>
            ) : (
              <>
                <TextInput
                  value={drafts[r.id] || ""}
                  onChangeText={(v) => setDrafts((d) => ({ ...d, [r.id]: v }))}
                  style={styles.input}
                  placeholder={t("autoparts_reply") || "Reply"}
                  multiline
                />
                <Pressable
                  style={styles.btn}
                  disabled={busy === r.id}
                  onPress={() => void reply(r.id)}
                >
                  <Text style={styles.btnText}>{t("autoparts_reply") || "Reply"}</Text>
                </Pressable>
              </>
            )}
          </View>
        ))
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  rating: { fontWeight: "800", color: T.ink },
  comment: { marginTop: 4, color: T.muted, fontSize: 13 },
  reply: {
    marginTop: 8,
    backgroundColor: "#E8F3EC",
    borderRadius: 8,
    padding: 8,
    fontSize: 12,
    color: T.ink,
  },
  input: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 8,
    padding: 8,
    minHeight: 56,
  },
  btn: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: T.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C" },
});
