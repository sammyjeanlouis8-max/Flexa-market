/**
 * Like / dislike / comments / verified rating chrome for native PDP.
 * Optional API — never blocks the product page with an infinite spinner.
 */
import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import {
  emptyListingEngagement,
  fetchListingEngagement,
  formatCompactCount,
  reportContent,
  setListingReaction,
  submitListingRating,
  type ListingEngagement,
} from "@/lib/engagementApi";
import {
  deleteListingComment,
  fetchListingComments,
  postListingComment,
} from "@/lib/videosApi";

type Props = {
  listingId: number;
};

export function ProductEngagementBar({ listingId }: Props) {
  const { token, user } = useAuth();
  const insets = useSafeAreaInsets();
  const [eng, setEng] = useState<ListingEngagement>(() => emptyListingEngagement(listingId));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [ratingOpen, setRatingOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const data = await fetchListingEngagement(listingId, token, {
        signal: controller.signal,
        timeoutMs: 8_000,
        retries: 1,
      });
      if (!controller.signal.aborted) {
        setEng(data);
      }
    } catch {
      // Optional social chrome — keep empty counts so PDP stays usable.
      if (!controller.signal.aborted) {
        setEng(emptyListingEngagement(listingId));
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [listingId, token]);

  useEffect(() => {
    void load();
    return () => {
      abortRef.current?.abort();
    };
  }, [load]);

  const onReact = async (reaction: "like" | "dislike") => {
    if (!token) {
      Alert.alert("Sign in", "Sign in to react to products.");
      return;
    }
    const next = eng?.myReaction === reaction ? null : reaction;
    setBusy(true);
    try {
      const res = await setListingReaction(listingId, next, token);
      setEng((prev) =>
        prev
          ? {
              ...prev,
              myReaction: res.myReaction,
              likeCount: res.likeCount,
              dislikeCount: res.dislikeCount,
            }
          : prev,
      );
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Could not update");
    } finally {
      setBusy(false);
    }
  };

  const openComments = async () => {
    setCommentsOpen(true);
    try {
      const rows = await fetchListingComments(listingId, { token });
      setComments(rows);
    } catch {
      setComments([]);
    }
  };

  const sendComment = async () => {
    if (!token || !draft.trim()) return;
    setBusy(true);
    try {
      await postListingComment(listingId, draft.trim(), { token });
      setDraft("");
      const rows = await fetchListingComments(listingId, { token });
      setComments(rows);
      await load();
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Could not post");
    } finally {
      setBusy(false);
    }
  };

  const submitRating = async () => {
    if (!token) return;
    setBusy(true);
    try {
      await submitListingRating(listingId, stars, ratingComment, token);
      setRatingOpen(false);
      await load();
    } catch (e) {
      Alert.alert("Rating", e instanceof Error ? e.message : "Not eligible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap} testID="product-engagement-bar">
      <View style={styles.bar}>
        {loading ? (
          <ActivityIndicator
            size="small"
            color="#64748B"
            style={styles.inlineSpinner}
            testID="product-engagement-loading"
          />
        ) : null}
        <Pressable
          style={styles.btn}
          onPress={() => void onReact("like")}
          disabled={busy || loading}
          testID="product-like"
        >
          <Feather
            name="thumbs-up"
            size={18}
            color={eng.myReaction === "like" ? "#16A34A" : "#64748B"}
          />
          <Text style={styles.count}>{formatCompactCount(eng.likeCount)}</Text>
        </Pressable>
        <Pressable
          style={styles.btn}
          onPress={() => void onReact("dislike")}
          disabled={busy || loading}
          testID="product-dislike"
        >
          <Feather
            name="thumbs-down"
            size={18}
            color={eng.myReaction === "dislike" ? "#DC2626" : "#64748B"}
          />
          <Text style={styles.count}>{formatCompactCount(eng.dislikeCount)}</Text>
        </Pressable>
        <Pressable style={styles.btn} onPress={() => void openComments()} testID="product-comments">
          <Feather name="message-circle" size={18} color="#64748B" />
          <Text style={styles.count}>{formatCompactCount(eng.commentCount)}</Text>
        </Pressable>
        <Pressable
          style={styles.btn}
          onPress={() => {
            if (eng.canRate || eng.myRating) setRatingOpen(true);
            else
              Alert.alert(
                "Verified purchase",
                "Only customers who received this product can leave a star rating. You can still comment.",
              );
          }}
          testID="product-rating"
        >
          <Feather name="star" size={18} color="#F59E0B" />
          <Text style={styles.count}>
            {eng.ratingAvg > 0 ? eng.ratingAvg.toFixed(1) : "—"} ({formatCompactCount(eng.ratingCount)})
          </Text>
        </Pressable>
      </View>

      {eng.ratingCount > 0 ? (
        <View style={styles.dist} testID="rating-distribution">
          <Text style={styles.distTitle}>Rating distribution</Text>
          {[5, 4, 3, 2, 1].map((s) => (
            <View key={s} style={styles.distRow}>
              <Text style={styles.distLabel}>{s}★</Text>
              <View style={styles.distTrack}>
                <View
                  style={[
                    styles.distFill,
                    { width: `${eng.distributionPct?.[String(s)] ?? 0}%` },
                  ]}
                />
              </View>
              <Text style={styles.distPct}>{eng.distributionPct?.[String(s)] ?? 0}%</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Comments sheet */}
      <Modal visible={commentsOpen} animationType="slide" onRequestClose={() => setCommentsOpen(false)}>
        <KeyboardAvoidingView
          style={[styles.sheet, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Comments</Text>
            <Pressable onPress={() => setCommentsOpen(false)} hitSlop={8}>
              <Feather name="x" size={22} color="#0F172A" />
            </Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
            {comments.length === 0 ? (
              <Text style={styles.empty}>No comments yet. Start the conversation.</Text>
            ) : (
              comments.map((c) => (
                <View key={c.id} style={styles.comment}>
                  <Text style={styles.commentAuthor}>{c.userName || "User"}</Text>
                  <Text style={styles.commentBody}>{c.content}</Text>
                  <Text style={styles.commentMeta}>
                    {c.likeCount ? `${c.likeCount} likes · ` : ""}
                    {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ""}
                  </Text>
                  {(c.replies || []).map((r: any) => (
                    <View key={r.id} style={styles.reply}>
                      <Text style={styles.commentAuthor}>{r.userName}</Text>
                      <Text style={styles.commentBody}>{r.content}</Text>
                    </View>
                  ))}
                  <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
                    {user?.id === c.userId ? (
                      <Pressable
                        onPress={() =>
                          void deleteListingComment(c.id, { token: token! }).then(async () => {
                            setComments(await fetchListingComments(listingId, { token }));
                            await load();
                          })
                        }
                      >
                        <Text style={styles.delete}>Delete</Text>
                      </Pressable>
                    ) : token ? (
                      <Pressable
                        onPress={() =>
                          void reportContent(
                            {
                              targetType: "comment",
                              targetId: c.id,
                              reason: "Reported product comment",
                            },
                            token,
                          )
                            .then(() => Alert.alert("Reported", "Thanks — moderators will review."))
                            .catch((e) =>
                              Alert.alert("Report", e instanceof Error ? e.message : "Failed"),
                            )
                        }
                      >
                        <Text style={styles.delete}>Report</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              placeholder="Write a comment…"
              value={draft}
              onChangeText={setDraft}
              editable={!!token}
            />
            <Pressable style={styles.send} onPress={() => void sendComment()} disabled={busy || !token}>
              <Feather name="send" size={18} color="#FFF" />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Rating sheet */}
      <Modal visible={ratingOpen} transparent animationType="fade" onRequestClose={() => setRatingOpen(false)}>
        <View style={styles.ratingBackdrop}>
          <View style={styles.ratingCard}>
            <Text style={styles.sheetTitle}>Verified purchase rating</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((s) => (
                <Pressable key={s} onPress={() => setStars(s)}>
                  <Feather name="star" size={28} color={s <= stars ? "#F59E0B" : "#CBD5E1"} />
                </Pressable>
              ))}
            </View>
            <TextInput
              style={[styles.input, { marginTop: 12 }]}
              placeholder="Optional comment"
              value={ratingComment}
              onChangeText={setRatingComment}
            />
            <View style={{ flexDirection: "row", gap: 12, marginTop: 16 }}>
              <Pressable style={[styles.send, { flex: 1, backgroundColor: "#94A3B8" }]} onPress={() => setRatingOpen(false)}>
                <Text style={{ color: "#FFF", fontWeight: "700" }}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.send, { flex: 1 }]} onPress={() => void submitRating()} disabled={busy}>
                <Text style={{ color: "#FFF", fontWeight: "700" }}>Submit</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 4 },
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 4,
    alignItems: "center",
  },
  inlineSpinner: { marginRight: 4 },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    minHeight: 40,
  },
  count: { color: "#334155", fontWeight: "700", fontSize: 13 },
  dist: {
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  distTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  distRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  distLabel: { width: 28, fontSize: 12, color: "#334155", fontWeight: "600" },
  distTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  distFill: { height: "100%", backgroundColor: "#F59E0B" },
  distPct: { width: 40, textAlign: "right", fontSize: 11, color: "#64748B" },
  sheet: { flex: 1, backgroundColor: "#FFF", paddingHorizontal: 16 },
  sheetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  empty: { color: "#94A3B8", textAlign: "center", marginTop: 40 },
  comment: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E8F0" },
  commentAuthor: { fontWeight: "700", color: "#0F172A", marginBottom: 4 },
  commentBody: { color: "#334155", lineHeight: 20 },
  commentMeta: { color: "#94A3B8", fontSize: 12, marginTop: 6 },
  reply: { marginLeft: 16, marginTop: 8, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: "#E2E8F0" },
  delete: { color: "#DC2626", marginTop: 6, fontWeight: "600" },
  composer: { flexDirection: "row", gap: 8, alignItems: "center", paddingTop: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#F8FAFC",
  },
  send: {
    backgroundColor: "#F97316",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "center",
    padding: 24,
  },
  ratingCard: { backgroundColor: "#FFF", borderRadius: 16, padding: 20 },
  starsRow: { flexDirection: "row", gap: 8, marginTop: 12 },
});
