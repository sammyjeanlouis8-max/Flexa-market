/**
 * Native edit listing — PUT /api/listings/:id
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ListingEditor, type ListingEditorValues } from "@/components/seller/ListingEditor";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchCategories, fetchListing } from "@/lib/api";
import { listingDetailCountryParam } from "@/lib/listingDetailCountry";
import { updateListing, type CreateListingInput } from "@/lib/sellerListingsApi";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

const STEPS = ["Media", "Details", "Pricing", "Location"] as const;

function completionPercent(v: ListingEditorValues): number {
  let done = 0;
  const total = 6;
  if (v.images.length >= 1) done += 1;
  if (v.title.trim().length >= 3) done += 1;
  if (v.description.trim().length >= 10) done += 1;
  if (Number(v.price) > 0) done += 1;
  if (v.categoryId) done += 1;
  if (v.city.trim()) done += 1;
  return Math.min(100, Math.round((done / total) * 100));
}

export default function SellEditScreen() {
  const tr = useScreenText();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user, isLoading: authLoading } = useAuth();
  const { country } = useMarketplace();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [initial, setInitial] = useState<ListingEditorValues | null>(null);
  const [progress, setProgress] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) router.replace("/auth/login");
    }, [authLoading, token, router]),
  );

  useEffect(() => {
    if (!token || !id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [listing, cats] = await Promise.all([
          fetchListing(id, { token, country: listingDetailCountryParam(country, user?.country) }),
          fetchCategories({ token }),
        ]);
        const slug = (listing as any).categorySlug as string | undefined;
        const catName = listing.category as string | undefined;
        const flat = Array.isArray(cats) ? cats : [];
        const match =
          flat.find((c: any) => c.slug === slug) ||
          flat.find((c: any) => c.name === catName) ||
          null;
        const cond = String(listing.condition || "good") as CreateListingInput["condition"];
        const currency = (String(listing.currency || "USD") as CreateListingInput["currency"]) || "USD";
        if (!cancelled) {
          const dm = (listing as any).deliveryMethod as
            | "motorcycle"
            | "car"
            | "bus"
            | "self_delivery"
            | null
            | undefined;
          const listingCountry = listing.country || country || "Haiti";
          const local =
            listingCountry === "Haiti" || listingCountry === "Dominican Republic";
          const values: ListingEditorValues = {
            title: listing.title || "",
            description: listing.description || "",
            price: String(listing.price ?? ""),
            currency: currency === "HTG" || currency === "DOP" || currency === "USD" ? currency : "USD",
            categoryId: match?.id ?? null,
            condition: ["new", "like_new", "good", "fair", "poor"].includes(cond) ? cond : "good",
            city: listing.city || listing.location || "",
            state: (listing as any).state || "",
            country: listingCountry,
            images: listing.images || [],
            videoUrl: (listing as any).listingVideoUrl || null,
            stockQuantity: Math.max(1, Number((listing as any).stockQuantity) || 1),
            deliveryMethod:
              dm === "motorcycle" || dm === "car" || dm === "bus" || dm === "self_delivery"
                ? dm
                : local
                  ? "motorcycle"
                  : null,
          };
          setInitial(values);
          setProgress(completionPercent(values));
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : tr("Could not load listing"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, id, country, user?.country]);

  const onSubmit = async (payload: CreateListingInput) => {
    if (!token || !id) return;
    setBusy(true);
    try {
      await updateListing(id, payload, { token });
      Alert.alert(tr("Saved"), tr("Listing updated."), [
        { text: tr("OK"), onPress: () => router.replace("/my-listings") },
      ]);
    } catch (e) {
      Alert.alert(tr("Update failed"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setBusy(false);
    }
  };

  const activeStep = useMemo(() => {
    if (progress >= 100) return 3;
    if (progress >= 75) return 3;
    if (progress >= 50) return 2;
    if (progress >= 25) return 1;
    return 0;
  }, [progress]);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/my-listings");
  };

  if (!token) return <View style={styles.root} />;

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.header, { paddingTop: insets.top + 6 }]}
      >
        <View style={styles.navRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")}
            testID="sell-edit-back"
            style={styles.backBtn}
            onPress={handleBack}
            hitSlop={10}
          >
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.eyebrow}>{tr("Seller hub")}</Text>
            <Text style={styles.title}>{tr("Edit listing")}</Text>
            <Text style={styles.subtitle}>{tr("Update photos, pricing, and visibility.")}</Text>
          </View>
          <View style={styles.progressBadge}>
            <Text style={styles.progressBadgeText}>{progress}%</Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress}%` }]} />
        </View>

        <View style={styles.stepRow}>
          {STEPS.map((label, idx) => {
            const on = idx <= activeStep;
            return (
              <View key={label} style={styles.stepItem}>
                <View style={[styles.stepDot, on && styles.stepDotOn]}>
                  {on ? <Feather name="check" size={10} color="#fff" /> : null}
                </View>
                <Text style={[styles.stepLabel, on && styles.stepLabelOn]} numberOfLines={1}>
                  {tr(label)}
                </Text>
              </View>
            );
          })}
        </View>
      </LinearGradient>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>{tr("Loading listing…")}</Text>
        </View>
      ) : error || !initial ? (
        <View style={styles.center}>
          <Feather name="alert-circle" size={28} color="#B91C1C" />
          <Text style={styles.error}>{error || tr("Listing not found")}</Text>
        </View>
      ) : (
        <ListingEditor
          token={token}
          initial={initial}
          submitLabel={tr("Save changes")}
          busy={busy}
          onSubmit={onSubmit}
          hideChrome
          onValuesChange={(v) => setProgress(completionPercent(v))}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  navRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  titleBlock: { flex: 1, minWidth: 0 },
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    color: "rgba(255,255,255,0.7)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  title: { color: "#fff", fontSize: 20, fontWeight: "900", marginTop: 2 },
  subtitle: { color: "rgba(255,255,255,0.78)", fontSize: 12, marginTop: 2 },
  progressBadge: {
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 4,
  },
  progressBadgeText: { color: "#fff", fontWeight: "900", fontSize: 12 },
  progressTrack: {
    marginTop: 12,
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.25)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: MINT,
  },
  stepRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
    gap: 4,
  },
  stepItem: { flex: 1, alignItems: "center", gap: 4 },
  stepDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotOn: {
    backgroundColor: MINT,
    borderColor: MINT,
  },
  stepLabel: {
    fontSize: 9,
    fontWeight: "700",
    color: "rgba(255,255,255,0.55)",
    textAlign: "center",
  },
  stepLabelOn: { color: "rgba(255,255,255,0.95)" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  error: { color: "#B91C1C", textAlign: "center", fontWeight: "600" },
});