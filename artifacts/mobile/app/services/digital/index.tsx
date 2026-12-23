import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { GigFavoriteButton } from "@/components/services/GigCard";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import {
  fetchDigitalListings,
  formatDigitalStartingPrice,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

function GigCarouselCard({
  item,
  onPress,
}: {
  item: DigitalListing;
  onPress: () => void;
}) {
  const { t } = useLanguage();
  const from = formatDigitalStartingPrice(item);
  const rating = Number(item.avgRating) || 0;
  const reviews = Number(item.reviewCount) || 0;
  return (
    <Pressable style={styles.gigCard} onPress={onPress} testID={`digital-trend-${item.id}`}>
      <View style={styles.gigCoverWrap}>
        {item.coverImage ? (
          <Image source={{ uri: item.coverImage }} style={styles.gigCover} />
        ) : (
          <View style={[styles.gigCover, styles.gigCoverFallback]}>
            <Feather name="zap" size={28} color={T.green} />
          </View>
        )}
        <GigFavoriteButton id={item.id} />
      </View>
      <View style={styles.gigBody}>
        <Text style={styles.gigSeller} numberOfLines={1}>
          {item.sellerName || t("services_digitalServices") || "Digital"}
          {item.sellerLevel ? ` · ${item.sellerLevel}` : ""}
        </Text>
        <Text style={styles.gigTitle} numberOfLines={2}>
          {item.title}
        </Text>
        {reviews > 0 ? (
          <Text style={styles.gigRating}>
            ★ {rating.toFixed(1)} ({reviews})
          </Text>
        ) : null}
        {from ? (
          <Text style={styles.gigPrice}>
            {t("services_fromPrice") || "From"} {from}
          </Text>
        ) : (
          <Text style={styles.gigPriceMuted}>{item.category || "—"}</Text>
        )}
      </View>
    </Pressable>
  );
}

export default function DigitalServicesHomeScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; category?: string }>();
  const [q, setQ] = useState(String(params.q || params.category || ""));
  const [listings, setListings] = useState<DigitalListing[]>([]);
  const [mine, setMine] = useState<DigitalListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);
  const country = user?.country || undefined;

  useEffect(() => {
    const incoming = String(params.q || params.category || "").trim();
    if (incoming) setQ(incoming);
  }, [params.q, params.category]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, own] = await Promise.all([
        fetchDigitalListings({ q: q.trim() || undefined, country, limit: 40 }, { token }),
        token
          ? fetchDigitalListings({ mine: true, limit: 40 }, { token }).catch(() => [] as DigitalListing[])
          : Promise.resolve([] as DigitalListing[]),
      ]);
      setListings(rows);
      setMine(own);
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load listings");
      setListings([]);
      setMine([]);
    }
  }, [q, country, token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const trending = useMemo(() => listings.slice(0, 12), [listings]);

  return (
    <ServicesShell
      title={t("services_digitalServices") || "Digital Services"}
      subtitle={t("services_digitalMarketplace") || "Freelance marketplace"}
      scroll={false}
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
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 36 }}
        testID="digital-fiverr-home"
      >
        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("services_searchDigital") || "Search digital services…"}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={() => void load()}
            testID="digital-services-search"
          />
        </View>

        <View style={styles.rowBetween}>
          <Pressable testID="auto-index-ece31f7f" onPress={() => router.push("/services" as any)}>
            <Text style={styles.link}>← {t("services_localServices") || "Local Services"}</Text>
          </Pressable>
          {token ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable
                onPress={() => router.push("/services/digital/my-gigs" as any)}
                testID="digital-open-my-gigs"
              >
                <Text style={styles.link}>{t("services_myDigitalGigs") || "My gigs"}</Text>
              </Pressable>
              <Pressable
                style={styles.cta}
                onPress={() => router.push("/services/digital/sell" as any)}
                testID="digital-create-gig"
              >
                <Text style={styles.ctaText}>{t("services_createGig") || "Create gig"}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {mine.length > 0 ? (
          <View style={{ marginBottom: 18 }} testID="digital-my-gigs">
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionHead, { marginBottom: 0 }]}>
                {t("services_myDigitalGigs") || "My gigs"}
              </Text>
              <Pressable
                onPress={() => router.push("/services/digital/my-gigs" as any)}
                testID="digital-my-gigs-see-all"
              >
                <Text style={styles.seeAll}>{t("services_seeAll") || "See all"}</Text>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.hPad, { marginTop: 12 }]}
            >
              {mine.map((item) => (
                <Pressable
                  key={`mine-${item.id}`}
                  style={styles.mineChip}
                  onPress={() => router.push(`/services/digital/${item.id}` as any)}
                  testID={`digital-mine-${item.id}`}
                >
                  {item.coverImage ? (
                    <Image source={{ uri: item.coverImage }} style={styles.mineCover} />
                  ) : (
                    <View style={[styles.mineCover, styles.gigCoverFallback]}>
                      <Feather name="image" size={16} color={T.muted} />
                    </View>
                  )}
                  <Text style={styles.mineTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <Text style={styles.sectionHead}>
          {t("services_exploreTrends") || "Inspired by latest freelance trends"}
        </Text>
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginVertical: 20 }} />
        ) : trending.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="zap" size={26} color={T.muted} />
            <Text style={styles.emptyTitle}>
              {t("services_noDigitalListings") || "No digital services published yet."}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hPad}
            style={{ marginBottom: 20 }}
          >
            {trending.map((item) => (
              <GigCarouselCard
                key={item.id}
                item={item}
                onPress={() => router.push(`/services/digital/${item.id}` as any)}
              />
            ))}
          </ScrollView>
        )}

        <View style={styles.rowBetween}>
          <Text style={[styles.sectionHead, { marginBottom: 0 }]}>
            {t("services_digitalMarketplace") || "Freelance marketplace"}
          </Text>
          <Pressable onPress={() => router.push("/services" as any)}>
            <Text style={styles.seeAll}>{t("services_seeAll") || "See all"}</Text>
          </Pressable>
        </View>

        {!loading &&
          listings.map((item) => {
            const from = formatDigitalStartingPrice(item);
            const rating = Number(item.avgRating) || 0;
            const reviews = Number(item.reviewCount) || 0;
            return (
              <Pressable
                key={item.id}
                style={styles.listCard}
                onPress={() => router.push(`/services/digital/${item.id}` as any)}
                testID={`digital-listing-${item.id}`}
              >
                <View style={styles.listCoverWrap}>
                  {item.coverImage ? (
                    <Image source={{ uri: item.coverImage }} style={styles.listCover} />
                  ) : (
                    <View style={[styles.listCover, styles.gigCoverFallback]}>
                      <Feather name="image" size={22} color={T.muted} />
                    </View>
                  )}
                  <GigFavoriteButton id={item.id} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cat} numberOfLines={1}>
                    {item.sellerLevel || item.category || t("services_digitalServices") || "Digital"}
                  </Text>
                  <Text style={styles.listTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  {reviews > 0 ? (
                    <Text style={styles.gigRating}>
                      ★ {rating.toFixed(1)} ({reviews})
                    </Text>
                  ) : null}
                  {from ? (
                    <Text style={styles.gigPrice}>
                      {t("services_fromPrice") || "From"} {from}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: { flex: 1, paddingVertical: 12, color: T.ink, fontSize: 14 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    gap: 10,
  },
  link: { color: T.accent, fontWeight: "700", fontSize: 12 },
  seeAll: { color: T.accent, fontWeight: "700", fontSize: 12 },
  cta: {
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 12 },
  error: { color: "#b91c1c", fontSize: 12, marginBottom: 10 },
  empty: {
    alignItems: "center",
    padding: 28,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: T.line,
    gap: 8,
    marginBottom: 16,
  },
  emptyTitle: { color: T.muted, fontSize: 13, textAlign: "center" },
  sectionHead: {
    fontSize: 16,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 12,
    letterSpacing: -0.2,
  },
  hPad: { paddingRight: 8, gap: 12 },
  gigCard: {
    width: 168,
    borderRadius: 14,
    backgroundColor: T.white,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginRight: 4,
  },
  gigCoverWrap: { position: "relative" },
  gigCover: { width: "100%", height: 118, backgroundColor: T.blushSoft },
  gigCoverFallback: { alignItems: "center", justifyContent: "center" },
  gigBody: { padding: 10, gap: 4 },
  gigSeller: { fontSize: 11, color: T.muted, fontWeight: "600" },
  gigTitle: { fontSize: 13, fontWeight: "800", color: T.ink, minHeight: 34 },
  gigRating: { marginTop: 2, fontSize: 11, fontWeight: "700", color: T.ink },
  gigPrice: { marginTop: 2, fontSize: 12, fontWeight: "800", color: T.green },
  gigPriceMuted: { marginTop: 2, fontSize: 11, color: T.muted },
  mineChip: {
    width: 120,
    marginRight: 4,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    overflow: "hidden",
  },
  mineCover: { width: "100%", height: 64, backgroundColor: T.blushSoft },
  mineTitle: { padding: 8, fontSize: 11, fontWeight: "700", color: T.ink, minHeight: 40 },
  listCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 10,
    marginTop: 10,
  },
  listCoverWrap: { position: "relative" },
  listCover: { width: 72, height: 72, borderRadius: 12, backgroundColor: T.blushSoft },
  cat: {
    fontSize: 10,
    fontWeight: "700",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  listTitle: { marginTop: 2, fontSize: 15, fontWeight: "800", color: T.ink },
});
