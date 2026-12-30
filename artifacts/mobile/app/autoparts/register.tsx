/**
 * Flexa Auto Parts — premium 5-step seller registration wizard (OTA-ready).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { CITIES_BY_COUNTRY, SUPPORTED_COUNTRIES } from "@/lib/countries";
import {
  fetchAutopartsLaunch,
  fetchMyAutopartsStores,
  registerAutopartsStore,
  resolveAutopartsStoreAddress,
  searchAutopartsStoreAddresses,
  submitMyAutopartsStore,
  updateMyAutopartsStore,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_BUSINESS_TYPES,
  AUTOPARTS_PARTS_CONDITIONS,
  AUTOPARTS_SPECIALTIES,
  AUTOPARTS_VEHICLE_BRANDS,
  AUTOPARTS_VEHICLE_TYPES,
  type AutopartsBusinessTypeId,
} from "@/lib/autopartsSellerCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { COUNTRY_TO_ISO, getPhoneCountry, PHONE_COUNTRIES } from "@/lib/phoneCountries";
import { fetchSellerVerificationStatus } from "@/lib/sellerVerificationApi";
import { useScreenText } from "@/hooks/useScreenText";

export const DRAFT_KEY = "flexa_autoparts_store_registration_draft_v2";
const TOTAL_STEPS = 5;

type Draft = {
  step: number;
  storeId: number | null;
  name: string;
  businessType: AutopartsBusinessTypeId;
  description: string;
  logoUrls: string[];
  coverUrls: string[];
  galleryUrls: string[];
  phoneDialIso: string;
  phoneLocal: string;
  whatsappLocal: string;
  email: string;
  country: string;
  region: string;
  city: string;
  streetAddress: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  hoursText: string;
  offersPickup: boolean;
  offersDelivery: boolean;
  specialties: string[];
  vehicleBrands: string[];
  vehicleTypes: string[];
  partsConditions: string[];
  brandQuery: string;
  specialtyQuery: string;
  licenseKeys: string[];
  privacyConsent: boolean;
  termsAccepted: boolean;
};

function emptyDraft(country = ""): Draft {
  const iso = COUNTRY_TO_ISO[country] || "HT";
  return {
    step: 1,
    storeId: null,
    name: "",
    businessType: "parts_shop",
    description: "",
    logoUrls: [],
    coverUrls: [],
    galleryUrls: [],
    phoneDialIso: iso,
    phoneLocal: "",
    whatsappLocal: "",
    email: "",
    country: country || "",
    region: "",
    city: "",
    streetAddress: "",
    postalCode: "",
    latitude: "",
    longitude: "",
    hoursText: "Mon–Sat 8:00–18:00",
    offersPickup: true,
    offersDelivery: false,
    specialties: [],
    vehicleBrands: [],
    vehicleTypes: [],
    partsConditions: ["new"],
    brandQuery: "",
    specialtyQuery: "",
    licenseKeys: [],
    privacyConsent: false,
    termsAccepted: false,
  };
}

function dialFor(iso: string) {
  return getPhoneCountry(iso)?.dialCode || "+509";
}

function fullPhone(iso: string, local: string) {
  const digits = local.replace(/[^\d]/g, "");
  if (!digits) return "";
  return `${dialFor(iso)}${digits}`;
}

function emailOk(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export default function AutopartsRegisterScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();

  const [draft, setDraft] = useState<Draft>(() => emptyDraft(user?.country || ""));
  const [draftReady, setDraftReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [logoUnfinished, setLogoUnfinished] = useState(false);
  const [coverUnfinished, setCoverUnfinished] = useState(false);
  const [galleryUnfinished, setGalleryUnfinished] = useState(false);
  const brandingUnfinished = logoUnfinished || coverUnfinished || galleryUnfinished;
  const [error, setError] = useState<string | null>(null);
  const [subNote, setSubNote] = useState<string | null>(null);
  const [identityStatus, setIdentityStatus] = useState<string>("unverified");
  const [addressSuggestions, setAddressSuggestions] = useState<Array<{ id: string; label: string; country: string }>>([]);

  async function suggestStoreAddress(query: string) {
    const country = String(user?.country || draft.country || "").trim();
    if (!token || !country || query.trim().length < 3) {
      setAddressSuggestions([]);
      return;
    }
    const results = await searchAutopartsStoreAddresses(query.trim(), country, { token });
    setAddressSuggestions(results.filter((item) => item.country === country).slice(0, 5));
  }

  async function applyStoreAddress(id: string) {
    const country = String(user?.country || draft.country || "").trim();
    if (!token || !country) return;
    const details = await resolveAutopartsStoreAddress(id, country, { token });
    setAddressSuggestions([]);
    if (!details) return;
    patch({
      streetAddress: details.address || draft.streetAddress,
      city: details.city || draft.city,
      region: details.region || draft.region,
      postalCode: draft.postalCode || details.postalCode || "",
      latitude: details.latitude != null ? String(details.latitude) : draft.latitude,
      longitude: details.longitude != null ? String(details.longitude) : draft.longitude,
      country: country,
    });
  }

  const patch = useCallback((partial: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...partial }));
    setError(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as Partial<Draft>;
          setDraft((prev) => ({
            ...prev,
            ...parsed,
            country: parsed.country || user?.country || prev.country,
          }));
        } else if (!cancelled && user?.country) {
          setDraft((prev) => ({
            ...prev,
            country: prev.country || user.country || "",
            phoneDialIso: COUNTRY_TO_ISO[user.country || ""] || prev.phoneDialIso,
          }));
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
    if (!token) return;
    fetchAutopartsLaunch({ token })
      .then((launch) => {
        const sub = launch?.subscription;
        if (sub?.sellerSubscriptionsEnabled === false) {
          setSubNote(t("sub_freeLaunch"));
        } else if (sub?.authorizedLaunchPromotionNote) {
          setSubNote(String(sub.authorizedLaunchPromotionNote));
        } else if (sub?.freeTrialDays) {
          setSubNote(
            t("autoparts_subscriptionTrialNote")
              ?.replace("{days}", String(sub.freeTrialDays))
              ?.replace("{grace}", String(sub.paymentGraceDays || 7)) ||
              `Free trial: ${sub.freeTrialDays} days from first product publish · ${sub.paymentGraceDays || 7}-day payment grace.`,
          );
        }
      })
      .catch(() => undefined);

    fetchMyAutopartsStores({ token })
      .then((rows) => {
        const existing = rows[0];
        if (!existing) return;
        if (["submitted", "under_review", "approved"].includes(existing.status)) {
          router.replace("/autoparts/status" as any);
          return;
        }
        patch({
          storeId: existing.id,
          name: existing.name || "",
          businessType: (existing.businessType as AutopartsBusinessTypeId) || "parts_shop",
          description: existing.description || "",
          logoUrls: existing.logoUrl ? [existing.logoUrl] : [],
          coverUrls: existing.coverUrl ? [existing.coverUrl] : [],
          galleryUrls: Array.isArray(existing.photos) ? existing.photos : [],
          email: existing.email || "",
          country: existing.country || "",
          region: existing.region || "",
          city: existing.city || "",
          streetAddress: existing.streetAddress || existing.address || "",
          postalCode: existing.postalCode || "",
          latitude: existing.latitude != null ? String(existing.latitude) : "",
          longitude: existing.longitude != null ? String(existing.longitude) : "",
          offersPickup: existing.offersPickup !== false,
          offersDelivery: !!existing.offersDelivery,
          specialties: existing.specialties || [],
          vehicleBrands: existing.vehicleBrands || [],
          vehicleTypes: existing.vehicleTypes || [],
          partsConditions: existing.partsConditions?.length ? existing.partsConditions : ["new"],
          licenseKeys: existing.docsPrivateKeys || [],
          privacyConsent: !!existing.privacyConsentAt,
          termsAccepted: !!existing.termsAcceptedAt,
          step: Math.min(5, Math.max(1, existing.onboardingStep || 1)),
        });
      })
      .catch(() => undefined);

    fetchSellerVerificationStatus(token, "autoparts")
      .then((data) => {
        if (data?.badges?.identityVerified || data?.priorIdentity?.canReuse || data?.marketKyc?.canReuse) {
          setIdentityStatus("verified");
          return;
        }
        const fromProfile =
          typeof data?.profile?.identityStatus === "string"
            ? data.profile.identityStatus
            : null;
        setIdentityStatus(fromProfile || "unverified");
      })
      .catch(() => undefined);
  }, [token, t, router, patch]);

  const cities = useMemo(() => CITIES_BY_COUNTRY[draft.country] || [], [draft.country]);

  const filteredSpecialties = useMemo(() => {
    const q = draft.specialtyQuery.trim().toLowerCase();
    if (!q) return AUTOPARTS_SPECIALTIES;
    return AUTOPARTS_SPECIALTIES.filter((s) => {
      const label = (t(s.labelKey) || s.slug).toLowerCase();
      return label.includes(q) || s.slug.includes(q);
    });
  }, [draft.specialtyQuery, t]);

  const filteredBrands = useMemo(() => {
    const q = draft.brandQuery.trim().toLowerCase();
    if (!q) return AUTOPARTS_VEHICLE_BRANDS;
    return AUTOPARTS_VEHICLE_BRANDS.filter((b) => b.toLowerCase().includes(q));
  }, [draft.brandQuery]);

  function toggleList(key: keyof Draft, slug: string, max = 16) {
    setDraft((prev) => {
      const arr = Array.isArray(prev[key]) ? ([...(prev[key] as string[])] as string[]) : [];
      const has = arr.includes(slug);
      const next = has ? arr.filter((x) => x !== slug) : [...arr, slug].slice(0, max);
      return { ...prev, [key]: next };
    });
    setError(null);
  }

  function validateStep(step: number): string | null {
    if (step === 1) {
      if (brandingUnfinished) return t("autoparts_finishPhotoUploads") || "Finish uploading photos, or remove failed photos before continuing.";
      if (draft.name.trim().length < 2) return t("autoparts_errStoreName") || "Enter your store name.";
      if (!draft.businessType) return t("autoparts_errBusinessType") || "Select a business type.";
      if (!draft.phoneLocal.trim()) return t("autoparts_errPhone") || "Enter a business phone number.";
      if (!emailOk(draft.email)) return t("autoparts_errEmail") || "Enter a valid business email.";
    }
    if (step === 2) {
      if (!draft.country.trim()) return t("autoparts_errCountry") || "Select a country.";
      if (!draft.city.trim()) return t("autoparts_errCity") || "Enter a city.";
      if (!draft.streetAddress.trim()) return t("autoparts_errAddress") || "Enter a street address.";
    }
    if (step === 3) {
      if (!draft.specialties.length) {
        return t("autoparts_errSpecialties") || "Select at least one specialty.";
      }
      if (!draft.partsConditions.length) {
        return t("autoparts_errConditions") || "Select at least one parts condition.";
      }
    }
    if (step === 4) {
      if (!draft.privacyConsent) {
        return t("autoparts_errPrivacy") || "Privacy consent is required.";
      }
    }
    if (step === 5) {
      if (!draft.termsAccepted) {
        return t("autoparts_errTerms") || "Accept seller policies to submit.";
      }
      if (!draft.privacyConsent) {
        return t("autoparts_errPrivacy") || "Privacy consent is required.";
      }
    }
    return null;
  }

  function payloadFromDraft(onboardingStep: number) {
    return {
      name: draft.name.trim(),
      businessType: draft.businessType,
      description: draft.description.trim(),
      phone: fullPhone(draft.phoneDialIso, draft.phoneLocal),
      whatsapp: draft.whatsappLocal.trim()
        ? fullPhone(draft.phoneDialIso, draft.whatsappLocal)
        : undefined,
      email: draft.email.trim(),
      country: String(user?.country || draft.country).trim(),
      region: draft.region.trim() || undefined,
      city: draft.city.trim(),
      streetAddress: draft.streetAddress.trim(),
      postalCode: draft.postalCode.trim() || undefined,
      latitude: draft.latitude ? Number(draft.latitude) : undefined,
      longitude: draft.longitude ? Number(draft.longitude) : undefined,
      logoUrl: draft.logoUrls[0] || null,
      coverUrl: draft.coverUrls[0] || null,
      photos: draft.galleryUrls,
      hours: { note: draft.hoursText.trim() },
      offersPickup: draft.offersPickup,
      offersDelivery: draft.offersDelivery,
      specialties: draft.specialties,
      vehicleBrands: draft.vehicleBrands,
      vehicleTypes: draft.vehicleTypes,
      partsConditions: draft.partsConditions,
      docsPrivateKeys: draft.licenseKeys,
      onboardingStep,
      privacyConsent: draft.privacyConsent,
      termsAccepted: draft.termsAccepted,
    };
  }

  async function persistDraft(onboardingStep: number) {
    if (!token) throw new Error(t("common_loginRequired") || "Sign in required");
    const body = payloadFromDraft(onboardingStep);
    if (draft.storeId) {
      return updateMyAutopartsStore(body, { token });
    }
    try {
      return await registerAutopartsStore(body, { token });
    } catch (e: any) {
      // Resume incomplete registration if server already has a draft.
      if (String(e?.message || "").toLowerCase().includes("already")) {
        const rows = await fetchMyAutopartsStores({ token });
        const existing = rows[0];
        if (existing?.id) {
          patch({ storeId: existing.id });
          return updateMyAutopartsStore(body, { token });
        }
      }
      throw e;
    }
  }

  async function useCurrentLocation() {
    setLocBusy(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError(t("autoparts_locationDenied") || "Location permission denied.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      patch({
        latitude: String(pos.coords.latitude),
        longitude: String(pos.coords.longitude),
      });
    } catch {
      setError(t("autoparts_locationFailed") || "Could not detect GPS location.");
    } finally {
      setLocBusy(false);
    }
  }

  async function goNext() {
    const err = validateStep(draft.step);
    if (err) {
      setError(err);
      return;
    }
    if (draft.step >= 2 && draft.step < TOTAL_STEPS) {
      setBusy(true);
      try {
        const saved = await persistDraft(draft.step + 1);
        patch({ storeId: saved.id, step: draft.step + 1 });
      } catch (e: any) {
        setError(e?.message || t("autoparts_saveFailed") || "Could not save draft.");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (draft.step < TOTAL_STEPS) patch({ step: draft.step + 1 });
  }

  function goBack() {
    if (draft.step > 1) patch({ step: draft.step - 1 });
    else router.back();
  }

  async function submit() {
    const err = validateStep(5);
    if (err) {
      setError(err);
      return;
    }
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await persistDraft(5);
      await submitMyAutopartsStore(saved.id, { token });
      await AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
      router.replace("/autoparts/status" as any);
    } catch (e: any) {
      setError(e?.message || t("autoparts_submitFailed") || "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  const stepTitles = [
    t("autoparts_stepStoreInfo") || "Store information",
    t("autoparts_stepLocation") || "Store location",
    t("autoparts_stepSpecialization") || "Automotive specialization",
    t("autoparts_stepVerification") || "Seller verification",
    t("autoparts_stepReview") || "Review and submit",
  ];

  if (!draftReady) {
    return (
      <AutopartsShell
        title={t("autoparts_registerCta") || "Register your Autoparts store"}
        scroll={false}
        hideTabs
        hideCartActions
      >
        <ActivityIndicator color={T.green} style={{ marginTop: 40 }} />
      </AutopartsShell>
    );
  }

  return (
    <AutopartsShell
      title={t("autoparts_registerCta") || "Register your Autoparts store"}
      subtitle={t("autoparts_registerSubtitle") || "Professional seller onboarding"}
      scroll={false}
      hideTabs
      hideCartActions
      progress={{ step: draft.step, total: TOTAL_STEPS }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.stepHeading}>{stepTitles[draft.step - 1]}</Text>
          {subNote ? <Text style={styles.note}>{subNote}</Text> : null}

          {draft.step === 1 ? (
            <View>
              <Text style={styles.label}>
                {t("autoparts_storeName") || "Store name"} <Text style={styles.req}>*</Text>
              </Text>
              <Text style={styles.hint}>{t("autoparts_storeNameHint") || "Public name buyers will see."}</Text>
              <TextInput
                style={styles.input}
                value={draft.name}
                onChangeText={(name) => patch({ name })}
                placeholder={t("autoparts_storeName") || "Store name"}
                placeholderTextColor={T.muted}
                testID="autoparts-register-name"
              />

              <Text style={styles.label}>
                {t("autoparts_businessType") || "Business type"} <Text style={styles.req}>*</Text>
              </Text>
              <View style={styles.wrap}>
                {AUTOPARTS_BUSINESS_TYPES.map((type) => {
                  const active = draft.businessType === type.id;
                  return (
                    <Pressable
                      key={type.id}
                      testID={`autoparts-biz-${type.id}`}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => patch({ businessType: type.id })}
                    >
                      <Feather name={type.icon} size={14} color={active ? T.white : T.green} />
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(type.labelKey) || type.id}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <NativePhotoField
                token={token}
                value={draft.logoUrls}
                onChange={(logoUrls) => patch({ logoUrls })}
                onUnfinishedChange={setLogoUnfinished}
                galleryOnly
                max={1}
                allowsEditing={false}
                aspect={[1, 1]}
                variant="circle"
                label={t("autoparts_storeLogo") || "Store logo"}
                testID="autoparts-register-logo"
              />
              <NativePhotoField
                token={token}
                value={draft.coverUrls}
                onChange={(coverUrls) => patch({ coverUrls })}
                onUnfinishedChange={setCoverUnfinished}
                galleryOnly
                max={1}
                allowsEditing={false}
                aspect={[16, 9]}
                variant="wide"
                label={t("autoparts_coverPhoto") || "Store cover photo"}
                testID="autoparts-register-cover"
              />
              <NativePhotoField
                token={token}
                value={draft.galleryUrls}
                onChange={(galleryUrls) => patch({ galleryUrls })}
                onUnfinishedChange={setGalleryUnfinished}
                galleryOnly
                max={8}
                label={t("autoparts_storeGallery") || "Store gallery"}
                testID="autoparts-register-gallery"
              />

              <Text style={styles.label}>{t("autoparts_description") || "Business description"}</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                value={draft.description}
                onChangeText={(description) => patch({ description })}
                multiline
                placeholder={t("autoparts_descriptionHint") || "What parts and services do you offer?"}
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>
                {t("autoparts_businessPhone") || "Business phone"} <Text style={styles.req}>*</Text>
              </Text>
              <View style={styles.phoneRow}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dialScroll}>
                  {PHONE_COUNTRIES.map((c) => {
                    const active = draft.phoneDialIso === c.iso;
                    return (
                      <Pressable
                        key={c.iso}
                        style={[styles.dialChip, active && styles.chipActive]}
                        onPress={() => patch({ phoneDialIso: c.iso })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {c.flag} {c.dialCode}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
              <TextInput
                style={styles.input}
                value={draft.phoneLocal}
                onChangeText={(phoneLocal) => patch({ phoneLocal })}
                keyboardType="phone-pad"
                placeholder={getPhoneCountry(draft.phoneDialIso)?.example || tr("Phone")}
                placeholderTextColor={T.muted}
                testID="autoparts-register-phone"
              />

              <Text style={styles.label}>
                {t("autoparts_whatsappOptional") || "WhatsApp number"}{" "}
                <Text style={styles.opt}>({t("common_optional") || "optional"})</Text>
              </Text>
              <TextInput
                style={styles.input}
                value={draft.whatsappLocal}
                onChangeText={(whatsappLocal) => patch({ whatsappLocal })}
                keyboardType="phone-pad"
                placeholder={t("autoparts_whatsappOptional") || "WhatsApp"}
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>
                {t("autoparts_businessEmail") || "Business email"} <Text style={styles.req}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                value={draft.email}
                onChangeText={(email) => patch({ email })}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="store@example.com"
                placeholderTextColor={T.muted}
                testID="autoparts-register-email"
              />
            </View>
          ) : null}

          {draft.step === 2 ? (
            <View>
              <Text style={styles.label}>
                {t("autoparts_country") || "Country"} <Text style={styles.req}>*</Text>
              </Text>
              <Text style={styles.hint}>
                {t("autoparts_countryHint") || "Uses marketplace country visibility rules — not hardcoded."}
              </Text>
              <View style={styles.wrap}>
                <View style={[styles.chip, styles.chipActive]}>
                  <Text style={[styles.chipText, styles.chipTextActive]}>
                    {user?.country || draft.country || "—"}
                  </Text>
                </View>
              </View>

              <Text style={styles.label}>{t("autoparts_region") || "State / department"}</Text>
              <TextInput
                style={styles.input}
                value={draft.region}
                onChangeText={(region) => patch({ region })}
                placeholder={t("autoparts_region") || "State / department"}
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>
                {t("autoparts_city") || "City / commune"} <Text style={styles.req}>*</Text>
              </Text>
              {cities.length ? (
                <View style={styles.wrap}>
                  {cities.map((c) => {
                    const active = draft.city === c;
                    return (
                      <Pressable
                        key={c}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => patch({ city: c })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{c}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              <TextInput
                style={styles.input}
                value={draft.city}
                onChangeText={(city) => patch({ city })}
                placeholder={t("autoparts_city") || "City"}
                placeholderTextColor={T.muted}
                testID="autoparts-register-city"
              />

              <Text style={styles.label}>
                {t("autoparts_streetAddress") || "Street address"} <Text style={styles.req}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                value={draft.streetAddress}
                onChangeText={(streetAddress) => {
                  patch({ streetAddress });
                  void suggestStoreAddress(streetAddress);
                }}
                placeholder={t("autoparts_streetAddress") || "Street address"}
                placeholderTextColor={T.muted}
              />
              {addressSuggestions.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.chip}
                  onPress={() => void applyStoreAddress(item.id)}
                >
                  <Text style={styles.chipText}>{item.label}</Text>
                </Pressable>
              ))}

              <Text style={styles.label}>{t("autoparts_postalCode") || "Postal code"}</Text>
              <TextInput
                style={styles.input}
                value={draft.postalCode}
                onChangeText={(postalCode) => patch({ postalCode })}
                placeholder={t("autoparts_postalCode") || "Postal code"}
                placeholderTextColor={T.muted}
              />

              <Pressable
                testID="autoparts-use-current-location"
                style={styles.locBtn}
                onPress={() => void useCurrentLocation()}
                disabled={locBusy}
              >
                <Feather name="map-pin" size={16} color={T.white} />
                <Text style={styles.locBtnText}>
                  {locBusy
                    ? "…"
                    : t("autoparts_useCurrentLocation") || "Use current GPS location"}
                </Text>
              </Pressable>
              <Text style={styles.hint}>
                {t("autoparts_mapPinHint") || "Confirm or correct coordinates manually below."}
              </Text>
              <View style={styles.row2}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={draft.latitude}
                  onChangeText={(latitude) => patch({ latitude })}
                  placeholder={tr("Latitude")}
                  placeholderTextColor={T.muted}
                  keyboardType="decimal-pad"
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={draft.longitude}
                  onChangeText={(longitude) => patch({ longitude })}
                  placeholder={tr("Longitude")}
                  placeholderTextColor={T.muted}
                  keyboardType="decimal-pad"
                />
              </View>

              <Text style={styles.label}>{t("autoparts_businessHours") || "Business opening hours"}</Text>
              <TextInput
                style={styles.input}
                value={draft.hoursText}
                onChangeText={(hoursText) => patch({ hoursText })}
                placeholder="Mon–Sat 8:00–18:00"
                placeholderTextColor={T.muted}
              />

              <Text style={styles.label}>{t("autoparts_fulfillment") || "Pickup & delivery"}</Text>
              <View style={styles.wrap}>
                <Pressable
                  style={[styles.chip, draft.offersPickup && styles.chipActive]}
                  onPress={() => patch({ offersPickup: !draft.offersPickup })}
                >
                  <Text style={[styles.chipText, draft.offersPickup && styles.chipTextActive]}>
                    {t("autoparts_offersPickup") || "Pickup available"}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.chip, draft.offersDelivery && styles.chipActive]}
                  onPress={() => patch({ offersDelivery: !draft.offersDelivery })}
                >
                  <Text style={[styles.chipText, draft.offersDelivery && styles.chipTextActive]}>
                    {t("autoparts_offersDelivery") || "Delivery available"}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {draft.step === 3 ? (
            <View>
              <Text style={styles.label}>
                {t("autoparts_specialties") || "Automotive specialties"} <Text style={styles.req}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                value={draft.specialtyQuery}
                onChangeText={(specialtyQuery) => patch({ specialtyQuery })}
                placeholder={t("autoparts_searchSpecialties") || "Search specialties"}
                placeholderTextColor={T.muted}
              />
              <View style={styles.wrap}>
                {filteredSpecialties.map((s) => {
                  const active = draft.specialties.includes(s.slug);
                  return (
                    <Pressable
                      key={s.slug}
                      testID={`autoparts-spec-${s.slug}`}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleList("specialties", s.slug, 12)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {s.icon} {t(s.labelKey) || s.slug}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>{t("autoparts_vehicleBrands") || "Supported vehicle brands"}</Text>
              <TextInput
                style={styles.input}
                value={draft.brandQuery}
                onChangeText={(brandQuery) => patch({ brandQuery })}
                placeholder={t("autoparts_searchBrands") || "Search brands"}
                placeholderTextColor={T.muted}
              />
              <View style={styles.wrap}>
                {filteredBrands.map((b) => {
                  const active = draft.vehicleBrands.includes(b);
                  return (
                    <Pressable
                      key={b}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleList("vehicleBrands", b, 40)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{b}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>{t("autoparts_vehicleTypes") || "Vehicle types"}</Text>
              <View style={styles.wrap}>
                {AUTOPARTS_VEHICLE_TYPES.map((v) => {
                  const active = draft.vehicleTypes.includes(v.slug);
                  return (
                    <Pressable
                      key={v.slug}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleList("vehicleTypes", v.slug, 12)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(v.labelKey) || v.slug}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>
                {t("autoparts_partsConditions") || "Parts conditions"} <Text style={styles.req}>*</Text>
              </Text>
              <View style={styles.wrap}>
                {AUTOPARTS_PARTS_CONDITIONS.map((c) => {
                  const active = draft.partsConditions.includes(c.slug);
                  return (
                    <Pressable
                      key={c.slug}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleList("partsConditions", c.slug, 8)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(c.labelKey) || c.slug}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {draft.step === 4 ? (
            <View>
              <View style={styles.infoCard}>
                <Feather name="shield" size={18} color={T.green} />
                <Text style={styles.infoText}>
                  {t("autoparts_verificationPrivacy") ||
                    "Identity documents stay private and are only visible to authorized verification staff — never on your public store profile."}
                </Text>
              </View>

              <Text style={styles.label}>{t("autoparts_identityStatus") || "Identity verification"}</Text>
              <Text style={styles.meta}>
                {(t("autoparts_statusLabel") || "Status") + `: ${identityStatus}`}
              </Text>
              <Pressable
                testID="autoparts-open-verification"
                style={styles.secondaryBtn}
                onPress={() => router.push("/autoparts/verification" as any)}
              >
                <Feather name="camera" size={16} color={T.green} />
                <Text style={styles.secondaryBtnText}>
                  {t("autoparts_completeIdentity") ||
                    "Complete ID + selfie verification"}
                </Text>
              </Pressable>

              <NativePhotoField
                token={token}
                value={draft.licenseKeys}
                onChange={(licenseKeys) => patch({ licenseKeys })}
                max={3}
                label={
                  t("autoparts_businessLicenseOptional") ||
                  "Commercial license / patente (optional)"
                }
                testID="autoparts-register-license"
              />

              <Pressable
                style={styles.checkRow}
                onPress={() => patch({ privacyConsent: !draft.privacyConsent })}
                testID="autoparts-privacy-consent"
              >
                <View style={[styles.check, draft.privacyConsent && styles.checkOn]}>
                  {draft.privacyConsent ? <Feather name="check" size={14} color={T.white} /> : null}
                </View>
                <Text style={styles.checkLabel}>
                  {t("autoparts_privacyConsent") ||
                    "I consent to private processing of my identity documents for seller verification."}{" "}
                  <Text style={styles.req}>*</Text>
                </Text>
              </Pressable>
            </View>
          ) : null}

          {draft.step === 5 ? (
            <View>
              <View style={styles.reviewCard}>
                {draft.coverUrls[0] ? (
                  <View style={styles.reviewCoverWrap}>
                    {/* preview via NativePhotoField history already uploaded */}
                    <Text style={styles.reviewCoverLabel}>{t("autoparts_coverPhoto") || "Cover"}</Text>
                  </View>
                ) : null}
                <Text style={styles.reviewTitle}>{draft.name || "—"}</Text>
                <Text style={styles.meta}>
                  {draft.businessType} · {fullPhone(draft.phoneDialIso, draft.phoneLocal)} · {draft.email}
                </Text>
                <Text style={styles.meta}>
                  {[draft.streetAddress, draft.city, draft.region, draft.country].filter(Boolean).join(", ")}
                </Text>
                {draft.latitude && draft.longitude ? (
                  <Text style={styles.meta}>
                    GPS {draft.latitude}, {draft.longitude}
                  </Text>
                ) : null}
                <Text style={styles.section}>{t("autoparts_specialties") || "Specialties"}</Text>
                <Text style={styles.meta}>
                  {draft.specialties.length ? draft.specialties.join(", ") : "—"}
                </Text>
                <Text style={styles.section}>{t("autoparts_vehicleBrands") || "Brands"}</Text>
                <Text style={styles.meta}>
                  {draft.vehicleBrands.length ? draft.vehicleBrands.join(", ") : "—"}
                </Text>
                <Text style={styles.section}>{t("autoparts_businessHours") || "Hours"}</Text>
                <Text style={styles.meta}>{draft.hoursText || "—"}</Text>
                <Text style={styles.section}>{t("autoparts_identityStatus") || "Verification"}</Text>
                <Text style={styles.meta}>{identityStatus}</Text>
                <View style={styles.editRow}>
                  {[1, 2, 3, 4].map((s) => (
                    <Pressable key={s} style={styles.editChip} onPress={() => patch({ step: s })}>
                      <Text style={styles.editChipText}>
                        {(t("autoparts_editStep") || "Edit step") + ` ${s}`}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <Pressable
                style={styles.checkRow}
                onPress={() => patch({ termsAccepted: !draft.termsAccepted })}
                testID="autoparts-terms-accept"
              >
                <View style={[styles.check, draft.termsAccepted && styles.checkOn]}>
                  {draft.termsAccepted ? <Feather name="check" size={14} color={T.white} /> : null}
                </View>
                <Text style={styles.checkLabel}>
                  {t("autoparts_sellerPolicies") ||
                    "I accept Flexa Auto Parts seller policies and marketplace terms."}{" "}
                  <Text style={styles.req}>*</Text>
                </Text>
              </Pressable>
            </View>
          ) : null}

          {error ? <Text style={styles.err}>{error}</Text> : null}

          <View style={styles.navRow}>
            <Pressable testID="autoparts-register-back" style={styles.backBtn} onPress={goBack}>
              <Text style={styles.backBtnText}>{t("common_back") || "Back"}</Text>
            </Pressable>
            {draft.step < TOTAL_STEPS ? (
              <Pressable
                testID="autoparts-register-continue"
                style={[styles.nextBtn, busy && { opacity: 0.7 }]}
                disabled={busy}
                onPress={() => void goNext()}
              >
                <Text style={styles.nextBtnText}>
                  {busy ? "…" : t("common_continue") || "Continue"}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                testID="autoparts-register-submit"
                style={[styles.nextBtn, busy && { opacity: 0.7 }]}
                disabled={busy}
                onPress={() => void submit()}
              >
                <Text style={styles.nextBtnText}>
                  {busy ? "…" : t("autoparts_submitRegistration") || "Submit registration"}
                </Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 36, gap: 4 },
  stepHeading: { fontSize: 18, fontWeight: "900", color: T.ink, marginBottom: 6 },
  note: {
    backgroundColor: T.blushSoft,
    color: T.green,
    fontSize: 12,
    fontWeight: "600",
    padding: 10,
    borderRadius: 12,
    marginBottom: 10,
    lineHeight: 17,
  },
  label: { fontSize: 13, fontWeight: "800", color: T.ink, marginTop: 10, marginBottom: 4 },
  hint: { fontSize: 11, color: T.muted, marginBottom: 6, lineHeight: 15 },
  req: { color: "#B91C1C" },
  opt: { color: T.muted, fontWeight: "600" },
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: T.ink,
    marginBottom: 6,
  },
  multiline: { minHeight: 88, textAlignVertical: "top" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextActive: { color: T.white },
  phoneRow: { marginBottom: 6 },
  dialScroll: { maxHeight: 42 },
  dialChip: {
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginRight: 6,
  },
  locBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 4,
    marginBottom: 6,
  },
  locBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  row2: { flexDirection: "row", gap: 8 },
  infoCard: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: T.blushSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  infoText: { flex: 1, color: T.ink, fontSize: 12, lineHeight: 17, fontWeight: "600" },
  meta: { color: T.muted, fontSize: 12, marginBottom: 4, lineHeight: 16 },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderColor: T.green,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginVertical: 8,
    backgroundColor: T.white,
  },
  secondaryBtnText: { color: T.green, fontWeight: "800", fontSize: 13, flex: 1 },
  checkRow: { flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 12 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkOn: { backgroundColor: T.green, borderColor: T.green },
  checkLabel: { flex: 1, color: T.ink, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  reviewCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 14,
  },
  reviewCoverWrap: {
    height: 72,
    borderRadius: 12,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  reviewCoverLabel: { color: T.green, fontWeight: "700", fontSize: 12 },
  reviewTitle: { fontSize: 17, fontWeight: "900", color: T.ink, marginBottom: 4 },
  section: { marginTop: 10, fontWeight: "800", color: T.ink, fontSize: 13 },
  editRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  editChip: {
    borderRadius: 999,
    backgroundColor: T.blushSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  editChipText: { color: T.green, fontWeight: "700", fontSize: 11 },
  navRow: { flexDirection: "row", gap: 10, marginTop: 18 },
  backBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: T.border,
    paddingVertical: 14,
    alignItems: "center",
    backgroundColor: T.white,
  },
  backBtnText: { color: T.ink, fontWeight: "800" },
  nextBtn: {
    flex: 1.4,
    borderRadius: 12,
    backgroundColor: T.greenSoft,
    paddingVertical: 14,
    alignItems: "center",
  },
  nextBtnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C", marginTop: 10, fontWeight: "600" },
});
