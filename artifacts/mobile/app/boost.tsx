/**
 * Native Boost info / estimate — no digital checkout in store binaries.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchListing } from "@/lib/api";
import { listingDetailCountryParam } from "@/lib/listingDetailCountry";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { estimateBoost, fetchBoostMethods, type BoostEstimate, type BoostPlan } from "@/lib/boostApi";

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;

function planPerks(p: BoostPlan): string[] {
  const perks = [`${p.days} day${p.days === 1 ? "" : "s"} campaign window`];
  if (p.basePrice > 0) {
    perks.push(`Budget from API: $${p.basePrice.toFixed(2)}`);
  }
  perks.push("Higher placement in marketplace feeds");
  perks.push("Reach estimate updates when you select a plan");
  return perks;
}

export default function BoostScreen() {
  const { listingId: listingIdParam } = useLocalSearchParams<{ listingId?: string }>();
  const listingId = Number(listingIdParam);
  const hasListing = Number.isFinite(listingId) && listingId > 0;
  const router = useRouter();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const { country: marketplaceCountry } = useMarketplace();

  const [plans, setPlans] = useState<BoostPlan[]>([]);
  const [plan, setPlan] = useState<string>("");
  const [estimate, setEstimate] = useState<BoostEstimate | null>(null);
  const [listingTitle, setListingTitle] = useState<string>("");
  const [listingThumb, setListingThumb] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) router.replace("/auth/login");
    }, [authLoading, token, router]),
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const methods = await fetchBoostMethods({ token });
        if (cancelled) return;
        setPlans(methods.plans || []);
        const first = methods.plans?.[0];
        if (first) setPlan(first.id);
        if (hasListing) {
          const listing = await fetchListing(listingId, {
            token,
            country: listingDetailCountryParam(marketplaceCountry, user?.country),
          });
          if (!cancelled) {
            setListingTitle(listing.title);
            setListingThumb(
              resolveMediaUrl(listing.images?.[0]) ?? listing.images?.[0] ?? null,
            );
          }
        } else if (!cancelled) {
          setListingTitle("");
          setListingThumb(null);
        }
      } catch {
        if (!cancelled) setPlans([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, listingId, hasListing, marketplaceCountry, user?.country]);

  useEffect(() => {
    if (!token || !plan) return;
    const selected = plans.find((p) => p.id === plan);
    const budgetNum = Number(selected?.basePrice || 0);
    if (!Number.isFinite(budgetNum) || budgetNum <= 0) {
      setEstimate(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void estimateBoost({ plan, budget: budgetNum }, { token })
        .then((e) => {
          if (!cancelled) setEstimate(e);
        })
        .catch(() => {
          if (!cancelled) setEstimate(null);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, plan, plans]);

  const selectedPlan = plans.find((p) => p.id === plan);

  return (
    <View style={styles.root}>
      <AppHeader title={t("boost_title") || "Boost"} showBrand={false} showBack showCart={false} />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.pad}>
          <View style={styles.hero}>
            <Text style={styles.heroEyebrow}>Promote</Text>
            <Text style={styles.heroTitle}>{t("boost_title") || "Boost listing"}</Text>
            <Text style={styles.heroSub}>
              {t("boost_policyShort") ||
                "Preview boost plans and reach estimates. Existing campaigns remain managed here."}
            </Text>
          </View>

          {hasListing ? (
            <View style={styles.listingCard} testID="boost-selected-listing">
              {listingThumb ? (
                <Image source={{ uri: listingThumb }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Feather name="package" size={20} color="#94A3B8" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.listingTitle} numberOfLines={2}>
                  {listingTitle || `Listing #${listingId}`}
                </Text>
              </View>
            </View>
          ) : (
            <Pressable
              testID="boost-choose-listing"
              style={styles.pick}
              onPress={() => router.push("/my-listings")}
            >
              <Feather name="list" size={18} color={FOREST} />
              <Text style={styles.pickText}>{t("boost_chooseListing") || "Choose a listing"}</Text>
            </Pressable>
          )}

          <Text style={styles.label}>{t("boost_duration") || "Plans"}</Text>
          <View style={styles.planStack}>
            {plans.map((p) => {
              const on = plan === p.id;
              const perks = planPerks(p);
              return (
                <Pressable
                  key={p.id}
                  testID={`boost-plan-${p.id}`}
                  style={[styles.planCard, on && styles.planCardOn]}
                  onPress={() => setPlan(p.id)}
                >
                  <View style={[styles.preview, on && styles.previewOn]}>
                    {listingThumb ? (
                      <Image source={{ uri: listingThumb }} style={styles.previewImg} contentFit="cover" />
                    ) : (
                      <View style={styles.previewPlaceholder}>
                        <Feather name="zap" size={22} color={on ? "#fff" : FOREST} />
                      </View>
                    )}
                    <View style={styles.previewBadge}>
                      <Text style={styles.previewBadgeText}>
                        {p.id} · {p.days}d
                      </Text>
                    </View>
                  </View>
                  <View style={styles.planBody}>
                    <Text style={[styles.planName, on && styles.planNameOn]}>
                      {String(p.id).replace(/_/g, " ")}
                    </Text>
                    {perks.map((line) => (
                      <View key={line} style={styles.perkRow}>
                        <Feather name="check" size={14} color={on ? "#fff" : FOREST} />
                        <Text style={[styles.perkText, on && styles.perkTextOn]}>{line}</Text>
                      </View>
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {estimate && selectedPlan ? (
            <View style={styles.estimate}>
              <Text style={styles.estimateTitle}>
                ~{estimate.estimatedReach.toLocaleString()} reach · {estimate.durationDays} days
              </Text>
              {estimate.estimateDisclaimer ? (
                <Text style={styles.disclaimer}>{estimate.estimateDisclaimer}</Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.noteBox} testID="boost-policy-note">
            <Feather name="info" size={16} color="#0369A1" />
            <Text style={styles.noteText}>
              {t("boost_policyShort") ||
                "Paid boost purchases are unavailable in the store app right now."}
            </Text>
          </View>

          <View style={styles.blockedChip} testID="boost-pay-blocked">
            <Text style={styles.blockedChipText}>
              {t("boost_payBlockedTitle") || "Boost purchase unavailable in app"}
            </Text>
          </View>

          {/* Only nudge to Mes annonces when no listing is selected yet. */}
          {!hasListing ? (
            <Pressable
              style={styles.primaryCta}
              onPress={() => router.push("/my-listings" as any)}
              testID="boost-manage-in-app"
            >
              <Text style={styles.primaryCtaText}>
                {t("boost_goListings") || "Go to My Listings"}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.primaryCta}
              onPress={() => router.push("/my-boosts" as any)}
              testID="boost-manage-in-app"
            >
              <Text style={styles.primaryCtaText}>
                {t("boost_myCampaigns") || "My campaigns"}
              </Text>
            </Pressable>
          )}

          <Pressable
            style={styles.secondary}
            onPress={() => router.push("/my-listings" as any)}
            testID="boost-change-listing"
          >
            <Text style={styles.secondaryText}>
              {hasListing
                ? t("boost_changeListing") || t("boost_chooseListing") || "Change listing"
                : t("boost_chooseListing") || "Choose a listing"}
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  pad: { padding: 16, paddingBottom: 48, gap: 4 },
  hero: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: FOREST,
    marginBottom: 8,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  listingCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 12,
    marginBottom: 4,
  },
  thumb: { width: 64, height: 64, borderRadius: 14, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  listingTitle: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    marginBottom: 4,
  },
  pickText: { fontWeight: "700", color: FOREST },
  label: { marginTop: 12, marginBottom: 8, fontSize: 13, fontWeight: "800", color: "#334155" },
  planStack: { gap: 10 },
  planCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  planCardOn: {
    borderColor: FOREST,
    backgroundColor: FOREST_DEEP,
  },
  preview: {
    height: 112,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
  },
  previewOn: { backgroundColor: "rgba(255,255,255,0.12)" },
  previewImg: { width: "100%", height: "100%" },
  previewPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  previewBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    backgroundColor: colors.flexaOrange,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  previewBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  planBody: { padding: 14, gap: 6 },
  planName: {
    fontSize: 15,
    fontWeight: "900",
    color: "#0F172A",
    textTransform: "capitalize",
  },
  planNameOn: { color: "#fff" },
  perkRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  perkText: { flex: 1, fontSize: 12, fontWeight: "600", color: "#475569", lineHeight: 17 },
  perkTextOn: { color: "rgba(255,255,255,0.92)" },
  estimate: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  estimateTitle: { fontWeight: "800", color: FOREST_DEEP },
  disclaimer: { marginTop: 6, fontSize: 12, color: "#64748B" },
  noteBox: {
    marginTop: 12,
    flexDirection: "row",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#F0F9FF",
    borderWidth: 1,
    borderColor: "#BAE6FD",
  },
  noteText: { flex: 1, color: "#0C4A6E", fontSize: 13, lineHeight: 18, fontWeight: "600" },
  blockedChip: {
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
  },
  blockedChipText: { fontWeight: "800", color: "#64748B" },
  primaryCta: {
    marginTop: 12,
    height: 48,
    borderRadius: 16,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryCtaText: { color: "#fff", fontWeight: "900", fontSize: 15 },
  secondary: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  secondaryText: { fontWeight: "800", color: colors.flexaOrange },
});