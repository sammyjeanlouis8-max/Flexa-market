import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchAutopartsListings,
  fetchAutopartsStore,
  formatAutopartsMoney,
  type AutopartsListing,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { blockUser, reportContent } from "@/lib/engagementApi";

export default function AutopartsStoreDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [store, setStore] = useState<AutopartsStore | null>(null);
  const [listings, setListings] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      fetchAutopartsStore(id, { token }),
      fetchAutopartsListings({ storeId: Number(id), limit: 40 }, { token }).catch(() => []),
    ])
      .then(([s, items]) => {
        setStore(s);
        setListings(items);
        setError(null);
      })
      .catch((e) => {
        setError(e?.message || "Error");
        setStore(null);
      })
      .finally(() => setLoading(false));
  }, [id, token]);

  const gallery = store?.photos?.length
    ? store.photos
    : store?.coverUrl
      ? [store.coverUrl]
      : [];

  return (
    <AutopartsShell title={store?.name || t("autoparts_storeDetail") || "Store"} scroll={false}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error || !store ? (
        <Text style={styles.err}>{error || t("autoparts_storeNotFound") || "Not found"}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
          <View style={styles.coverWrap} testID="autoparts-store-cover">
            {store.coverUrl ? (
              <Image source={{ uri: store.coverUrl }} style={styles.cover} contentFit="cover" />
            ) : (
              <View style={[styles.cover, styles.coverFallback]} />
            )}
            <View style={styles.logoWrap} testID="autoparts-store-logo">
              {store.logoUrl ? (
                <Image source={{ uri: store.logoUrl }} style={styles.logo} contentFit="cover" />
              ) : (
                <View style={[styles.logo, styles.logoFallback]} />
              )}
            </View>
          </View>

          <Text style={styles.name}>{store.name}</Text>
          <Text style={styles.meta}>{[store.city, store.country].filter(Boolean).join(", ")}</Text>
          {(store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0 ? (
            <Text style={styles.meta}>
              ★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})
            </Text>
          ) : null}
          {store.specialties?.length ? (
            <Text style={styles.meta}>{store.specialties.join(" · ")}</Text>
          ) : null}

          {gallery.length ? (
            <View style={styles.gallery} testID="autoparts-store-gallery">
              {gallery.map((uri) => (
                <Image key={uri} source={{ uri }} style={styles.galleryImg} contentFit="cover" />
              ))}
            </View>
          ) : null}

          {store.description ? <Text style={styles.body}>{store.description}</Text> : null}

          {store.ownerId && user?.id !== store.ownerId ? (
            <View style={styles.safetyRow}>
              <Pressable
                testID="autoparts-store-report"
                style={styles.safetyBtn}
                onPress={() => {
                  if (!token) {
                    router.push("/auth/login" as any);
                    return;
                  }
                  Alert.alert(
                    t("autoparts_reportStore") || "Report store",
                    t("autoparts_reportStoreBody") || "Report this Auto Parts store to Flexa moderation?",
                    [
                      { text: t("common_cancel") || "Cancel", style: "cancel" },
                      {
                        text: t("autoparts_report") || "Report",
                        style: "destructive",
                        onPress: () =>
                          void reportContent(
                            {
                              targetType: "user",
                              targetId: Number(store.ownerId),
                              reason: "Inappropriate autoparts store",
                            },
                            token,
                          )
                            .then(() =>
                              Alert.alert(
                                t("autoparts_reportedTitle") || "Reported",
                                t("autoparts_reportedBody") || "Thanks — our team will review.",
                              ),
                            )
                            .catch((e: unknown) =>
                              Alert.alert(
                                t("autoparts_reportFailed") || "Report failed",
                                e instanceof Error ? e.message : "Try again",
                              ),
                            ),
                      },
                    ],
                  );
                }}
              >
                <Text style={styles.safetyText}>{t("autoparts_report") || "Report"}</Text>
              </Pressable>
              <Pressable
                testID="autoparts-store-block"
                style={styles.safetyBtn}
                onPress={() => {
                  if (!token) {
                    router.push("/auth/login" as any);
                    return;
                  }
                  Alert.alert(
                    t("autoparts_blockSeller") || "Block store owner",
                    t("autoparts_blockSellerBody") ||
                      "You will no longer see this seller’s listings or messages. Continue?",
                    [
                      { text: t("common_cancel") || "Cancel", style: "cancel" },
                      {
                        text: t("autoparts_block") || "Block",
                        style: "destructive",
                        onPress: () =>
                          void blockUser(Number(store.ownerId), token)
                            .then(() =>
                              Alert.alert(
                                t("autoparts_blockedTitle") || "Blocked",
                                t("autoparts_blockedBody") || "Store owner blocked.",
                              ),
                            )
                            .catch((e: unknown) =>
                              Alert.alert(
                                t("autoparts_blockFailed") || "Block failed",
                                e instanceof Error ? e.message : "Try again",
                              ),
                            ),
                      },
                    ],
                  );
                }}
              >
                <Text style={styles.safetyText}>{t("autoparts_block") || "Block"}</Text>
              </Pressable>
            </View>
          ) : null}

          <Text style={[styles.section, { marginTop: 16 }]}>
            {t("autoparts_storeProducts") || "Products"}
          </Text>
          {listings.length === 0 ? (
            <Text style={styles.empty}>{t("autoparts_emptyProductsBody") || "No products yet."}</Text>
          ) : (
            listings.map((item) => (
              <Pressable
                testID={`autoparts-store-product-${item.id}`}
                key={item.id}
                style={styles.row}
                onPress={() => router.push(`/autoparts/product/${item.id}` as any)}
              >
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
              </Pressable>
            ))
          )}
        </ScrollView>
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  coverWrap: { marginBottom: 36 },
  cover: { width: "100%", height: 160, borderRadius: 16, backgroundColor: T.blushSoft },
  coverFallback: { backgroundColor: "rgba(20,83,45,0.12)" },
  logoWrap: {
    position: "absolute",
    left: 14,
    bottom: -26,
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: T.white,
    overflow: "hidden",
    backgroundColor: T.white,
  },
  logo: { width: "100%", height: "100%", borderRadius: 36 },
  logoFallback: { backgroundColor: T.blushSoft },
  name: { fontSize: 20, fontWeight: "900", color: T.ink },
  section: { fontSize: 15, fontWeight: "800", color: T.ink, marginBottom: 8 },
  meta: { fontSize: 12, color: T.muted, marginTop: 2 },
  body: { marginTop: 10, color: T.ink, fontSize: 13, lineHeight: 18 },
  safetyRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  safetyBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20,83,45,0.08)",
    borderWidth: 1,
    borderColor: T.border,
  },
  safetyText: { fontSize: 13, fontWeight: "800", color: T.ink },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  galleryImg: { width: 96, height: 72, borderRadius: 10, backgroundColor: T.blushSoft },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  price: { marginTop: 4, fontSize: 13, fontWeight: "800", color: T.greenSoft },
  empty: { color: T.muted, fontSize: 13 },
  err: { color: "#B91C1C", fontSize: 13 },
});
