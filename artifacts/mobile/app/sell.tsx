import { reviewNotice } from "@/lib/reviewNotice";
/**
 * Native Sell — create listing via POST /api/listings + Wasabi media upload.
 * Drafts persist to AsyncStorage (`flexa_sell_draft_v2`) on Back / Save Draft.
 * Visual: purple gradient header + orange Publish (Create Listing redesign).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ListingEditor, type ListingEditorValues } from "@/components/seller/ListingEditor";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchCategories } from "@/lib/api";
import { citiesForCountry } from "@/lib/countries";
import { useLanguage } from "@/context/LanguageContext";
import { SellerPaywall } from "@/components/seller/SellerPaywall";
import { createListing, SellerApiError, type CreateListingInput } from "@/lib/sellerListingsApi";
import {
  identifyRevenueCatUser,
  loadStoreProducts,
  purchaseNativePlan,
  purchasesAvailability,
  type StoreProductInfo,
} from "@/lib/revenueCat";
import { type NativePaidPlanId } from "@/lib/sellerPlanIds";
import { fetchNativeEntitlement, waitForNativePurchaseSync } from "@/lib/subscriptionApi";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import { useScreenText } from "@/hooks/useScreenText";

const DRAFT_KEY = "flexa_sell_draft_v2";
const DRAFT_MAX_AGE_MS = 7 * 24 * 3_600_000;
const PURPLE_TOP = "#3B0764";
const PURPLE_BOTTOM = "#1E0538";

type DraftBlob = ListingEditorValues & { savedAt?: string };

export default function SellScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { t, lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const { categorySlug } = useLocalSearchParams<{ categorySlug?: string }>();
  const { token, user, isLoading: authLoading } = useAuth();
  const { country } = useMarketplace();
  const [busy, setBusy] = useState(false);
  const publishIdempotencyKeyRef = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [initial, setInitial] = useState<ListingEditorValues | null>(null);
  const valuesRef = useRef<ListingEditorValues | null>(null);
  const [paywall, setPaywall] = useState(false);
  const [paywallLimit, setPaywallLimit] = useState(3);
  const [products, setProducts] = useState<Partial<Record<NativePaidPlanId, StoreProductInfo>>>({});
  const [packages, setPackages] = useState<Record<string, unknown>>({});
  const [payBusy, setPayBusy] = useState(false);
  const [payPending, setPayPending] = useState(false);
  const [canPurchase, setCanPurchase] = useState(true);
  const [blockingProvider, setBlockingProvider] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
      }
    }, [authLoading, token, router]),
  );

  const listingCountry = user?.country || country || "Haiti";
  const cities = useMemo(() => citiesForCountry(listingCountry), [listingCountry]);

  const buildDefaults = useCallback((): ListingEditorValues => {
    const local = listingCountry === "Haiti";
    return {
      title: "",
      description: "",
      price: "",
      currency: defaultCurrencyForCountry(listingCountry) as ListingEditorValues["currency"],
      categoryId: null,
      condition: "new",
      city: user?.city || user?.location || cities[0] || "",
      state: "",
      country: listingCountry,
      images: [],
      videoUrl: null,
      stockQuantity: 1,
      deliveryMethod: local ? "motorcycle" : null,
    };
  }, [listingCountry, user?.city, user?.location, cities]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const defaults = buildDefaults();
      let presetCategoryId: number | null = null;
      if (categorySlug && token) {
        try {
          const cats = await fetchCategories({ token });
          const list = Array.isArray(cats)
            ? cats
            : Array.isArray((cats as any)?.categories)
              ? (cats as any).categories
              : [];
          const hit = list.find(
            (c: any) => String(c.slug || "").toLowerCase() === String(categorySlug).toLowerCase(),
          );
          if (hit?.id != null) presetCategoryId = Number(hit.id);
        } catch {
          /* ignore */
        }
      }
      if (presetCategoryId != null) defaults.categoryId = presetCategoryId;
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY);
        if (raw) {
          const draft = JSON.parse(raw) as DraftBlob;
          const savedAt = draft.savedAt ? new Date(draft.savedAt).getTime() : 0;
          if (savedAt && Date.now() - savedAt > DRAFT_MAX_AGE_MS) {
            await AsyncStorage.removeItem(DRAFT_KEY);
          } else if (draft && typeof draft === "object") {
            const canRestoreCountry = !draft.country || draft.country === listingCountry;
            if (cancelled) return;
            setInitial({
              ...defaults,
              title: typeof draft.title === "string" ? draft.title : defaults.title,
              description:
                typeof draft.description === "string" ? draft.description : defaults.description,
              price: typeof draft.price === "string" ? draft.price : defaults.price,
              currency: draft.currency || defaults.currency,
              categoryId:
                typeof draft.categoryId === "number" ? draft.categoryId : defaults.categoryId,
              condition: draft.condition || defaults.condition,
              city: canRestoreCountry && draft.city ? draft.city : defaults.city,
              state: typeof draft.state === "string" ? draft.state : defaults.state,
              country: defaults.country,
              images: Array.isArray(draft.images) ? draft.images : defaults.images,
              videoUrl: draft.videoUrl ?? defaults.videoUrl,
              stockQuantity:
                typeof draft.stockQuantity === "number"
                  ? draft.stockQuantity
                  : defaults.stockQuantity,
              deliveryMethod: draft.deliveryMethod ?? defaults.deliveryMethod,
            });
            setReady(true);
            return;
          }
        }
      } catch {
        /* ignore corrupt draft */
      }
      if (!cancelled) {
        setInitial(defaults);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [buildDefaults, listingCountry, categorySlug, token]);

  const persistDraft = useCallback(async () => {
    const values = valuesRef.current;
    if (!values) return;
    try {
      await AsyncStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ ...values, savedAt: new Date().toISOString() }),
      );
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive") {
        void persistDraft();
      }
    });
    return () => sub.remove();
  }, [persistDraft]);

  useEffect(() => {
    const t = setInterval(() => {
      void persistDraft();
    }, 4000);
    return () => clearInterval(t);
  }, [persistDraft]);

  const clearDraft = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const handleBack = useCallback(() => {
    void (async () => {
      await persistDraft();
      if (router.canGoBack()) router.back();
      else router.replace("/");
    })();
  }, [persistDraft, router]);

  const handleSaveDraft = useCallback(() => {
    void (async () => {
      await persistDraft();
      Alert.alert(tr("Draft saved"), tr("You can leave and continue this listing later."));
    })();
  }, [persistDraft]);

  const onSubmit = async (payload: CreateListingInput & { listingVideoUrl?: string | null }) => {
    if (!token) return;
    setBusy(true);
    try {
      const key =
        publishIdempotencyKeyRef.current ||
        `sell-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      publishIdempotencyKeyRef.current = key;
      const listing = await createListing(payload, { token, idempotencyKey: key });
      publishIdempotencyKeyRef.current = null;
      await clearDraft();
      const mod = String((listing as { moderationStatus?: string | null })?.moderationStatus || "")
        .toLowerCase();
      const title =
        mod === "rejected" ? tr("Not published") : mod === "pending" ? tr("In review") : tr("Published");
      const message =
        mod === "rejected"
          ? tr("This listing was rejected by moderation. You can edit it from My listings.")
          : mod === "pending"
            ? tr("Your listing was submitted for moderation. It will appear on Home after approval.")
            : tr("Your listing is live. It should appear on Home for buyers in your country.");
      const review = reviewNotice(lang);
      Alert.alert(mod === "pending" ? review.title : title, mod === "pending" ? review.description : message, [
        { text: tr("View listings"), onPress: () => router.replace("/my-listings") },
        ...(mod !== "rejected"
          ? [{ text: tr("Open listing"), onPress: () => router.replace(`/listing/${listing.id}`) }]
          : []),
      ]);
    } catch (e) {
      if (e instanceof SellerApiError && (e.code === "MARKET_LIMIT" || e.listingLimit != null)) {
        // Keep draft — do not clear on paywall.
        void persistDraft();
        setPaywallLimit(e.listingLimit ?? 3);
        setCanPurchase(false);
        setBlockingProvider(null);
        setProducts({});
        setPackages({});
        if (!token || !user?.id) return;
        const ent = await fetchNativeEntitlement({ token }).catch(() => null);
        if (!ent?.sellerSubscriptionsEnabled || ent.entitlement.marketListingLimit === null) {
          Alert.alert(t("common_error"), t("sub_loadError"));
          return;
        }
        setPaywall(true);
        setBlockingProvider(ent.billingProvider);
        if (ent.canPurchaseNative && purchasesAvailability().ok) {
          try {
            await identifyRevenueCatUser(user.id);
            const store = await loadStoreProducts(user.id);
            setProducts(store.products);
            setPackages(store.packages);
            setCanPurchase(true);
          } catch {
            // Leave purchases disabled until the store returns a current offer.
          }
        }
        return;
      }
      Alert.alert(tr("Could not publish"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setBusy(false);
    }
  };

  if (!token) return <View style={styles.root} />;

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[PURPLE_TOP, PURPLE_BOTTOM]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.header, { paddingTop: insets.top + 6 }]}
      >
        <View style={styles.brandRow}>
          <Image
            source={require("../assets/images/flexa-logo-v2.png")}
            style={styles.logo}
            contentFit="contain"
          />
          <Text style={styles.brandText}>Flexa Market</Text>
        </View>
        <View style={styles.navRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} testID="auto-sell-dcf64790" style={styles.backBtn} onPress={handleBack} hitSlop={10}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>{tr("Create Listing")}</Text>
            <Text style={styles.subtitle}>{tr("Sell your product on Flexa Market")}</Text>
          </View>
          <Pressable testID="auto-sell-a3898c0d" style={styles.saveDraftBtn} onPress={handleSaveDraft}>
            <Feather name="save" size={14} color="#fff" />
            <Text style={styles.saveDraftText}>{tr("Save Draft")}</Text>
          </Pressable>
        </View>
      </LinearGradient>

      {!ready || !initial ? (
        <View style={styles.center}>
          <ActivityIndicator color="#FF7A00" />
        </View>
      ) : (
        <ListingEditor
          token={token}
          initial={initial}
          submitLabel={tr("Publish Product")}
          busy={busy}
          onSubmit={onSubmit}
          onSaveDraft={handleSaveDraft}
          hideChrome
          onValuesChange={(v) => {
            valuesRef.current = v;
          }}
        />
      )}

      <SellerPaywall
        visible={paywall}
        reason="market_limit"
        listingLimit={paywallLimit}
        products={products}
        busy={payBusy}
        pending={payPending}
        canPurchase={canPurchase}
        blockingProvider={blockingProvider}
        onClose={() => setPaywall(false)}
        onOpenFullPlans={() => {
          setPaywall(false);
          router.push("/subscription");
        }}
        onSelect={(planId) => {
          void (async () => {
            if (!token || !user?.id) return;
            const avail = purchasesAvailability();
            if (!avail.ok) {
              Alert.alert(tr("Purchase unavailable"), avail.message);
              return;
            }
            setPayBusy(true);
            try {
              const latest = await fetchNativeEntitlement({ token });
              if (!latest.sellerSubscriptionsEnabled || !latest.canPurchaseNative ||
                  latest.pendingSync || latest.revenueCatAppUserId !== String(user.id)) {
                setPaywall(false);
                return;
              }
              const result = await purchaseNativePlan(user.id, planId, packages);
              if (result === "cancelled") return;
              setPayPending(true);
              const sync = await waitForNativePurchaseSync({ token, plan: planId });
              if (sync === "timeout") {
                setCanPurchase(false);
                setPaywall(false);
                Alert.alert(t("sellerPaywall_pendingTitle"), t("sellerPaywall_pendingTimeout"));
                return;
              }
              setPaywall(false);
              Alert.alert(tr("Plan updated"), tr("Your draft is still here. Tap Publish again."));
            } catch (err) {
              Alert.alert(tr("Purchase failed"), err instanceof Error ? err.message : String(err));
            } finally {
              setPayBusy(false);
              setPayPending(false);
            }
          })();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    paddingHorizontal: 14,
    paddingBottom: 16,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 10,
  },
  logo: { width: 28, height: 28, borderRadius: 7 },
  brandText: { color: "#fff", fontWeight: "900", fontSize: 16, letterSpacing: 0.2 },
  navRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: { flex: 1 },
  title: { color: "#fff", fontSize: 20, fontWeight: "900" },
  subtitle: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 },
  saveDraftBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.85)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  saveDraftText: { color: "#fff", fontWeight: "800", fontSize: 11 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
