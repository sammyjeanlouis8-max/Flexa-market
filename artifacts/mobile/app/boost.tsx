/** Photo campaigns are estimates. Video checkout always starts with a real video. */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchListing } from "@/lib/api";
import { listingDetailCountryParam } from "@/lib/listingDetailCountry";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { estimateBoost, fetchBoostMethods, type BoostPlan } from "@/lib/boostApi";
import { loadVideoBoostProducts, type VideoBoostStoreProduct } from "@/lib/revenueCat";
import type { VideoBoostPlanId } from "@/lib/videoBoostStoreProducts";

const GREEN = colors.flexaGreen;

export default function BoostScreen() {
  const { listingId: param } = useLocalSearchParams<{ listingId?: string }>();
  const listingId = Number(param);
  const hasListing = Number.isFinite(listingId) && listingId > 0 && Number.isSafeInteger(listingId);
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const { country } = useMarketplace();
  const [listing, setListing] = useState<{ title: string; photo?: string | null } | null>(null);
  const [plans, setPlans] = useState<BoostPlan[]>([]);
  const [photoId, setPhotoId] = useState("");
  const [reach, setReach] = useState<number | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [fetchingPlans, setFetchingPlans] = useState(true);
  const [prices, setPrices] = useState<Partial<Record<VideoBoostPlanId, VideoBoostStoreProduct>>>({});
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [duration, setDuration] = useState<VideoBoostPlanId>("1day");
  const photo = plans.find(p => p.id === photoId);

  useFocusEffect(useCallback(() => {
    if (!authLoading && !token) router.replace("/auth/login");
    if (!token || !user?.id) return;
    let live = true;
    setLoading(true);
    setPrices({});
    void loadVideoBoostProducts(user.id).then(({ products }) => {
      if (live) setPrices(products);
    }).catch(() => {
      if (live) setPrices({});
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [authLoading, token, user?.id, router, retry]));

  useEffect(() => {
    setListing(null);
    setPlans([]);
    if (!token) return;
    let live = true;
    if (hasListing) {
      void fetchListing(listingId, {
        token, country: listingDetailCountryParam(country, user?.country),
      }).then(item => {
        if (live) setListing({ title: item.title, photo: resolveMediaUrl(item.images?.[0]) });
      }).catch(() => { if (live) setListing(null); });
    }
    setFetchingPlans(true);
    void fetchBoostMethods({ token }).then(methods => {
      if (!live) return;
      const rows = (methods.plans ?? []).filter(p => Number.isSafeInteger(p.days) && p.days > 0 && p.basePrice > 0);
      setPlans(rows);
      setPhotoId(rows[0]?.id ?? "");
    }).catch(() => { if (live) setPlans([]); })
      .finally(() => { if (live) setFetchingPlans(false); });
    return () => { live = false; };
  }, [token, listingId, hasListing, country, user?.country, retry]);

  useEffect(() => {
    setReach(null);
    setEstimating(false);
    if (!token || !photo) return;
    let live = true;
    setEstimating(true);
    const timer = setTimeout(() => {
      void estimateBoost({ plan: photo.id, budget: photo.basePrice }, { token })
        .then(result => {
          if (live && Number.isFinite(result.estimatedReach)) setReach(result.estimatedReach);
        }).catch(() => { if (live) setReach(null); })
        .finally(() => { if (live) setEstimating(false); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [token, photo]);

  const configureVideo = () => {
    const params = hasListing ? { listingId: String(listingId), plan: duration } : { plan: duration };
    router.push({ pathname: "/boost-video", params });
  };

  return (
    <View style={styles.root}>
      <AppHeader title={t("boost_title")} showBrand={false} showBack showCart={false} />
      <ScrollView contentContainerStyle={[styles.pad, { paddingBottom: bottom + 24 }]}>
        {!hasListing ? (
          <Pressable style={styles.row} testID="boost-choose-listing" accessibilityRole="button"
            onPress={() => router.push("/my-listings")}>
            <Feather name="package" size={22} color={GREEN} />
            <Text style={[styles.item, styles.flex]}>{t("boost_goListings")}</Text>
            <Feather name="chevron-right" size={19} color={GREEN} />
          </Pressable>
        ) : (
          <Pressable style={styles.row} testID="boost-change-listing" accessibilityRole="button"
            onPress={() => router.push("/my-listings")}>
            {listing?.photo ? (
              <Image source={{ uri: listing.photo }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={styles.thumb}><Feather name="package" size={24} color={GREEN} /></View>
            )}
            <View style={styles.flex} testID="boost-selected-listing">
              <Text style={styles.item} numberOfLines={2}>
                {listing?.title || t("videoDraft_product") + " #" + listingId}
              </Text>
              <Text style={styles.link}>{t("boost_changeListing")}</Text>
            </View>
            <Feather name="chevron-right" size={19} color={GREEN} />
          </Pressable>
        )}

        <View style={styles.card}>
          <Text style={styles.heading}>{t("boost_videoTitle")}</Text>
          <Text style={styles.body}>{t("videoDraft_once")}</Text>
          <View style={styles.options}>
            {(["1day", "7day"] as const).map(id => {
              const selected = duration === id;
              return (
                <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                  testID={`boost-duration-${id}`} onPress={() => setDuration(id)}
                  style={[styles.option, selected && styles.selected]}>
                  <View style={styles.optionHead}>
                    <Text style={styles.label}>{t(id === "1day" ? "videoDraft_day" : "videoDraft_week")}</Text>
                    <Feather name={selected ? "check-circle" : "circle"} color={selected ? GREEN : "#94A3B8"} size={17} />
                  </View>
                  {loading ? <ActivityIndicator color={GREEN} /> :
                    <Text style={prices[id] ? styles.price : styles.body}>{prices[id]?.priceString || t("videoDraft_unavailable")}</Text>}
                </Pressable>
              );
            })}
          </View>
          {!loading && (!prices["1day"] || !prices["7day"]) ? (
            <Pressable accessibilityRole="button" onPress={() => setRetry(n => n + 1)} style={styles.retry}>
              <Text style={styles.body}>{t("boost_somePricesMissing")}</Text>
              <Text style={styles.link}>{t("videoDraft_retry")}</Text>
            </Pressable>
          ) : null}
          <Pressable testID="boost-setup-video" accessibilityRole="button" style={styles.primary} onPress={configureVideo}>
            <Feather name="video" size={19} color="white" />
            <Text style={styles.action}>{t("boost_addVideo")}</Text>
          </Pressable>
        </View>

        <View style={styles.card} testID="boost-pay-blocked">
          <Text style={styles.item}>{t("boost_photoPreview")}</Text>
          <Text style={styles.body}>{t("boost_photoHint")}</Text>
          {plans.length ? (
            <View style={styles.options}>
              {plans.map(p => (
                <Pressable key={p.id} accessibilityRole="radio" accessibilityState={{ checked: photoId === p.id }}
                  style={[styles.chip, p.id === photoId && styles.selected]}
                  onPress={() => { setReach(null); setPhotoId(p.id); }} disabled={p.id === photoId}>
                  <Text style={styles.label}>{t(p.days === 1 ? "boost_dayPlan" : "boost_daysPlan").replace("{{n}}", String(p.days))}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {estimating || fetchingPlans ? <ActivityIndicator color={GREEN} /> : reach !== null && photo ? (
            <View style={styles.estimate}>
              <Text style={styles.link}>{t("videoDraft_reach")} · ≈ {reach.toLocaleString()}</Text>
              <Text style={styles.body}>{t("boost_reachNote")}</Text>
            </View>
          ) : (
            <Pressable style={styles.retry} onPress={() => setRetry(n => n + 1)} accessibilityRole="button">
              <Text style={styles.body}>{t("boost_reachError")}</Text>
              <Text style={styles.link}>{t("videoDraft_retry")}</Text>
            </Pressable>
          )}
        </View>

        <Pressable testID="boost-manage-in-app" accessibilityRole="button" style={styles.row} onPress={() => router.push("/my-boosts")}>
          <Feather name="bar-chart-2" size={20} color={GREEN} />
          <Text style={[styles.flex, styles.item]}>{t("boost_myCampaigns")}</Text>
          <Feather name="chevron-right" size={18} color={GREEN} />
        </Pressable>
        <Pressable testID="boost-seller-plans" accessibilityRole="button" style={styles.row} onPress={() => router.push("/subscription")}>
          <Feather name="layers" size={20} color={GREEN} />
          <Text style={[styles.flex, styles.item]}>{t("boost_plans")}</Text>
          <Feather name="chevron-right" size={18} color={GREEN} />
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F8F7" },
  pad: { padding: 16, gap: 12 },
  flex: { flex: 1 },
  row: { padding: 14, gap: 12, backgroundColor: "#fff", borderRadius: 16, flexDirection: "row", alignItems: "center" },
  thumb: { width: 60, height: 60, borderRadius: 12, backgroundColor: "#E8F6EF", alignItems: "center", justifyContent: "center" },
  card: { padding: 16, gap: 10, borderRadius: 18, backgroundColor: "#fff", borderWidth: 1, borderColor: "#E1EAE6" },
  item: { fontSize: 16, lineHeight: 21, fontWeight: "700", color: "#162820" },
  heading: { fontSize: 22, fontWeight: "800", color: "#11261D" },
  body: { fontSize: 14, lineHeight: 20, color: "#4D6359" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { flexGrow: 1, flexBasis: 120, padding: 13, gap: 7, borderRadius: 14, borderWidth: 1.5, borderColor: "#DAE3DF" },
  optionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  label: { color: "#264B3B", fontSize: 14, fontWeight: "700", flexShrink: 1 },
  selected: { backgroundColor: "#ECFAF2", borderColor: GREEN },
  price: { fontWeight: "800", fontSize: 20, color: GREEN },
  primary: { padding: 15, borderRadius: 14, backgroundColor: GREEN, gap: 9, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  action: { color: "#fff", fontSize: 16, fontWeight: "700", flexShrink: 1 },
  link: { fontSize: 14, lineHeight: 21, fontWeight: "700", color: GREEN },
  estimate: { gap: 3 },
  chip: { flexGrow: 1, minHeight: 44, borderRadius: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: "#DAE3DF", alignItems: "center", justifyContent: "center" },
  retry: { minHeight: 44, justifyContent: "center", gap: 2 },
});
