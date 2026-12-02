import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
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
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchBeautyReviews, fetchMyBeautyBusinesses } from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";

export default function BeautyCenterReviewsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [businessId, setBusinessId] = useState(bidParam);
  const [rows, setRows] = useState<
    Array<{ id: number; overallRating: number; comment?: string; ownerReply?: string | null }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyBeautyBusinesses({ token });
      id = mine[0]?.id || 0;
      setBusinessId(id);
    }
    if (!id) {
      setRows([]);
      setError(t("beauty_notFound") || "No business found");
      return;
    }
    setRows(await fetchBeautyReviews(id, { token }));
  }, [bidParam, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  return (
    <BeautyShell title={t("beauty_reviews") || "Reviews"} scroll={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.rose}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
        testID="beauty-center-reviews"
      >
        {loading ? (
          <ActivityIndicator color={T.rose} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("beauty_noReviews") || "No reviews yet"}</Text>
            <Pressable
              style={styles.link}
              onPress={() =>
                router.push({
                  pathname: "/beauty/center",
                  params: businessId ? { businessId: String(businessId) } : {},
                } as any)
              }
            >
              <Text style={styles.linkText}>{t("beauty_tabCenter") || "Beauty Center"}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => (
            <View key={r.id} style={styles.card}>
              <Text style={styles.stars}>{"★".repeat(Math.max(1, Math.round(r.overallRating)))}</Text>
              <Text style={styles.comment}>{r.comment || "—"}</Text>
              {r.ownerReply ? <Text style={styles.reply}>Reply: {r.ownerReply}</Text> : null}
            </View>
          ))
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  err: { color: "#B91C1C", fontWeight: "700" },
  empty: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontWeight: "800", color: T.ink },
  link: { marginTop: 8, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: T.rose, borderRadius: 999 },
  linkText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  stars: { color: T.rose, fontWeight: "900", marginBottom: 4 },
  comment: { color: T.ink, fontSize: 13, lineHeight: 18 },
  reply: { marginTop: 8, color: T.muted, fontSize: 12, fontStyle: "italic" },
});
