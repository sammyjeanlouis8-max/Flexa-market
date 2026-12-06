import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchWholesaleSellerReviews, replyWholesaleReview } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function SellerReviewsScreen() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setReviews(await fetchWholesaleSellerReviews({ token }));
    } catch (e: any) {
      setError(e?.message || "Failed to load reviews");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const onReply = async (id: number) => {
    if (!token) return;
    const reply = String(drafts[id] || "").trim();
    if (!reply) return;
    setBusyId(id);
    try {
      await replyWholesaleReview(id, reply, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || "Reply failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_reviewsTitle") || "Reviews"}
        subtitle={t("wholesale_reviewsLiveBody") || "Buyer reviews from paid delivered orders"}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : reviews.length === 0 ? (
          <Text style={styles.meta}>{t("wholesale_noReviewsYet") || "No reviews yet"}</Text>
        ) : (
          <View style={styles.list}>
            {reviews.map((r) => (
              <View key={r.id} style={styles.card}>
                <Text style={styles.label}>{r.overallRating}/5 · order #{r.orderId}</Text>
                <Text style={styles.value}>{r.comment || "—"}</Text>
                {r.ownerReply ? (
                  <Text style={styles.meta}>
                    {t("wholesale_ownerReply") || "Seller reply"}: {r.ownerReply}
                  </Text>
                ) : (
                  <View style={{ gap: 8, marginTop: 8 }}>
                    <TextInput
                      value={drafts[r.id] || ""}
                      onChangeText={(v) => setDrafts((d) => ({ ...d, [r.id]: v }))}
                      style={styles.input}
                      placeholder={t("wholesale_ownerReply") || "Seller reply"}
                      placeholderTextColor={T.muted}
                    />
                    <Pressable
                      style={styles.btn}
                      disabled={busyId === r.id}
                      onPress={() => void onReply(r.id)}
                    >
                      <Text style={styles.btnText}>{t("wholesale_replyToReview") || "Reply"}</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: { fontSize: 11, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  value: { marginTop: 4, fontSize: 15, fontWeight: "600", color: T.ink },
  meta: { marginTop: 6, fontSize: 13, color: T.muted, lineHeight: 18 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    backgroundColor: T.mint,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  error: { color: T.danger, fontWeight: "700" },
});
