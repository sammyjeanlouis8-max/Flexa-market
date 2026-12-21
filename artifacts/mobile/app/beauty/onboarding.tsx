import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  BEAUTY_PRIMARY_CATEGORIES,
  beautyBusinessTypesForLockedCategory,
  beautyCategoryBySlug,
  beautyDefaultBusinessTypeForCategory,
  isBeautyOnboardingCategoryLock,
  type BeautyOnboardingBusinessType,
} from "@/lib/beautyCategoriesCatalog";
import {
  createBeautyBusiness,
  createBeautyPortfolioItem,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";

const DRAFT_KEY = "seduire_beauty_onboarding_draft_v2";
const STUDIO_COUNTRIES = ["Haiti", "Dominican Republic", "United States"] as const;
const TOTAL_STEPS = 4;

/** Customer-facing business types only — delivery mode covers mobile/home. */
const BUSINESS_TYPES = [
  { id: "beauty_studio", labelKey: "beauty_typeSalon" },
  { id: "barbershop", labelKey: "beauty_typeBarbershop" },
  { id: "independent_beauty", labelKey: "beauty_typeIndependent" },
] as const;

const DELIVERY_MODES = [
  { id: "at_business", labelKey: "beauty_deliveryAtBusiness" },
  { id: "at_customer", labelKey: "beauty_deliveryAtCustomer" },
  { id: "both", labelKey: "beauty_deliveryBoth" },
] as const;

/** Service categories shown during registration (exclude mobile-* — use delivery mode). */
const ONBOARDING_CATEGORIES = BEAUTY_PRIMARY_CATEGORIES.filter((c) => !c.mobileDelivery);

type DeliveryMode = "at_business" | "at_customer" | "both";

type Draft = {
  step: number;
  name: string;
  businessType: string;
  categorySlugs: string[];
  deliveryMode: DeliveryMode;
  description: string;
  city: string;
  region: string;
  street: string;
  postalCode: string;
  country: string;
  email: string;
  phone: string;
  professionalName: string;
  logoUrls: string[];
  coverUrls: string[];
  galleryUrls: string[];
  /** Internal only — never shown as editable fields */
  latitude: string;
  longitude: string;
  locationConfirmed: boolean;
  terms: boolean;
};

function emptyDraft(country = ""): Draft {
  return {
    step: 1,
    name: "",
    businessType: "beauty_studio",
    categorySlugs: ["beauty-studio"],
    deliveryMode: "at_business",
    description: "",
    city: "",
    region: "",
    street: "",
    postalCode: "",
    country,
    email: "",
    phone: "",
    professionalName: "",
    logoUrls: [],
    coverUrls: [],
    galleryUrls: [],
    latitude: "",
    longitude: "",
    locationConfirmed: false,
    terms: false,
  };
}

/** Apply category deep-link: lock slug + matching business type (no multi-pick). */
function applyCategorySeed(draft: Draft, seedSlug: string): Draft {
  if (!seedSlug) return draft;
  if (seedSlug === "mobile-beauty") {
    return { ...draft, deliveryMode: "both" };
  }
  if (!isBeautyOnboardingCategoryLock(seedSlug)) return draft;
  return {
    ...draft,
    categorySlugs: [seedSlug],
    businessType: beautyDefaultBusinessTypeForCategory(seedSlug),
  };
}

function phoneHintKey(country: string): string {
  const c = country.trim().toLowerCase();
  if (c.includes("haiti") || c === "ht") return "beauty_phoneHintHt";
  if (c.includes("dominican") || c === "do") return "beauty_phoneHintDo";
  if (c.includes("united") || c === "us" || c === "usa") return "beauty_phoneHintUs";
  return "beauty_phone";
}

function ensurePhonePrefix(phone: string, country: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith("+")) return trimmed;
  const c = country.trim().toLowerCase();
  if (c.includes("haiti") || c === "ht") return `+509${trimmed.replace(/^0+/, "")}`;
  if (c.includes("dominican") || c.includes("united") || c === "us" || c === "do") {
    return `+1${trimmed.replace(/^0+/, "")}`;
  }
  return trimmed;
}

function migrateLegacyDraft(parsed: Record<string, unknown>, defaultCountry: string): Draft {
  const base = emptyDraft(defaultCountry);
  const homeService = Boolean(parsed.homeService);
  let deliveryMode: DeliveryMode = "at_business";
  if (typeof parsed.deliveryMode === "string" && ["at_business", "at_customer", "both"].includes(parsed.deliveryMode)) {
    deliveryMode = parsed.deliveryMode as DeliveryMode;
  } else if (homeService) {
    deliveryMode = "both";
  }
  let businessType = typeof parsed.businessType === "string" ? parsed.businessType : base.businessType;
  // Map legacy mobile / independent_barber types onto the three public types
  if (businessType === "mobile_beauty" || businessType === "mobile_barber") {
    deliveryMode = deliveryMode === "at_business" ? "both" : deliveryMode;
    businessType = businessType === "mobile_barber" ? "barbershop" : "beauty_studio";
  }
  if (businessType === "independent_barber") businessType = "independent_beauty";
  if (!BUSINESS_TYPES.some((t) => t.id === businessType)) businessType = "beauty_studio";

  let categorySlugs = Array.isArray(parsed.categorySlugs)
    ? (parsed.categorySlugs as string[]).filter((s) => typeof s === "string")
    : base.categorySlugs;
  categorySlugs = categorySlugs.filter((s) => s !== "mobile-beauty");
  if (!categorySlugs.length) categorySlugs = ["beauty-studio"];

  return {
    ...base,
    ...Object.fromEntries(
      Object.entries(parsed).filter(([k]) => k in base && k !== "homeService"),
    ),
    step: typeof parsed.step === "number" && parsed.step >= 1 && parsed.step <= 4 ? parsed.step : 1,
    businessType,
    categorySlugs,
    deliveryMode,
    country: (typeof parsed.country === "string" && parsed.country) || defaultCountry,
    latitude: typeof parsed.latitude === "string" ? parsed.latitude : "",
    longitude: typeof parsed.longitude === "string" ? parsed.longitude : "",
    locationConfirmed: Boolean(parsed.locationConfirmed),
    postalCode: typeof parsed.postalCode === "string" ? parsed.postalCode : "",
  } as Draft;
}

export default function BeautyOnboardingScreen() {
  const { t, tx } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const { categorySlug } = useLocalSearchParams<{ categorySlug?: string }>();
  const seedSlug = String(categorySlug || "").trim();
  const lockedCategory = useMemo(
    () => (isBeautyOnboardingCategoryLock(seedSlug) ? beautyCategoryBySlug(seedSlug) : undefined),
    [seedSlug],
  );
  const categoryLocked = Boolean(lockedCategory);
  const mobileDeliveryLocked = seedSlug === "mobile-beauty";
  const lockedBusinessTypes = useMemo((): BeautyOnboardingBusinessType[] => {
    if (categoryLocked) return beautyBusinessTypesForLockedCategory(seedSlug);
    return BUSINESS_TYPES.map((t) => t.id);
  }, [categoryLocked, seedSlug]);
  const defaultCountry = resolveStaffBrowseCountry({ user, marketCountry }).country || user?.country?.trim() || "";

  const [draft, setDraft] = useState<Draft>(() => applyCategorySeed(emptyDraft(defaultCountry.trim()), seedSlug));
  const [draftReady, setDraftReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rawV2 = await AsyncStorage.getItem(DRAFT_KEY);
        const rawV1 = rawV2 ? null : await AsyncStorage.getItem("seduire_beauty_onboarding_draft_v1");
        const raw = rawV2 || rawV1;
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          // Category deep-link wins over a prior multi-category draft.
          setDraft(applyCategorySeed(migrateLegacyDraft(parsed, defaultCountry), seedSlug));
        } else if (!cancelled) {
          setDraft((d) => {
            const withCountry = d.country ? d : { ...d, country: defaultCountry };
            return applyCategorySeed(withCountry, seedSlug);
          });
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setDraftReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultCountry, seedSlug]);

  useEffect(() => {
    if (!draftReady) return;
    const timer = setTimeout(() => {
      void AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => undefined);
    }, 400);
    return () => clearTimeout(timer);
  }, [draft, draftReady]);

  function patch(partial: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...partial }));
  }

  function toggleCategory(slug: string) {
    if (categoryLocked) return;
    setDraft((prev) => {
      const active = prev.categorySlugs.includes(slug);
      const next = active
        ? prev.categorySlugs.filter((s) => s !== slug)
        : [...prev.categorySlugs, slug].slice(0, 12);
      return {
        ...prev,
        categorySlugs: next.length ? next : prev.categorySlugs,
      };
    });
  }

  function setBusinessType(id: BeautyOnboardingBusinessType) {
    if (categoryLocked && !lockedBusinessTypes.includes(id)) return;
    patch({ businessType: id });
  }

  async function useCurrentLocation() {
    setGeoBusy(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setError(tx("beauty_geoDenied", "Location permission denied. Enter your address manually."));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      let city = draft.city;
      let region = draft.region;
      let street = draft.street;
      let postalCode = draft.postalCode;
      try {
        const places = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        const place = places[0];
        if (place) {
          city = place.city || place.subregion || city;
          region = place.region || place.subregion || region;
          street = [place.streetNumber, place.street].filter(Boolean).join(" ") || street;
          postalCode = place.postalCode || postalCode;
        }
      } catch {
        /* reverse geocode optional — coords still stored internally */
      }
      patch({
        latitude: lat.toFixed(6),
        longitude: lng.toFixed(6),
        city,
        region,
        street,
        postalCode,
        locationConfirmed: true,
      });
    } catch {
      setError(tx("beauty_geoUnavailable", "Could not detect location. Enter your address manually."));
    } finally {
      setGeoBusy(false);
    }
  }

  function resetDraft() {
    Alert.alert(
      tx("common_resetDraft", "Reset draft?"),
      tx("common_resetDraftBody", "Clear all entered studio information and start fresh?"),
      [
        { text: tx("common_cancel", "Cancel"), style: "cancel" },
        {
          text: tx("common_reset", "Reset"),
          style: "destructive",
          onPress: () => {
            setDraft(applyCategorySeed(emptyDraft(defaultCountry.trim()), seedSlug));
            setError(null);
            void AsyncStorage.multiRemove([DRAFT_KEY, "seduire_beauty_onboarding_draft_v1"]).catch(() => undefined);
          },
        },
      ],
    );
  }

  function validateStep(step: number): string | null {
    if (step === 1) {
      if (draft.name.trim().length < 2) {
        return tx("beauty_onboardingRequired", "Business name (min 2 chars), city, and country are required.");
      }
      if (!draft.categorySlugs.length) {
        return tx("beauty_categoriesRequired", "Select at least one category.");
      }
      return null;
    }
    if (step === 2) {
      if (!draft.city.trim() || !draft.country.trim()) {
        return tx("beauty_onboardingRequired", "Business name (min 2 chars), city, and country are required.");
      }
      const emailTrim = draft.email.trim();
      if (emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
        return tx("beauty_invalidEmail", "Please enter a valid email address.");
      }
      const phoneDigits = draft.phone.replace(/[^\d]/g, "");
      if (draft.phone.trim() && phoneDigits.length < 7) {
        return tx("beauty_invalidPhone", "Please enter a valid phone number (at least 7 digits).");
      }
      return null;
    }
    if (step === 3) {
      if (!draft.logoUrls[0]) return tx("beauty_logoRequired", "Add a logo to continue.");
      if (!draft.coverUrls[0]) return tx("beauty_coverRequired", "Add a cover photo to continue.");
      return null;
    }
    if (step === 4) {
      if (!draft.terms) return tx("beauty_termsRequired", "Please accept the terms to continue.");
      return null;
    }
    return null;
  }

  function goNext() {
    setError(null);
    const err = validateStep(draft.step);
    if (err) {
      setError(err);
      return;
    }
    if (draft.step < TOTAL_STEPS) patch({ step: draft.step + 1 });
  }

  function goBack() {
    setError(null);
    if (draft.step > 1) {
      patch({ step: draft.step - 1 });
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/beauty/center" as any);
  }

  async function submit() {
    if (submitLock.current) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    setError(null);
    for (let s = 1; s <= TOTAL_STEPS; s += 1) {
      const err = validateStep(s);
      if (err) {
        setError(err);
        patch({ step: s });
        return;
      }
    }

    const lat = draft.latitude.trim() ? Number(draft.latitude) : null;
    const lng = draft.longitude.trim() ? Number(draft.longitude) : null;

    submitLock.current = true;
    setSubmitting(true);
    try {
      const offersMobile = draft.deliveryMode === "at_customer" || draft.deliveryMode === "both";
      const currency = defaultCurrencyForCountry(draft.country.trim());
      const phone = ensurePhonePrefix(draft.phone, draft.country);
      const created = await createBeautyBusiness(
        {
          name: draft.name.trim(),
          businessType: draft.businessType,
          description: draft.description.trim(),
          city: draft.city.trim(),
          region: draft.region.trim() || undefined,
          streetAddress: draft.street.trim() || undefined,
          postalCode: draft.postalCode.trim() || undefined,
          country: draft.country.trim(),
          currency,
          email: draft.email.trim() || undefined,
          phone: phone || undefined,
          logoUrl: draft.logoUrls[0] || undefined,
          coverUrl: draft.coverUrls[0] || undefined,
          latitude: Number.isFinite(lat as number) ? lat : null,
          longitude: Number.isFinite(lng as number) ? lng : null,
          categorySlugs: draft.categorySlugs,
          homeServiceAvailable: offersMobile,
          serviceLocationMode: draft.deliveryMode,
          termsAccepted: true,
          onboardingStep: 4,
          ownerName: draft.professionalName.trim() || undefined,
        },
        { token },
      );

      for (const url of draft.galleryUrls.slice(0, 12)) {
        if (!url) continue;
        await createBeautyPortfolioItem(
          created.id,
          { mediaUrl: url, imageUrl: url, status: "published" },
          { token },
        ).catch(() => undefined);
      }

      await AsyncStorage.multiRemove([DRAFT_KEY, "seduire_beauty_onboarding_draft_v1"]).catch(() => undefined);
      router.replace({ pathname: "/beauty/center", params: { businessId: String(created.id) } } as any);
    } catch (e: any) {
      setError(e?.message || tx("beauty_onboardingFailed", "Could not create studio."));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  const stepLabel = useMemo(() => {
    const template = tx("beauty_stepOf", "Step {n} of {total}");
    return template.replace("{n}", String(draft.step)).replace("{total}", String(TOTAL_STEPS));
  }, [draft.step, tx]);

  const stepTitles = [
    tx("beauty_stepBusiness", "Business"),
    tx("beauty_stepLocation", "Location"),
    tx("beauty_stepMedia", "Photos"),
    tx("beauty_stepReview", "Review"),
  ];

  const typeLabel = (id: string) => {
    const found = BUSINESS_TYPES.find((x) => x.id === id);
    return found ? tx(found.labelKey, found.id) : id;
  };

  const deliveryLabel = (id: DeliveryMode) => {
    const found = DELIVERY_MODES.find((x) => x.id === id);
    return found ? tx(found.labelKey, found.id) : id;
  };

  return (
    <BeautyShell
      title={tx("beauty_onboardingTitle", "Add your establishment")}
      subtitle={tx("beauty_onboardingSubtitle", "Add your establishment")}
      scroll={false}
      hideTabs
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
      >
        <View style={styles.progressWrap}>
          <Text style={styles.progressMeta}>{stepLabel} · {stepTitles[draft.step - 1]}</Text>
          <View style={styles.progressTrack}>
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <View
                key={`step-${i}`}
                style={[styles.progressSeg, i < draft.step && styles.progressSegOn]}
              />
            ))}
          </View>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          {draft.step === 1 ? (
            <View>
              <View style={styles.noteRow}>
                <Text style={[styles.note, { flex: 1, marginBottom: 0 }]}>{t("beauty_freeLaunchNote")}</Text>
                {draft.name || draft.description || draft.logoUrls.length > 0 ? (
                  <Pressable
                    hitSlop={6}
                    testID="beauty-onboarding-reset-draft"
                    style={styles.resetBtn}
                    onPress={resetDraft}
                    accessibilityRole="button"
                    accessibilityLabel={tx("common_reset", "Reset")}
                  >
                    <Feather name="rotate-ccw" size={14} color={T.accent} />
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.privacy}>
                {tx(
                  "beauty_privacyNotice",
                  "Private residential addresses are never shown publicly.",
                )}
              </Text>

              <Text style={styles.label}>{t("beauty_businessName")} *</Text>
              <TextInput
                style={styles.input}
                value={draft.name}
                onChangeText={(name) => patch({ name })}
                placeholder={t("beauty_businessName")}
                placeholderTextColor={T.muted}
                testID="beauty-onboarding-name"
              />

              <Text style={styles.label}>{t("beauty_businessType")} *</Text>
              <View style={styles.wrap}>
                {BUSINESS_TYPES.filter((type) => lockedBusinessTypes.includes(type.id)).map((type) => {
                  const active = draft.businessType === type.id;
                  const typeLocked = categoryLocked && lockedBusinessTypes.length === 1;
                  return (
                    <Pressable
                      key={type.id}
                      style={[styles.chip, active && styles.chipActive, typeLocked && styles.chipLocked]}
                      onPress={() => (typeLocked ? undefined : setBusinessType(type.id))}
                      disabled={typeLocked}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active, disabled: typeLocked }}
                      testID={typeLocked ? "beauty-onboarding-type-locked" : `beauty-onboarding-type-${type.id}`}
                    >
                      <View style={styles.chipInner}>
                        {typeLocked ? <Feather name="lock" size={12} color={active ? T.white : T.muted} /> : null}
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {tx(type.labelKey, type.id)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              {categoryLocked && lockedCategory ? (
                <View testID="beauty-onboarding-category-locked">
                  <Text style={styles.label}>{tx("beauty_categoryLocked", "Category")} *</Text>
                  <View style={styles.lockedCategoryRow}>
                    <Feather name="lock" size={16} color={T.accent} style={{ marginTop: 2 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lockedCategoryTitle}>
                        {lockedCategory.glyph} {tx(lockedCategory.labelKey, lockedCategory.slug)}
                      </Text>
                      <Text style={styles.lockedCategoryHint}>
                        {tx(
                          "beauty_categoryLockedHint",
                          "Set by the category you are adding from — no need to choose again.",
                        )}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : (
                <>
                  <Text style={styles.label}>{t("beauty_categoriesSelect") || "Categories (multi-select)"} *</Text>
                  <View style={styles.wrap}>
                    {ONBOARDING_CATEGORIES.map((cat) => {
                      const active = draft.categorySlugs.includes(cat.slug);
                      return (
                        <Pressable
                          key={cat.slug}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => toggleCategory(cat.slug)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {tx(cat.labelKey, cat.slug)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}

              {(draft.businessType === "independent_beauty" || draft.professionalName) ? (
                <>
                  <Text style={styles.label}>{tx("beauty_professionalName", "Professional name (optional)")}</Text>
                  <TextInput
                    style={styles.input}
                    value={draft.professionalName}
                    onChangeText={(professionalName) => patch({ professionalName })}
                    placeholder={tx("beauty_professionalName", "Professional name (optional)")}
                    placeholderTextColor={T.muted}
                  />
                </>
              ) : null}

              <Text style={styles.label}>{t("beauty_description")}</Text>
              <TextInput
                style={[styles.input, { minHeight: 88, textAlignVertical: "top" }]}
                value={draft.description}
                onChangeText={(description) => patch({ description })}
                multiline
                placeholder={t("beauty_description")}
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>{tx("beauty_deliveryMode", "Service delivery")} *</Text>
              {mobileDeliveryLocked ? (
                <View style={styles.lockedCategoryRow} testID="beauty-onboarding-delivery-locked">
                  <Text style={styles.lockedCategoryTitle}>
                    {tx("beauty_deliveryBoth", "Both (studio + mobile)")}
                  </Text>
                  <Text style={styles.lockedCategoryHint}>
                    {tx(
                      "beauty_mobileCategoryLockedHint",
                      "Mobile / home beauty — delivery is set for you.",
                    )}
                  </Text>
                </View>
              ) : (
                <View style={styles.wrap}>
                  {DELIVERY_MODES.map((mode) => {
                    const active = draft.deliveryMode === mode.id;
                    return (
                      <Pressable
                        key={mode.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => patch({ deliveryMode: mode.id })}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {tx(mode.labelKey, mode.id)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}

          {draft.step === 2 ? (
            <View>
              <Text style={styles.privacy}>
                {tx(
                  "beauty_locationHint",
                  "We use your address to place your business on the map. Coordinates stay private.",
                )}
              </Text>

              <Text style={styles.label}>{t("beauty_country")} *</Text>
              <View style={[styles.wrap, { marginBottom: 8 }]}>
                {STUDIO_COUNTRIES.map((c) => {
                  const active = draft.country.trim().toLowerCase() === c.toLowerCase();
                  return (
                    <Pressable
                      key={c}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => patch({ country: c, locationConfirmed: false })}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {COUNTRY_FLAGS[c] ? `${COUNTRY_FLAGS[c]} ` : ""}
                        {c}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>{tx("beauty_region", "State / department")}</Text>
              <TextInput
                style={styles.input}
                value={draft.region}
                onChangeText={(region) => patch({ region, locationConfirmed: false })}
                placeholder={tx("beauty_region", "State / department")}
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>{t("beauty_city")} *</Text>
              <TextInput
                style={styles.input}
                value={draft.city}
                onChangeText={(city) => patch({ city, locationConfirmed: false })}
                placeholder={t("beauty_city")}
                placeholderTextColor={T.muted}
                testID="beauty-onboarding-city"
              />

              <Text style={styles.label}>{tx("beauty_streetAddress", "Street address")}</Text>
              <TextInput
                style={styles.input}
                value={draft.street}
                onChangeText={(street) => patch({ street, locationConfirmed: false })}
                placeholder={tx("beauty_streetAddress", "Street address")}
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>{tx("beauty_postalCode", "Postal code")}</Text>
              <TextInput
                style={styles.input}
                value={draft.postalCode}
                onChangeText={(postalCode) => patch({ postalCode })}
                placeholder={tx("beauty_postalCode", "Postal code")}
                placeholderTextColor={T.muted}
                autoCapitalize="characters"
              />

              <Text style={styles.label}>{tx("beauty_email", "Email")}</Text>
              <TextInput
                style={styles.input}
                value={draft.email}
                onChangeText={(email) => patch({ email })}
                placeholder="name@example.com"
                placeholderTextColor={T.muted}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.label}>{t("beauty_phone")}</Text>
              <TextInput
                style={styles.input}
                value={draft.phone}
                onChangeText={(phone) => patch({ phone })}
                placeholder={tx(phoneHintKey(draft.country), "+…")}
                placeholderTextColor={T.muted}
                keyboardType="phone-pad"
              />

              <Pressable
                style={[styles.secondaryBtn, geoBusy && { opacity: 0.6 }]}
                disabled={geoBusy}
                onPress={() => void useCurrentLocation()}
                testID="beauty-onboarding-use-location"
                accessibilityRole="button"
              >
                {geoBusy ? (
                  <ActivityIndicator color={T.accent} />
                ) : (
                  <Text style={styles.secondaryBtnText}>
                    {tx("beauty_useCurrentLocation", "Use current location")}
                  </Text>
                )}
              </Pressable>

              {draft.locationConfirmed || (draft.latitude && draft.longitude) ? (
                <View style={styles.confirmRow}>
                  <Feather name="check-circle" size={16} color={T.accent} />
                  <Text style={styles.confirmText}>
                    {tx("beauty_addressConfirmed", "Address saved")}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {draft.step === 3 ? (
            <View>
              <NativePhotoField
                token={token}
                value={draft.logoUrls}
                onChange={(logoUrls) => patch({ logoUrls })}
                max={1}
                allowsEditing
                aspect={[1, 1]}
                label={t("beauty_logo") || "Studio / barbershop logo"}
                testID="beauty-onboarding-logo"
              />
              <NativePhotoField
                token={token}
                value={draft.coverUrls}
                onChange={(coverUrls) => patch({ coverUrls })}
                max={1}
                allowsEditing
                aspect={[16, 9]}
                label={t("beauty_cover") || "Cover photo"}
                testID="beauty-onboarding-cover"
              />
              <NativePhotoField
                token={token}
                value={draft.galleryUrls}
                onChange={(galleryUrls) => patch({ galleryUrls })}
                max={8}
                label={tx("beauty_gallery", "Gallery / portfolio photos")}
                testID="beauty-onboarding-gallery"
              />
            </View>
          ) : null}

          {draft.step === 4 ? (
            <View>
              <Text style={styles.reviewTitle}>{tx("beauty_reviewSummary", "Review your establishment")}</Text>

              <View style={styles.reviewCard}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewHeadText}>{tx("beauty_stepBusiness", "Business")}</Text>
                  <Pressable onPress={() => patch({ step: 1 })} accessibilityRole="button">
                    <Text style={styles.editLink}>{tx("beauty_editSection", "Edit")}</Text>
                  </Pressable>
                </View>
                <Text style={styles.reviewLine}>{draft.name}</Text>
                <Text style={styles.reviewMuted}>{typeLabel(draft.businessType)} · {deliveryLabel(draft.deliveryMode)}</Text>
                <Text style={styles.reviewMuted}>
                  {draft.categorySlugs
                    .map((slug) => {
                      const cat = ONBOARDING_CATEGORIES.find((c) => c.slug === slug);
                      return cat ? tx(cat.labelKey, slug) : slug;
                    })
                    .join(", ")}
                </Text>
                {draft.professionalName ? (
                  <Text style={styles.reviewMuted}>{draft.professionalName}</Text>
                ) : null}
                {draft.description ? <Text style={styles.reviewMuted} numberOfLines={3}>{draft.description}</Text> : null}
              </View>

              <View style={styles.reviewCard}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewHeadText}>{tx("beauty_stepLocation", "Location")}</Text>
                  <Pressable onPress={() => patch({ step: 2 })} accessibilityRole="button">
                    <Text style={styles.editLink}>{tx("beauty_editSection", "Edit")}</Text>
                  </Pressable>
                </View>
                <Text style={styles.reviewLine}>
                  {[draft.street, draft.city, draft.region, draft.postalCode, draft.country]
                    .filter(Boolean)
                    .join(", ")}
                </Text>
                {draft.email ? <Text style={styles.reviewMuted}>{draft.email}</Text> : null}
                {draft.phone ? <Text style={styles.reviewMuted}>{draft.phone}</Text> : null}
              </View>

              <View style={styles.reviewCard}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewHeadText}>{tx("beauty_stepMedia", "Photos")}</Text>
                  <Pressable onPress={() => patch({ step: 3 })} accessibilityRole="button">
                    <Text style={styles.editLink}>{tx("beauty_editSection", "Edit")}</Text>
                  </Pressable>
                </View>
                <Text style={styles.reviewMuted}>
                  {[
                    draft.logoUrls[0] ? "✓ Logo" : "— Logo",
                    draft.coverUrls[0] ? "✓ Cover" : "— Cover",
                    `${draft.galleryUrls.length} gallery`,
                  ].join(" · ")}
                </Text>
              </View>

              <Pressable
                style={styles.termsRow}
                onPress={() => patch({ terms: !draft.terms })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: draft.terms }}
                testID="beauty-onboarding-terms"
              >
                <View style={[styles.checkbox, draft.terms && styles.checkboxOn]}>
                  {draft.terms ? <Feather name="check" size={13} color={T.white} /> : null}
                </View>
                <Text style={styles.termsText}>
                  {tx(
                    "beauty_acceptTerms",
                    "I accept the Séduire Beauty terms and privacy notice.",
                  )}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void Linking.openURL("https://flexamarket.com/privacy")}
                accessibilityRole="link"
              >
                <Text style={styles.policyLink}>{tx("beauty_privacyNotice", "Private residential addresses are never shown publicly.")}</Text>
              </Pressable>
            </View>
          ) : null}

          {error ? <Text style={styles.err} testID="beauty-onboarding-error">{error}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            style={styles.footerBack}
            onPress={goBack}
            accessibilityRole="button"
            testID="beauty-onboarding-back"
          >
            <Feather name="arrow-left" size={16} color={T.ink} />
            <Text style={styles.footerBackText}>{tx("beauty_back", "Back")}</Text>
          </Pressable>

          {draft.step < TOTAL_STEPS ? (
            <Pressable
              style={styles.footerNext}
              onPress={goNext}
              accessibilityRole="button"
              testID="beauty-onboarding-continue"
            >
              <Text style={styles.footerNextText}>{tx("beauty_continue", "Continue")}</Text>
              <Feather name="arrow-right" size={16} color={T.white} />
            </Pressable>
          ) : (
            <Pressable
              style={[styles.footerNext, submitting && { opacity: 0.6 }]}
              disabled={submitting}
              onPress={() => void submit()}
              accessibilityRole="button"
              testID="beauty-onboarding-submit"
            >
              {submitting ? (
                <ActivityIndicator color={T.white} />
              ) : (
                <Text style={styles.footerNextText}>{t("beauty_createBusiness")}</Text>
              )}
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  progressWrap: { marginBottom: 10 },
  progressMeta: { color: T.muted, fontSize: 12, fontWeight: "600", marginBottom: 8 },
  progressTrack: { flexDirection: "row", gap: 6 },
  progressSeg: {
    flex: 1,
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.08)",
  },
  progressSegOn: { backgroundColor: T.accent },
  scrollBody: { paddingBottom: 16, gap: 0 },
  noteRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 10 },
  resetBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
  },
  note: {
    backgroundColor: "rgba(139,69,87,0.1)",
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    color: T.ink,
    fontSize: 12,
    lineHeight: 17,
  },
  privacy: {
    color: T.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  label: { fontWeight: "700", color: T.ink, fontSize: 13, marginTop: 10, marginBottom: 6 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: T.ink,
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipLocked: { opacity: 1 },
  chipInner: { flexDirection: "row", alignItems: "center", gap: 6 },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  lockedCategoryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "rgba(15, 92, 58, 0.08)",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  lockedCategoryTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  lockedCategoryHint: { marginTop: 3, color: T.muted, fontSize: 12, lineHeight: 16 },
  secondaryBtn: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingVertical: 12,
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  secondaryBtnText: { color: T.accent, fontWeight: "800", fontSize: 13 },
  confirmRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  confirmText: { color: T.accent, fontSize: 13, fontWeight: "600" },
  reviewTitle: { fontSize: 16, fontWeight: "800", color: T.ink, marginBottom: 10 },
  reviewCard: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 10,
  },
  reviewHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  reviewHeadText: { fontWeight: "800", color: T.ink, fontSize: 13 },
  editLink: { color: T.accent, fontWeight: "700", fontSize: 13 },
  reviewLine: { color: T.ink, fontSize: 14, fontWeight: "700" },
  reviewMuted: { color: T.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  termsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: T.accent,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: { backgroundColor: T.accent },
  termsText: { flex: 1, color: T.ink, fontSize: 13, lineHeight: 18 },
  policyLink: { color: T.muted, fontSize: 11, marginTop: 8, textDecorationLine: "underline" },
  footer: {
    flexDirection: "row",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
  },
  footerBack: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    minHeight: 48,
  },
  footerBackText: { color: T.ink, fontWeight: "700", fontSize: 14 },
  footerNext: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  footerNextText: { color: T.white, fontWeight: "800", fontSize: 15 },
  err: { color: "#b91c1c", marginTop: 12, fontSize: 13 },
});
