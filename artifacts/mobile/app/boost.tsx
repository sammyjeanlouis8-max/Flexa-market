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
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { estimateBoost, fetchBoostMethods, type BoostEstimate, type BoostPlan } from "@/lib/boostApi";

export default function BoostScreen() {
  const { listingId: listingIdParam } = useLocalSearchParams<{ listingId?: string }>();
  const listingId = Number(listingIdParam);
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
        if (listingId) {
          const listing = await fetchListing(listingId, {
            token,
            country: marketplaceCountry || user?.country || "Haiti",
          });
          if (!cancelled) {
            setListingTitle(listing.title);
            setListingThumb(
              resolveMediaUrl(listing.images?.[0]) ?? listing.images?.[0] ?? null,
            );
          }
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
  }, [token, listingId, marketplaceCountry, user?.country]);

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

  return (
    <View style={styles.root}>
      <AppHeader title={t("boost_title") || "Boost"} showBrand={false} showBack showCart={false} />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.pad}>
          {listingId ? (
            <View style={styles.listingCard}>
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
              <Feather name="list" size={18} color={colors.flexaGreen} />
              <Text style={styles.pickText}>{t("boost_chooseListing") || "Choose a listing"}</Text>
            </Pressable>
          )}

          <Text style={styles.label}>{t("boost_duration") || "Duration"}</Text>
          <View style={styles.chipRow}>
            {plans.map((p) => (
              <Pressable
                key={p.id}
                testID={`boost-plan-${p.id}`}
                style={[styles.chip, plan === p.id && styles.chipOn]}
                onPress={() => setPlan(p.id)}
              >
                <Text style={[styles.chipText, plan === p.id && styles.chipTextOn]}>
                  {p.id} · {p.days}d
                </Text>
              </Pressable>
            ))}
          </View>

          {estimate ? (
            <View style={styles.estimate}>
              <Text style={styles.estimateTitle}>
                ~{estimate.estimatedReach.toLocaleString()} · {estimate.durationDays} days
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
                "Paid boosts are unavailable in the store app (digital goods policy)."}
            </Text>
          </View>

          <View style={styles.blockedChip} testID="boost-pay-blocked">
            <Text style={styles.blockedChipText}>
              {t("boost_payBlockedTitle") || "Boost purchase unavailable"}
            </Text>
          </View>

          <Pressable
            style={styles.secondary}
            onPress={() => router.push("/my-boosts" as any)}
            testID="boost-manage-in-app"
          >
            <Text style={styles.secondaryText}>{t("boost_goListings") || "My listings"}</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  pad: { padding: 16, paddingBottom: 48 },
  listingCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 12,
    marginBottom: 8,
  },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  listingTitle: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    marginBottom: 8,
  },
  pickText: { fontWeight: "700", color: colors.flexaGreen },
  label: { marginTop: 16, marginBottom: 8, fontSize: 13, fontWeight: "700", color: "#334155" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipOn: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  chipText: { fontSize: 12, fontWeight: "700", color: "#475569", textTransform: "capitalize" },
  chipTextOn: { color: "#fff" },
  estimate: {
    marginTop: 16,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  estimateTitle: { fontWeight: "800", color: "#0F172A" },
  disclaimer: { marginTop: 6, fontSize: 12, color: "#64748B" },
  noteBox: {
    marginTop: 16,
    flexDirection: "row",
    gap: 10,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#F0F9FF",
    borderWidth: 1,
    borderColor: "#BAE6FD",
  },
  noteText: { flex: 1, color: "#0C4A6E", fontSize: 13, lineHeight: 18, fontWeight: "600" },
  blockedChip: {
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
  },
  blockedChipText: { fontWeight: "800", color: "#64748B" },
  secondary: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  secondaryText: { fontWeight: "800", color: "#0F172A" },
});
