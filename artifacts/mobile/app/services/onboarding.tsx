/**
 * Flexa Services provider onboarding — multi-step, draft-safe, OTA-ready.
 * Beauty business types are excluded (Séduire Beauty only).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ServicesShell } from "@/components/services/ServicesShell";
import { ServicesDynamicForm } from "@/components/services/ServicesDynamicForm";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import {
  ensureFocusedInputVisible,
  KeyboardAwareScrollViewCompat,
} from "@/components/KeyboardAwareScrollViewCompat";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  SERVICES_BUSINESS_TYPE_DEFS,
  SERVICES_DELIVERY_METHOD_DEFS,
  type ServicesBusinessTypeId,
  type ServicesDeliveryMethod,
} from "@/lib/servicesBusinessTypes";
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_LOCAL_CATEGORIES,
} from "@/lib/servicesCategoriesCatalog";
import {
  createServicesBusiness,
  fetchMyServicesBusinesses,
  fetchServicesLaunch,
  resolveServicesBusinessAddress,
  searchServicesBusinessAddresses,
  updateMyServicesBusiness,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const DRAFT_KEY = "flexa_services_onboarding_draft_v2";
const TOTAL_STEPS = 5;

type AddressSuggestion = { id: string; label: string; country: string };

type Draft = {
  step: number;
  name: string;
  businessType: ServicesBusinessTypeId;
  description: string;
  logoUrls: string[];
  categorySlugs: string[];
  categoryQuery: string;
  providerAttributes: Record<string, unknown>;
  country: string;
  region: string;
  city: string;
  streetAddress: string;
  latitude: number | null;
  longitude: number | null;
  deliveryMethod: ServicesDeliveryMethod;
  remoteAvailable: boolean;
  terms: boolean;
};

function emptyDraft(country = "Haiti"): Draft {
  return {
    step: 1,
    name: "",
    businessType: "independent_professional",
    description: "",
    logoUrls: [],
    categorySlugs: [],
    categoryQuery: "",
    providerAttributes: {},
    country,
    region: "",
    city: "",
    streetAddress: "",
    latitude: null,
    longitude: null,
    deliveryMethod: "at_customer",
    remoteAvailable: false,
    terms: false,
  };
}

function sameCountry(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function domainFromCategories(slugs: string[]): "local" | "digital" | "both" {
  const local = slugs.some((s) => SERVICES_LOCAL_CATEGORIES.some((c) => c.slug === s));
  const digital = slugs.some((s) => SERVICES_DIGITAL_CATEGORIES.some((c) => c.slug === s));
  if (local && digital) return "both";
  if (digital) return "digital";
  return "local";
}

function locationModeFromDelivery(method: ServicesDeliveryMethod, remote: boolean): string {
  if (method === "multiple" || (method === "at_customer" && remote) || (method === "at_business" && remote)) {
    return "both";
  }
  if (method === "remote") return "remote";
  if (method === "at_customer") return "at_customer";
  return "at_business";
}

export default function ServicesOnboardingScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const nameRef = useRef<TextInput>(null);
  const descriptionRef = useRef<TextInput>(null);
  const categoryQueryRef = useRef<TextInput>(null);
  const regionRef = useRef<TextInput>(null);
  const cityRef = useRef<TextInput>(null);
  const streetRef = useRef<TextInput>(null);

  const [draft, setDraft] = useState<Draft>(() => emptyDraft(user?.country || "Haiti"));
  const [draftReady, setDraftReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subNote, setSubNote] = useState<string | null>(null);
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [addressSuggestLoading, setAddressSuggestLoading] = useState(false);
  const addressPickLock = useRef(false);

  const focusField = useCallback((fieldRef: React.RefObject<TextInput | null>) => {
    ensureFocusedInputVisible(scrollRef, contentRef, fieldRef);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as Partial<Draft>;
          setDraft((prev) => ({ ...prev, ...parsed, country: parsed.country || user?.country || prev.country }));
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
  }, [user?.country]);

  useEffect(() => {
    if (!draftReady) return;
    AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => undefined);
  }, [draft, draftReady]);

  useEffect(() => {
    let cancelled = false;
    fetchServicesLaunch({ token: token || undefined })
      .then((launch: any) => {
        if (cancelled) return;
        const sub = launch?.subscription;
        if (sub?.sellerSubscriptionsEnabled === false) {
          setSubNote(t("sub_freeLaunch"));
        } else if (sub?.authorizedLaunchPromotionNote) {
          setSubNote(String(sub.authorizedLaunchPromotionNote));
        } else if (sub?.freeTrialDays) {
          setSubNote(
            t("services_subscriptionTrialNote")
              ?.replace("{days}", String(sub.freeTrialDays))
              ?.replace("{grace}", String(sub.paymentGraceDays || 7)) ||
              `Free trial: ${sub.freeTrialDays} days from first listing publish · ${sub.paymentGraceDays || 7}-day payment grace.`,
          );
        } else {
          setSubNote(null);
        }
      })
      .catch(() => {
        if (!cancelled) setSubNote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  // Continue an existing draft (e.g. Nova Code) instead of forcing a brand-new business.
  useEffect(() => {
    if (!token || !draftReady) return;
    let cancelled = false;
    fetchMyServicesBusinesses({ token })
      .then((list) => {
        if (cancelled || !list.length) return;
        const existing =
          list.find((b) => ["draft", "additional_info_required", "rejected"].includes(String(b.status)))
          || list[0];
        if (existing?.id) {
          router.replace(`/services/center?businessId=${existing.id}` as any);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, draftReady, router]);

  const patch = useCallback((partial: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...partial }));
    setError(null);
  }, []);

  // Address typeahead — propose places as soon as the user types 3+ characters.
  useEffect(() => {
    if (draft.step !== 3 || addressPickLock.current) return;
    const q = draft.streetAddress.trim();
    const country = draft.country.trim();
    if (!token || !country || q.length < 3) {
      setAddressSuggestions([]);
      setAddressSuggestLoading(false);
      return;
    }
    const controller = new AbortController();
    setAddressSuggestLoading(true);
    const timer = setTimeout(() => {
      void searchServicesBusinessAddresses(q, country, { token, signal: controller.signal })
        .then((rows) => {
          setAddressSuggestions(
            rows.filter((item) => sameCountry(item.country, country)).slice(0, 5),
          );
        })
        .catch(() => setAddressSuggestions([]))
        .finally(() => setAddressSuggestLoading(false));
    }, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draft.step, draft.streetAddress, draft.country, token]);

  async function applyAddressSuggestion(item: AddressSuggestion) {
    if (!token) return;
    addressPickLock.current = true;
    setAddressSuggestions([]);
    setAddressSuggestLoading(false);
    try {
      const details = await resolveServicesBusinessAddress(item.id, draft.country.trim(), { token });
      patch({
        streetAddress: details?.address || item.label,
        city: details?.city || draft.city,
        region: details?.region || draft.region,
        latitude: details?.latitude ?? null,
        longitude: details?.longitude ?? null,
      });
    } catch {
      patch({ streetAddress: item.label });
    } finally {
      setTimeout(() => {
        addressPickLock.current = false;
      }, 400);
    }
  }

  const filteredLocal = useMemo(() => {
    const q = draft.categoryQuery.trim().toLowerCase();
    if (!q) return SERVICES_LOCAL_CATEGORIES;
    return SERVICES_LOCAL_CATEGORIES.filter((c) => {
      const label = (t(c.labelKey) || c.slug).toLowerCase();
      return label.includes(q) || c.slug.includes(q);
    });
  }, [draft.categoryQuery, t]);

  const filteredDigital = useMemo(() => {
    const q = draft.categoryQuery.trim().toLowerCase();
    if (!q) return SERVICES_DIGITAL_CATEGORIES;
    return SERVICES_DIGITAL_CATEGORIES.filter((c) => {
      const label = (t(c.labelKey) || c.slug).toLowerCase();
      return label.includes(q) || c.slug.includes(q);
    });
  }, [draft.categoryQuery, t]);

  function toggleCategory(slug: string) {
    setDraft((prev) => {
      const has = prev.categorySlugs.includes(slug);
      const next = has
        ? prev.categorySlugs.filter((s) => s !== slug)
        : [...prev.categorySlugs, slug].slice(0, 16);
      return {
        ...prev,
        categorySlugs: next,
        providerAttributes: next[0] === prev.categorySlugs[0] ? prev.providerAttributes : {},
      };
    });
    setError(null);
  }

  function validateStep(step: number): string | null {
    if (step === 1) {
      if (draft.name.trim().length < 2) return t("services_onboardingRequired");
      if (!draft.businessType) return t("services_businessTypeRequired") || "Select a business type.";
    }
    if (step === 2) {
      if (!draft.categorySlugs.length) {
        return t("services_categoriesRequired") || "Select at least one category.";
      }
    }
    if (step === 3) {
      const domain = domainFromCategories(draft.categorySlugs);
      if (!draft.country.trim()) return t("services_onboardingRequired");
      // Digital-only: country of residence only — no city / GPS / shop address.
      if (domain !== "digital" && !draft.city.trim()) {
        return t("services_onboardingRequired");
      }
    }
    if (step === 5) {
      if (!draft.terms) return t("services_termsRequired");
    }
    return null;
  }

  function goNext() {
    const err = validateStep(draft.step);
    if (err) {
      setError(err);
      return;
    }
    if (draft.step < TOTAL_STEPS) patch({ step: draft.step + 1 });
  }

  function goBack() {
    if (draft.step > 1) patch({ step: draft.step - 1 });
    else router.back();
  }

  async function submit() {
    if (!token) return;
    const err = validateStep(5);
    if (err) {
      setError(err);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const serviceDomain = domainFromCategories(draft.categorySlugs);
      const locationMode = locationModeFromDelivery(draft.deliveryMethod, draft.remoteAvailable);
      const offersMobile =
        draft.deliveryMethod === "at_customer" ||
        draft.deliveryMethod === "multiple" ||
        draft.businessType === "mobile_service_provider";
      const isDigitalOnly = serviceDomain === "digital";

      const created = await createServicesBusiness(
        {
          name: draft.name.trim(),
          businessType: draft.businessType,
          description: draft.description.trim(),
          city: isDigitalOnly ? "" : draft.city.trim(),
          country: draft.country.trim(),
          region: isDigitalOnly ? undefined : draft.region.trim() || undefined,
          streetAddress: isDigitalOnly ? undefined : draft.streetAddress.trim() || undefined,
          latitude: isDigitalOnly ? undefined : draft.latitude ?? undefined,
          longitude: isDigitalOnly ? undefined : draft.longitude ?? undefined,
          logoUrl: draft.logoUrls[0] || undefined,
          categorySlugs: draft.categorySlugs,
          categoryAttributes: draft.providerAttributes,
          requireCategoryForm: Object.keys(draft.providerAttributes).length > 0,
          homeServiceAvailable: isDigitalOnly ? false : offersMobile,
          serviceLocationMode: isDigitalOnly ? "remote" : locationMode,
          serviceDomain,
          domain: serviceDomain,
          remoteAvailable: isDigitalOnly || draft.remoteAvailable || draft.deliveryMethod === "remote",
          termsAccepted: true,
          onboardingStep: TOTAL_STEPS,
        },
        { token },
      );

      await updateMyServicesBusiness(
        created.id,
        {
          logoUrl: draft.logoUrls[0] || undefined,
          categorySlugs: draft.categorySlugs,
          homeServiceAvailable: offersMobile,
          serviceLocationMode: locationMode,
          description: draft.description.trim() || undefined,
          region: draft.region.trim() || undefined,
          streetAddress: draft.streetAddress.trim() || undefined,
        },
        { token },
      ).catch(() => undefined);

      await AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
      // Restaurant / Market / any prior Flexa identity already unlocks Services.
      const identityAlreadyOk =
        created.identityStatus === "verified" ||
        !!created.identityVerifiedBadge ||
        !!(created as { priorIdentityReused?: boolean }).priorIdentityReused;
      if (identityAlreadyOk) {
        router.replace(`/services/center?businessId=${created.id}` as any);
      } else {
        router.replace("/services/verification" as any);
      }
    } catch (e: any) {
      setError(e?.message || t("services_onboardingFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  const stepTitle =
    [
      t("services_stepProfessional") || "Professional information",
      t("services_stepCategories") || "Service categories",
      t("services_stepLocation") || "Location and availability",
      t("services_stepVerification") || "Professional verification",
      t("services_stepReview") || "Review and submit",
    ][draft.step - 1] || "";

  if (!draftReady) {
    return (
      <ServicesShell
        title={t("services_onboardingTitle")}
        subtitle={t("services_onboardingSubtitle")}
        scroll={false}
        hideTabs
      >
        <ActivityIndicator color={T.green} style={{ marginTop: 40 }} />
      </ServicesShell>
    );
  }

  return (
    <ServicesShell
      title={t("services_onboardingTitle")}
      subtitle={t("services_onboardingSubtitle")}
      scroll={false}
      hideTabs
      progress={{ step: draft.step, total: TOTAL_STEPS }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 96 : 0}
      >
        <KeyboardAwareScrollViewCompat
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          bottomOffset={40}
          testID="services-onboarding-scroll"
        >
          <View ref={contentRef} collapsable={false}>
          <Text style={styles.stepHeading}>{stepTitle}</Text>
          {subNote ? <Text style={styles.note}>{subNote}</Text> : null}

          {draft.step === 1 ? (
            <View>
              <Text style={styles.label}>{t("services_businessName")}</Text>
              <TextInput
                ref={nameRef}
                style={styles.input}
                value={draft.name}
                onChangeText={(name) => patch({ name })}
                onFocus={() => focusField(nameRef)}
                placeholder={t("services_businessName")}
                placeholderTextColor={T.muted}
                testID="services-onboarding-name"
              />

              <Text style={styles.label}>{t("services_businessType")}</Text>
              <View style={styles.wrap}>
                {SERVICES_BUSINESS_TYPE_DEFS.map((type) => {
                  const active = draft.businessType === type.id;
                  return (
                    <Pressable
                      key={type.id}
                      testID={`services-type-${type.id}`}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => patch({ businessType: type.id })}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                    >
                      <Feather name={type.icon} size={14} color={active ? T.white : T.green} />
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(type.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <NativePhotoField
                token={token}
                value={draft.logoUrls}
                onChange={(logoUrls) => patch({ logoUrls })}
                max={1}
                allowsEditing
                aspect={[1, 1]}
                label={t("services_logo") || "Business logo / profile photo"}
                testID="services-onboarding-logo"
              />

              <Text style={styles.label}>{t("services_description")}</Text>
              <TextInput
                ref={descriptionRef}
                style={[styles.input, styles.multiline]}
                value={draft.description}
                onChangeText={(description) => patch({ description })}
                onFocus={() => focusField(descriptionRef)}
                multiline
                placeholder={t("services_description")}
                placeholderTextColor={T.muted}
                testID="services-onboarding-description"
              />
            </View>
          ) : null}

          {draft.step === 2 ? (
            <View>
              <TextInput
                ref={categoryQueryRef}
                style={styles.input}
                value={draft.categoryQuery}
                onChangeText={(categoryQuery) => patch({ categoryQuery })}
                onFocus={() => focusField(categoryQueryRef)}
                placeholder={t("services_searchCategories") || "Search categories"}
                placeholderTextColor={T.muted}
                testID="services-onboarding-category-search"
              />

              <Text style={styles.section}>{t("services_localServices") || "Local Services"}</Text>
              <View style={styles.wrap}>
                {filteredLocal.map((cat) => {
                  const active = draft.categorySlugs.includes(cat.slug);
                  return (
                    <Pressable
                      key={cat.slug}
                      testID={`services-cat-${cat.slug}`}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleCategory(cat.slug)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(cat.labelKey) || cat.slug}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.section}>{t("services_digitalServices") || "Digital Services"}</Text>
              <View style={styles.wrap}>
                {filteredDigital.map((cat) => {
                  const active = draft.categorySlugs.includes(cat.slug);
                  return (
                    <Pressable
                      key={cat.slug}
                      testID={`services-cat-${cat.slug}`}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleCategory(cat.slug)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(cat.labelKey) || cat.slug}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {draft.categorySlugs[0] ? (
                <ServicesDynamicForm
                  categorySlug={draft.categorySlugs[0]}
                  purpose="provider"
                  values={draft.providerAttributes}
                  onChange={(providerAttributes) => patch({ providerAttributes })}
                />
              ) : null}
            </View>
          ) : null}

          {draft.step === 3 ? (
            <View>
              <Text style={styles.label}>{t("services_country")}</Text>
              <TextInput
                style={styles.input}
                value={draft.country}
                onChangeText={(country) => patch({ country })}
                placeholder={t("services_country")}
                placeholderTextColor={T.muted}
              />
              {domainFromCategories(draft.categorySlugs) === "digital" ? (
                <Text style={styles.hint} testID="services-onboarding-digital-location-hint">
                  {t("services_digitalNoPhysicalAddress") ||
                    "Digital services: only your country of residence is required. No shop address or GPS."}
                </Text>
              ) : (
                <>
              <Text style={styles.label}>{t("services_region") || "State / department"}</Text>
              <TextInput
                ref={regionRef}
                style={styles.input}
                value={draft.region}
                onChangeText={(region) => patch({ region })}
                onFocus={() => focusField(regionRef)}
                placeholder={t("services_region") || "State / department"}
                placeholderTextColor={T.muted}
              />
              <Text style={styles.label}>{t("services_city")}</Text>
              <TextInput
                ref={cityRef}
                style={styles.input}
                value={draft.city}
                onChangeText={(city) => patch({ city })}
                onFocus={() => focusField(cityRef)}
                placeholder={t("services_city")}
                placeholderTextColor={T.muted}
              />
              <Text style={styles.label}>{t("services_address") || "Business address"}</Text>
              <TextInput
                ref={streetRef}
                style={styles.input}
                value={draft.streetAddress}
                onChangeText={(streetAddress) => {
                  addressPickLock.current = false;
                  patch({
                    streetAddress,
                    latitude: null,
                    longitude: null,
                  });
                }}
                onFocus={() => focusField(streetRef)}
                placeholder={t("services_address") || "Business address (optional)"}
                placeholderTextColor={T.muted}
                autoCorrect={false}
                testID="services-onboarding-address"
              />
              {addressSuggestLoading ? (
                <ActivityIndicator color={T.green} style={{ marginTop: 8 }} />
              ) : null}
              {addressSuggestions.length > 0 ? (
                <View style={styles.suggestBox} testID="services-onboarding-address-suggestions">
                  {addressSuggestions.map((item) => (
                    <Pressable
                      key={item.id}
                      style={styles.suggestRow}
                      onPress={() => void applyAddressSuggestion(item)}
                      testID={`services-address-suggest-${item.id}`}
                    >
                      <Feather name="map-pin" size={14} color={T.green} />
                      <Text style={styles.suggestText}>{item.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Text style={styles.label}>{t("services_deliveryMethod") || "Service delivery"}</Text>
              <View style={styles.wrap}>
                {SERVICES_DELIVERY_METHOD_DEFS.map((m) => {
                  const active = draft.deliveryMethod === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() =>
                        patch({
                          deliveryMethod: m.id,
                          remoteAvailable: m.id === "remote" || m.id === "multiple" ? true : draft.remoteAvailable,
                        })
                      }
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(m.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                style={styles.termsRow}
                onPress={() => patch({ remoteAvailable: !draft.remoteAvailable })}
                testID="services-onboarding-remote"
              >
                <View style={[styles.checkbox, draft.remoteAvailable && styles.checkboxOn]} />
                <Text style={styles.termsText}>
                  {t("services_remoteAvailable") || "Also available remotely / online"}
                </Text>
              </Pressable>
                </>
              )}
            </View>
          ) : null}

          {draft.step === 4 ? (
            <View style={styles.verifyCard}>
              <Feather name="shield" size={28} color={T.green} />
              <Text style={styles.verifyTitle}>
                {t("services_verificationNextTitle") || "Identity verification next"}
              </Text>
              <Text style={styles.verifyBody}>
                {t("services_verificationNextBody") ||
                  "After you submit, you will upload government ID and a selfie. Documents stay private and are only reviewed by authorized Flexa staff. Professional licenses can be added when legally required."}
              </Text>
              <Text style={styles.verifyHint}>
                {t("services_privacyNoticeShort") ||
                  "Verification documents never appear on your public profile."}
              </Text>
            </View>
          ) : null}

          {draft.step === 5 ? (
            <View>
              <View style={styles.previewCard}>
                <Text style={styles.previewName}>{draft.name || "—"}</Text>
                <Text style={styles.previewMeta}>
                  {t(
                    SERVICES_BUSINESS_TYPE_DEFS.find((x) => x.id === draft.businessType)?.labelKey ||
                      "services_typeIndependentProfessional",
                  )}
                </Text>
                <Text style={styles.previewMeta}>
                  {draft.city}
                  {draft.region ? `, ${draft.region}` : ""} · {draft.country}
                </Text>
                <Text style={styles.previewMeta}>
                  {(t("services_categoriesSelect") || "Categories") +
                    `: ${draft.categorySlugs.length}`}
                </Text>
                {draft.description ? (
                  <Text style={styles.previewDesc} numberOfLines={4}>
                    {draft.description}
                  </Text>
                ) : null}
              </View>

              <Pressable
                style={styles.termsRow}
                onPress={() => patch({ terms: !draft.terms })}
                testID="services-onboarding-terms"
              >
                <View style={[styles.checkbox, draft.terms && styles.checkboxOn]} />
                <Text style={styles.termsText}>{t("services_acceptTerms")}</Text>
              </Pressable>
            </View>
          ) : null}

          {error ? <Text style={styles.err}>{error}</Text> : null}

          <View style={styles.navRow}>
            <Pressable
              style={styles.secondaryBtn}
              onPress={goBack}
              testID="services-onboarding-back"
            >
              <Text style={styles.secondaryText}>
                {draft.step === 1 ? t("services_cancel") || "Cancel" : t("services_back") || "Back"}
              </Text>
            </Pressable>

            {draft.step < TOTAL_STEPS ? (
              <Pressable
                style={styles.primaryBtn}
                onPress={goNext}
                testID="services-onboarding-next"
              >
                <Text style={styles.primaryText}>{t("services_continue") || "Continue"}</Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.primaryBtn, submitting && { opacity: 0.6 }]}
                disabled={submitting}
                onPress={() => void submit()}
                testID="services-onboarding-submit"
              >
                {submitting ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.primaryText}>
                    {t("services_submitApplication") || "Submit application"}
                  </Text>
                )}
              </Pressable>
            )}
          </View>
          </View>
        </KeyboardAwareScrollViewCompat>
      </KeyboardAvoidingView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 120, flexGrow: 1 },
  stepHeading: {
    fontSize: 16,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 10,
  },
  note: {
    backgroundColor: "rgba(15,92,58,0.1)",
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    color: T.ink,
    fontSize: 12,
    lineHeight: 17,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 13, marginTop: 12, marginBottom: 8 },
  section: {
    fontWeight: "800",
    color: T.green,
    fontSize: 14,
    marginTop: 16,
    marginBottom: 8,
  },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
    minHeight: 48,
  },
  multiline: { minHeight: 90, textAlignVertical: "top" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  suggestBox: {
    marginTop: 8,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    overflow: "hidden",
  },
  suggestRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  suggestText: { flex: 1, color: T.ink, fontSize: 13, fontWeight: "600" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: 1.5,
    borderColor: T.line,
  },
  chipActive: {
    backgroundColor: T.green,
    borderColor: T.green,
  },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  termsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: T.green,
    backgroundColor: T.white,
  },
  checkboxOn: { backgroundColor: T.green },
  termsText: { flex: 1, color: T.ink, fontSize: 13, lineHeight: 18 },
  verifyCard: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 16,
    gap: 8,
    alignItems: "flex-start",
  },
  verifyTitle: { fontSize: 16, fontWeight: "800", color: T.ink },
  verifyBody: { fontSize: 13, lineHeight: 19, color: T.muted },
  verifyHint: { fontSize: 12, color: T.green, fontWeight: "700", marginTop: 4 },
  hint: { fontSize: 13, color: T.muted, marginTop: 10, lineHeight: 18 },
  previewCard: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
    gap: 4,
  },
  previewName: { fontSize: 18, fontWeight: "900", color: T.ink },
  previewMeta: { fontSize: 13, color: T.muted },
  previewDesc: { marginTop: 8, fontSize: 13, color: T.ink, lineHeight: 18 },
  navRow: { flexDirection: "row", gap: 10, marginTop: 20 },
  secondaryBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: T.green,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
  },
  secondaryText: { color: T.green, fontWeight: "800", fontSize: 14 },
  primaryBtn: {
    flex: 1.4,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: T.green,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  primaryText: { color: T.white, fontWeight: "800", fontSize: 14 },
  err: { color: "#b91c1c", marginTop: 12 },
});
