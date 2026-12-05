import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { createServicesBusiness, updateMyServicesBusiness } from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const TYPES = [
  { id: "services_studio", labelKey: "services_catServicesStudio" },
  { id: "barbershop", labelKey: "services_catBarbershop" },
  { id: "independent_beauty", labelKey: "services_catIndependent" },
  { id: "independent_barber", labelKey: "services_catIndependentBarber" },
  { id: "mobile_beauty", labelKey: "services_catMobileServices" },
  { id: "mobile_barber", labelKey: "services_catMobileBarber" },
] as const;

export default function ServicesOnboardingScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [businessType, setBusinessType] = useState("services_studio");
  const [categorySlugs, setCategorySlugs] = useState<string[]>(["plumbing"]);
  const [homeService, setHomeService] = useState(false);
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState(user?.country || "Haiti");
  const [phone, setPhone] = useState("");
  const [logoUrls, setLogoUrls] = useState<string[]>([]);
  const [coverUrls, setCoverUrls] = useState<string[]>([]);
  const [terms, setTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleCategory(slug: string) {
    setCategorySlugs((prev) => {
      if (prev.includes(slug)) {
        if (prev.length <= 1) return prev;
        return prev.filter((s) => s !== slug);
      }
      return [...prev, slug].slice(0, 12);
    });
    if (slug === "mobile-beauty") setHomeService(true);
  }

  async function submit() {
    if (!token) return;
    setError(null);
    if (name.trim().length < 2 || !city.trim() || !country.trim()) {
      setError(t("services_onboardingRequired"));
      return;
    }
    if (!categorySlugs.length) {
      setError(t("services_categoriesRequired") || "Select at least one category.");
      return;
    }
    if (!terms) {
      setError(t("services_termsRequired"));
      return;
    }
    setSubmitting(true);
    try {
      const offersMobile = homeService || categorySlugs.includes("mobile-beauty") || businessType.startsWith("mobile_");
      const created = await createServicesBusiness(
        {
          name: name.trim(),
          businessType,
          description: description.trim(),
          city: city.trim(),
          country: country.trim(),
          phone: phone.trim() || undefined,
          logoUrl: logoUrls[0] || undefined,
          coverUrl: coverUrls[0] || undefined,
          categorySlugs,
          homeServiceAvailable: offersMobile,
          serviceLocationMode: offersMobile ? "both" : "at_business",
          termsAccepted: true,
          onboardingStep: 1,
        },
        { token },
      );
      if (phone.trim() || logoUrls[0] || coverUrls[0] || categorySlugs.length) {
        await updateMyServicesBusiness(
          created.id,
          {
            phone: phone.trim() || undefined,
            logoUrl: logoUrls[0] || undefined,
            coverUrl: coverUrls[0] || undefined,
            categorySlugs,
            homeServiceAvailable: offersMobile,
            serviceLocationMode: offersMobile ? "both" : "at_business",
          },
          { token },
        ).catch(() => undefined);
      }
      // Identity verification is mandatory before activation — reuse Market KYC when available.
      router.replace("/services/verification" as any);
    } catch (e: any) {
      setError(e?.message || t("services_onboardingFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ServicesShell title={t("services_onboardingTitle")} subtitle={t("services_onboardingSubtitle")} scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        <Text style={styles.note}>{t("services_freeLaunchNote")}</Text>

        <Text style={styles.label}>{t("services_businessName")}</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder={t("services_businessName")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("services_businessType")}</Text>
        <View style={styles.wrap}>
          {TYPES.map((type) => {
            const active = businessType === type.id;
            return (
              <Pressable testID="auto-onboarding-651921ac"
                key={type.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setBusinessType(type.id);
                  if (type.id.startsWith("mobile_")) setHomeService(true);
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(type.labelKey)}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>{t("services_categoriesSelect") || "Categories (select all that apply)"}</Text>
        <View style={styles.wrap}>
          {SERVICES_PRIMARY_CATEGORIES.map((cat) => {
            const active = categorySlugs.includes(cat.slug);
            return (
              <Pressable testID="auto-onboarding-ce5ea20d"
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

        <Pressable testID="auto-onboarding-015bed68" style={styles.termsRow} onPress={() => setHomeService((v) => !v)}>
          <View style={[styles.checkbox, homeService && styles.checkboxOn]} />
          <Text style={styles.termsText}>
            {t("services_offerMobile") || "Also offer mobile / home service delivery"}
          </Text>
        </Pressable>

        <Text style={styles.label}>{t("services_description")}</Text>
        <TextInput
          style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder={t("services_description")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("services_city")}</Text>
        <TextInput
          style={styles.input}
          value={city}
          onChangeText={setCity}
          placeholder={t("services_city")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("services_country")}</Text>
        <TextInput
          style={styles.input}
          value={country}
          onChangeText={setCountry}
          placeholder={t("services_country")}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("services_phone")}</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="+509…"
          placeholderTextColor={T.muted}
          keyboardType="phone-pad"
        />

        <NativePhotoField
          token={token}
          value={logoUrls}
          onChange={setLogoUrls}
          max={1}
          allowsEditing
          aspect={[1, 1]}
          label={t("services_logo") || "Studio / barbershop logo"}
          testID="services-onboarding-logo"
        />
        <NativePhotoField
          token={token}
          value={coverUrls}
          onChange={setCoverUrls}
          max={1}
          allowsEditing
          aspect={[16, 9]}
          label={t("services_cover") || "Cover photo"}
          testID="services-onboarding-cover"
        />

        <Pressable testID="auto-onboarding-ba3c576d" style={styles.termsRow} onPress={() => setTerms((v) => !v)}>
          <View style={[styles.checkbox, terms && styles.checkboxOn]} />
          <Text style={styles.termsText}>{t("services_acceptTerms")}</Text>
        </Pressable>

        {error ? <Text style={styles.err}>{error}</Text> : null}

        <Pressable testID="auto-onboarding-18b49b1a"
          style={[styles.submit, submitting && { opacity: 0.6 }]}
          disabled={submitting}
          onPress={() => void submit()}
        >
          {submitting ? (
            <ActivityIndicator color={T.white} />
          ) : (
            <Text style={styles.submitText}>{t("services_createBusiness")}</Text>
          )}
        </Pressable>
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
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
  },
  checkboxOn: { backgroundColor: T.accent },
  termsText: { flex: 1, color: T.ink, fontSize: 13, lineHeight: 18 },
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
