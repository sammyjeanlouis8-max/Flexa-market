import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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
import { BEAUTY_PRIMARY_CATEGORIES } from "@/lib/beautyCategoriesCatalog";
import {
  createBeautyBusiness,
  createBeautyPortfolioItem,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";

const DRAFT_KEY = "seduire_beauty_onboarding_draft_v1";
const STUDIO_COUNTRIES = ["Haiti", "Dominican Republic", "United States"] as const;

const TYPES = [
  { id: "beauty_studio", labelKey: "beauty_catBeautyStudio" },
  { id: "barbershop", labelKey: "beauty_catBarbershop" },
  { id: "independent_beauty", labelKey: "beauty_catIndependent" },
  { id: "independent_barber", labelKey: "beauty_catIndependentBarber" },
  { id: "mobile_beauty", labelKey: "beauty_catMobileBeauty" },
  { id: "mobile_barber", labelKey: "beauty_catMobileBarber" },
] as const;

type Draft = {
  name: string;
  businessType: string;
  categorySlugs: string[];
  homeService: boolean;
  description: string;
  city: string;
  region: string;
  street: string;
  country: string;
  email: string;
  phone: string;
  professionalName: string;
  logoUrls: string[];
  coverUrls: string[];
  galleryUrls: string[];
  latitude: string;
  longitude: string;
  terms: boolean;
};

function emptyDraft(country = ""): Draft {
  return {
    name: "",
    businessType: "beauty_studio",
    categorySlugs: ["beauty-studio"],
    homeService: false,
    description: "",
    city: "",
    region: "",
    street: "",
    country,
    email: "",
    phone: "",
    professionalName: "",
    logoUrls: [],
    coverUrls: [],
    galleryUrls: [],
    latitude: "",
    longitude: "",
    terms: false,
  };
}

export default function BeautyOnboardingScreen() {
  const { t, tx } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const { categorySlug } = useLocalSearchParams<{ categorySlug?: string }>();
  const seedSlug = String(categorySlug || "").trim();
  const defaultCountry = resolveStaffBrowseCountry({ user, marketCountry }).country || user?.country || "Haiti";

  const [draft, setDraft] = useState<Draft>(() => {
    const base = emptyDraft(defaultCountry);
    if (seedSlug) {
      return {
        ...base,
        categorySlugs: [seedSlug],
        homeService: seedSlug === "mobile-beauty",
      };
    }
    return base;
  });
  const [draftReady, setDraftReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as Partial<Draft>;
          const next = {
            ...emptyDraft(defaultCountry),
            ...parsed,
            country: parsed.country || defaultCountry,
          };
          if (seedSlug && !next.categorySlugs.includes(seedSlug)) {
            next.categorySlugs = [seedSlug, ...next.categorySlugs].slice(0, 12);
            if (seedSlug === "mobile-beauty") next.homeService = true;
          }
          setDraft(next);
        } else if (!cancelled) {
          setDraft((d) => {
            let next = d.country ? d : { ...d, country: defaultCountry };
            if (seedSlug && !next.categorySlugs.includes(seedSlug)) {
              next = {
                ...next,
                categorySlugs: [seedSlug],
                homeService: seedSlug === "mobile-beauty" ? true : next.homeService,
              };
            }
            return next;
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
    setDraft((prev) => {
      const active = prev.categorySlugs.includes(slug);
      const next = active
        ? prev.categorySlugs.filter((s) => s !== slug)
        : [...prev.categorySlugs, slug].slice(0, 12);
      return {
        ...prev,
        categorySlugs: next.length ? next : prev.categorySlugs,
        homeService: slug === "mobile-beauty" && !active ? true : prev.homeService,
      };
    });
  }

  async function useCurrentLocation() {
    setGeoBusy(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setError(t("beauty_geoDenied") || "Location permission required. Enter coordinates manually.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      patch({
        latitude: pos.coords.latitude.toFixed(6),
        longitude: pos.coords.longitude.toFixed(6),
      });
    } catch {
      setError(t("beauty_geoUnavailable") || "Could not detect location. Enter latitude and longitude.");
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
            const fresh = emptyDraft(defaultCountry);
            setDraft(seedSlug ? { ...fresh, categorySlugs: [seedSlug], homeService: seedSlug === "mobile-beauty" } : fresh);
            setError(null);
            void AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
          },
        },
      ],
    );
  }

  async function submit() {
    if (submitLock.current) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    setError(null);
    if (draft.name.trim().length < 2 || !draft.city.trim() || !draft.country.trim()) {
      setError(tx("beauty_onboardingRequired", "Business name (min 2 chars), city, and country are required."));
      return;
    }
    if (!draft.categorySlugs.length) {
      setError(tx("beauty_categoriesRequired", "Select at least one category."));
      return;
    }
    const emailTrim = draft.email.trim();
    if (emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      setError(tx("beauty_invalidEmail", "Please enter a valid email address."));
      return;
    }
    const phoneDigits = draft.phone.replace(/[^\d]/g, "");
    if (draft.phone.trim() && phoneDigits.length < 7) {
      setError(tx("beauty_invalidPhone", "Please enter a valid phone number (at least 7 digits)."));
      return;
    }
    if (!draft.terms) {
      setError(tx("beauty_termsRequired", "Please accept the terms to continue."));
      return;
    }
    const lat = draft.latitude.trim() ? Number(draft.latitude) : null;
    const lng = draft.longitude.trim() ? Number(draft.longitude) : null;
    if (draft.latitude.trim() && (!Number.isFinite(lat) || (lat as number) < -90 || (lat as number) > 90)) {
      setError(tx("beauty_invalidLatitude", "Invalid latitude (-90 to 90)."));
      return;
    }
    if (draft.longitude.trim() && (!Number.isFinite(lng) || (lng as number) < -180 || (lng as number) > 180)) {
      setError(tx("beauty_invalidLongitude", "Invalid longitude (-180 to 180)."));
      return;
    }

    submitLock.current = true;
    setSubmitting(true);
    try {
      const offersMobile =
        draft.homeService
        || draft.categorySlugs.includes("mobile-beauty")
        || draft.businessType.startsWith("mobile_");
      const currency = defaultCurrencyForCountry(draft.country.trim());
      const created = await createBeautyBusiness(
        {
          name: draft.name.trim(),
          businessType: draft.businessType,
          description: draft.description.trim(),
          city: draft.city.trim(),
          region: draft.region.trim() || undefined,
          streetAddress: draft.street.trim() || undefined,
          country: draft.country.trim(),
          currency,
          email: emailTrim || undefined,
          phone: draft.phone.trim() || undefined,
          logoUrl: draft.logoUrls[0] || undefined,
          coverUrl: draft.coverUrls[0] || undefined,
          latitude: lat,
          longitude: lng,
          categorySlugs: draft.categorySlugs,
          homeServiceAvailable: offersMobile,
          serviceLocationMode: offersMobile ? "both" : "at_business",
          termsAccepted: true,
          onboardingStep: 1,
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

      await AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
      router.replace({ pathname: "/beauty/center", params: { businessId: String(created.id) } } as any);
    } catch (e: any) {
      setError(e?.message || tx("beauty_onboardingFailed", "Could not create studio."));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <BeautyShell title={t("beauty_onboardingTitle")} subtitle={t("beauty_onboardingSubtitle")} scroll={false}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 36 }}>
        <View style={styles.noteRow}>
          <Text style={[styles.note, { flex: 1, marginBottom: 0 }]}>{t("beauty_freeLaunchNote")}</Text>
          {draft.name || draft.city || draft.description || draft.logoUrls.length > 0 ? (
            <Pressable
              testID="beauty-onboarding-reset-draft"
              style={styles.resetBtn}
              onPress={resetDraft}
              accessibilityRole="button"
            >
              <Feather name="rotate-ccw" size={14} color={T.accent} />
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.privacy}>
          {tx(
            "beauty_privacyNotice",
            "Your private residential address stays confidential. Only the public studio address and GPS you choose to share are shown to customers.",
          )}
        </Text>

        <Text style={styles.label}>{t("beauty_businessName")}</Text>
        <TextInput
          style={styles.input}
          value={draft.name}
          onChangeText={(name) => patch({ name })}
          placeholder={t("beauty_businessName")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("beauty_businessType")}</Text>
        <View style={styles.wrap}>
          {TYPES.map((type) => {
            const active = draft.businessType === type.id;
            return (
              <Pressable
                key={type.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  patch({
                    businessType: type.id,
                    homeService: type.id.startsWith("mobile_") ? true : draft.homeService,
                  });
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(type.labelKey)}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>{t("beauty_categoriesSelect") || "Categories (select all that apply)"}</Text>
        <View style={styles.wrap}>
          {BEAUTY_PRIMARY_CATEGORIES.map((cat) => {
            const active = draft.categorySlugs.includes(cat.slug);
            return (
              <Pressable
                key={cat.slug}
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

        <Pressable style={styles.termsRow} onPress={() => patch({ homeService: !draft.homeService })} accessibilityRole="checkbox" accessibilityState={{ checked: draft.homeService }}>
          <View style={[styles.checkbox, draft.homeService && styles.checkboxOn]}>
            {draft.homeService ? <Feather name="check" size={13} color={T.white} /> : null}
          </View>
          <Text style={styles.termsText}>
            {tx("beauty_offerMobile", "Also offer mobile / home service delivery")}
          </Text>
        </Pressable>

        <Text style={styles.label}>{t("beauty_description")}</Text>
        <TextInput
          style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
          value={draft.description}
          onChangeText={(description) => patch({ description })}
          multiline
          placeholder={t("beauty_description")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("beauty_city")}</Text>
        <TextInput
          style={styles.input}
          value={draft.city}
          onChangeText={(city) => patch({ city })}
          placeholder={t("beauty_city")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("beauty_region") || "State / department"}</Text>
        <TextInput
          style={styles.input}
          value={draft.region}
          onChangeText={(region) => patch({ region })}
          placeholder={t("beauty_region") || "State / department"}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("beauty_streetAddress") || "Street address"}</Text>
        <TextInput
          style={styles.input}
          value={draft.street}
          onChangeText={(street) => patch({ street })}
          placeholder={t("beauty_streetAddress") || "Street address"}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("beauty_country")} *</Text>
        <View style={[styles.wrap, { marginBottom: 8 }]}>
          {STUDIO_COUNTRIES.map((c) => {
            const active = draft.country.trim().toLowerCase() === c.toLowerCase();
            return (
              <Pressable
                key={c}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => patch({ country: c })}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {COUNTRY_FLAGS[c] ? `${COUNTRY_FLAGS[c]} ` : ""}
                  {c}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          style={styles.input}
          value={draft.country}
          onChangeText={(country) => patch({ country })}
          placeholder={t("beauty_country")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("beauty_email") || "Email"}</Text>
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
          placeholder="+1…"
          placeholderTextColor={T.muted}
          keyboardType="phone-pad"
        />

        <Text style={styles.label}>{t("beauty_professionalName") || "Professional name (optional)"}</Text>
        <TextInput
          style={styles.input}
          value={draft.professionalName}
          onChangeText={(professionalName) => patch({ professionalName })}
          placeholder={t("beauty_professionalName") || "Lead stylist / barber"}
          placeholderTextColor={T.muted}
        />

        <Pressable
          style={[styles.secondaryBtn, geoBusy && { opacity: 0.6 }]}
          disabled={geoBusy}
          onPress={() => void useCurrentLocation()}
          testID="beauty-onboarding-use-location"
        >
          <Text style={styles.secondaryBtnText}>
            {geoBusy
              ? t("common_loading") || "Loading…"
              : t("beauty_useCurrentLocation") || "Use current location"}
          </Text>
        </Pressable>

        <Text style={styles.label}>{t("beauty_latitude") || "Latitude"}</Text>
        <TextInput
          style={styles.input}
          value={draft.latitude}
          onChangeText={(latitude) => patch({ latitude })}
          placeholder="e.g. 40.712800"
          placeholderTextColor={T.muted}
          keyboardType="decimal-pad"
        />
        <Text style={styles.label}>{t("beauty_longitude") || "Longitude"}</Text>
        <TextInput
          style={styles.input}
          value={draft.longitude}
          onChangeText={(longitude) => patch({ longitude })}
          placeholder="e.g. -74.006000"
          placeholderTextColor={T.muted}
          keyboardType="decimal-pad"
        />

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
          label={t("beauty_gallery") || "Gallery / portfolio photos"}
          testID="beauty-onboarding-gallery"
        />

        <Pressable style={styles.termsRow} onPress={() => patch({ terms: !draft.terms })} accessibilityRole="checkbox" accessibilityState={{ checked: draft.terms }}>
          <View style={[styles.checkbox, draft.terms && styles.checkboxOn]}>
            {draft.terms ? <Feather name="check" size={13} color={T.white} /> : null}
          </View>
          <Text style={styles.termsText}>{t("beauty_acceptTerms")}</Text>
        </Pressable>

        {error ? <Text style={styles.err}>{error}</Text> : null}

        <Pressable
          style={[styles.submit, submitting && { opacity: 0.6 }]}
          disabled={submitting}
          onPress={() => void submit()}
        >
          {submitting ? (
            <ActivityIndicator color={T.white} />
          ) : (
            <Text style={styles.submitText}>{t("beauty_createBusiness")}</Text>
          )}
        </Pressable>
      </ScrollView>
      </KeyboardAvoidingView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  noteRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 12 },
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
  label: { fontWeight: "800", color: T.ink, fontSize: 13, marginTop: 12, marginBottom: 8 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  termsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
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
  secondaryBtn: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtnText: { color: T.accent, fontWeight: "800", fontSize: 13 },
  submit: {
    marginTop: 20,
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  submitText: { color: T.white, fontWeight: "800", fontSize: 15 },
  err: { color: "#b91c1c", marginTop: 12 },
});
