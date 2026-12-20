import { resolveBeautyPrimarySlug } from "@/lib/beautyServiceStylesCatalog";
import { validateMarketplaceCategoryForm } from "@/lib/marketplaceFormSchemas";
import { formLabel } from "@/lib/i18nLabel";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";
/**
 * Séduire Beauty — Add Model (3-step Pro Max wizard).
 * Reuses createBeautyService + NativePhotoField (Wasabi uploads).
 */
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  barbershopCategoryLabelKey,
  barbershopSubcategoryLabelKey,
} from "@/lib/barbershopCategories";
import {
  formatBeautyStyleSlugLabel,
  stylesForPrimaryCategories,
  type BeautyServiceStyleCategory,
} from "@/lib/beautyServiceStylesCatalog";
import {
  createBeautyService,
  fetchMyBeautyBusiness,
  updateBeautyService,
  type BeautyService,
} from "@/lib/beautyApi";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";

const GREEN = "#087A36";
const DARK_GREEN = "#00552D";
const BG = "#F8F8F8";
const BORDER = "#E3E6E4";
const MUTED = "#69716D";
const DARK = "#241C20";
const LIGHT_GREEN = "#E8F7ED";

const DURATIONS = [15, 20, 30, 45, 60, 90, 120];
const LOCATIONS = [
  { id: "at_business", key: "beauty_atBusiness" },
  { id: "at_customer", key: "beauty_atCustomer" },
  { id: "both", key: "beauty_locationBoth" },
] as const;
const PAY_MODES = [
  { id: "full", key: "beauty_payFull", desc: "beauty_payFullDesc" },
  { id: "deposit", key: "beauty_payDeposit", desc: "beauty_payDepositDesc" },
  { id: "pay_at_location", key: "beauty_payAtLocation", desc: "beauty_payAtLocationDesc" },
] as const;

type VariationDraft = { id: string; name: string; price: string; durationMinutes: number };

export default function BeautyCenterAddModelScreen() {
  const { t, tx, lang } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const businessId = Number(params.businessId);
  const validBusinessId = Number.isFinite(businessId) && businessId > 0;

  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const submitting = useRef(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [primarySlug,setPrimarySlug] = useState("beauty-studio");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [price, setPrice] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [customDuration, setCustomDuration] = useState("");
  const [location, setLocation] = useState<"at_business" | "at_customer" | "both">("at_business");
  const [available, setAvailable] = useState(true);
  const [paymentModes, setPaymentModes] = useState<string[]>(["full", "deposit"]);
  const [variations, setVariations] = useState<VariationDraft[]>([]);
  const [extraDetails, setExtraDetails] = useState("");
  const [businessCountry, setBusinessCountry] = useState("Haiti");
  const [currency, setCurrency] = useState("HTG");
  const [currencyLoaded, setCurrencyLoaded] = useState(false);
  const [existingServices, setExistingServices] = useState<BeautyService[]>([]);
  const [baseServiceId, setBaseServiceId] = useState<number | null>(null);
  const [styleCategories, setStyleCategories] = useState<BeautyServiceStyleCategory[]>(
    () => stylesForPrimaryCategories("beauty-studio", []),
  );

  React.useEffect(() => {
    if (!token || !validBusinessId || currencyLoaded) return;
    void fetchMyBeautyBusiness(businessId, { token })
      .then((data) => {
        const country = data.business.country || "Haiti";
        setBusinessCountry(country);
        setCurrency(data.business.currency || defaultCurrencyForCountry(country));
        setExistingServices((data.services || []).filter((s) => s.status !== "deleted"));
        const slugs = ((data.business as any)?.categories || [])
          .map((c: { slug?: string }) => c.slug)
          .filter(Boolean) as string[];
        setPrimarySlug(resolveBeautyPrimarySlug(data.business.businessType, slugs));
        setStyleCategories(stylesForPrimaryCategories(data.business.businessType, slugs));
        if (data.business.homeServiceAvailable) {
          setLocation((prev) => (prev === "at_business" ? "both" : prev));
        }
        setCurrencyLoaded(true);
      })
      .catch(() => setCurrencyLoaded(true));
  }, [token, businessId, validBusinessId, currencyLoaded]);

  function applyBaseService(svc: BeautyService) {
    setBaseServiceId(svc.id);
    if (!name.trim()) setName(svc.name || "");
    if (!price.trim() && svc.price != null) setPrice(String(svc.price));
    if (svc.durationMinutes) setDurationMinutes(svc.durationMinutes);
    if (svc.categorySlug && styleCategories.some((c) => c.id === svc.categorySlug)) {
      setCategoryId(String(svc.categorySlug));
      if (svc.subcategorySlug) setSubcategoryId(String(svc.subcategorySlug));
    }
    if (svc.serviceLocation === "at_customer" || svc.serviceLocation === "both" || svc.serviceLocation === "at_business") {
      setLocation(svc.serviceLocation);
    }
    if (svc.description && !description.trim()) setDescription(svc.description);
    setStepError(null);
  }

  const category = useMemo(
    () => styleCategories.find((c) => c.id === categoryId),
    [styleCategories, categoryId],
  );

  const customDurationParsed = customDuration.trim() ? Math.floor(Number(customDuration)) : null;
  const effectiveDuration = customDurationParsed != null ? customDurationParsed : durationMinutes;

  function togglePay(mode: string) {
    setStepError(null);
    setPaymentModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode],
    );
  }

  const validPhotos = useMemo(() => photos.filter(isHttpsImageUrl), [photos]);

  function validateStep(s: number): string | null {
    if (s === 1) {
      if (validPhotos.length === 0) {
        return tx("beauty_modelPhotoRequired", "Upload at least one photo for your model.");
      }
      if (name.trim().length < 2) {
        return tx("beauty_modelNameRequired", "Enter a model or service name (at least 2 characters).");
      }
      const checked = validateMarketplaceCategoryForm({
        module: "beauty", categorySlug: primarySlug, purpose: "publish",
        attributes: { ...attributes, description: description.trim(), serviceName: name.trim() },
      });
      const issue = checked.errors.find(({ field }) =>
        !["priceMinor", "durationMinutes", "currency", "serviceLocation"].includes(field)
      );
      if (issue) {
        const label = issue.field === "description" ? tx("common_description", "Description")
          : formLabel(t, "form." + issue.field, issue.field);
        return t("beauty_checkModel") + " · " + label;
      }
      if (!categoryId) {
        return tx("beauty_modelCategoryRequired", "Select a category.");
      }
      if (!subcategoryId) {
        return tx("beauty_modelSubcategoryRequired", "Select a subcategory.");
      }
      return null;
    }
    if (s === 2) {
      const n = Number(String(price).replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) {
        return tx("beauty_invalidPrice", "Enter a valid price greater than 0.");
      }
      if (!Number.isFinite(effectiveDuration) || effectiveDuration < 5 || effectiveDuration > 600) {
        return tx("beauty_modelDurationInvalid", "Duration must be between 5 and 600 minutes.");
      }
      for (const v of variations) {
        if (!v.name.trim()) continue;
        const vp = Number(String(v.price).replace(",", "."));
        if (!Number.isFinite(vp) || vp <= 0) {
          return tx("beauty_variationPriceInvalid", "Enter a valid price greater than 0 for each variation.");
        }
      }
      return null;
    }
    if (paymentModes.length === 0) {
      return tx("beauty_paymentModeRequired", "Select at least one accepted payment method.");
    }
    return null;
  }

  async function onContinue() {
    if (submitting.current) return;
    if (!validBusinessId) {
      router.replace("/beauty/center" as any);
      return;
    }
    const errMsg = validateStep(step);
    if (errMsg) {
      setStepError(errMsg);
      Alert.alert(tx("common_error", "Error"), errMsg);
      return;
    }
    setStepError(null);
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const dollars = Number(String(price).replace(",", "."));
      const priceMinor = Math.round(dollars * 100);
      const cover = validPhotos[0];
      const payload = {
        name: name.trim(),
        description: [description.trim(), extraDetails.trim()].filter(Boolean).join("\n\n").slice(0, 4000),
        priceMinor,
        currency,
        durationMinutes: Math.max(5, Math.min(600, Math.floor(effectiveDuration))),
        imageUrl: cover,
        imageUrls: validPhotos.slice(0, 6),
        categorySlug: categoryId,
        primaryCategorySlug: primarySlug,
        categoryAttributes: attributes,
        requireCategoryForm: true,
        subcategorySlug: subcategoryId,
        serviceLocation: location,
        acceptedPaymentModes: paymentModes,
        depositRequired: paymentModes.includes("deposit"),
        depositType: "percent",
        depositMinor: 20,
        status: available ? "active" : "inactive",
        sourceLanguage: ["en", "fr", "ht", "es"].includes(lang) ? lang : "en",
        variations: variations
          .filter((v) => v.name.trim())
          .map((v) => ({
            id: v.id,
            name: v.name.trim(),
            priceMinor: Math.round(Number(String(v.price).replace(",", ".")) * 100),
            durationMinutes: v.durationMinutes || effectiveDuration,
          })),
      };
      if (baseServiceId) {
        await updateBeautyService(businessId, baseServiceId, payload, { token });
      } else {
        await createBeautyService(businessId, payload, { token });
      }
      Alert.alert(
        t("beauty_savedLook"),
        t("beauty_savedLookBody"),
        [
          {
            text: "OK",
            onPress: () =>
              router.replace({
                pathname: "/beauty/center-services",
                params: { businessId: String(businessId) },
              } as any),
          },
        ],
      );
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === "CATEGORY_FORM_INVALID") setStep(1);
      const message = e instanceof Error ? e.message : tx("beauty_publishFailed", "Publish failed");
      setStepError(message);
      Alert.alert(tx("common_error", "Error"), message);
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  if (!validBusinessId) {
    return (
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable
            style={styles.touch}
            onPress={() => router.back()}
            accessibilityLabel={tx("common_back", "Back")}
          >
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </Pressable>
          <Ionicons name="cut-outline" size={20} color="#fff" />
          <Text style={styles.headerTitle}>{tx("beauty_addModel", "Add a Model")}</Text>
        </View>
        <View style={styles.missingBox}>
          <Ionicons name="business-outline" size={36} color={GREEN} />
          <Text style={styles.section}>{tx("beauty_missingBusiness", "Open a studio from Beauty Center first.")}</Text>
          <Pressable
            testID="beauty-add-model-missing-business"
            style={[styles.primaryBtn, { alignSelf: "stretch", marginTop: 8 }]}
            onPress={() => router.replace("/beauty/center" as any)}
          >
            <Text style={styles.primaryText}>{tx("beauty_goToCenter", "Go to Beauty Center")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          style={styles.touch}
          disabled={busy}
          onPress={() => {
            setStepError(null);
            if (step > 1) setStep(step - 1);
            else router.back();
          }}
          accessibilityLabel={tx("common_back", "Back")}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </Pressable>
        <Ionicons name="cut-outline" size={20} color="#fff" />
        <Text style={styles.headerTitle}>{tx("beauty_addModel", "Add a Model")}</Text>
      </View>

      <View style={styles.stepper}>
        {(["beauty_information", "beauty_priceDetails", "beauty_availability"] as const).map((key, i) => {
          const n = i + 1;
          const active = step >= n;
          return (
            <View key={key} style={styles.stepItem}>
              <View style={[styles.stepCircle, active && styles.stepActive]}>
                <Text style={styles.stepNum}>{step > n ? "✓" : String(n)}</Text>
              </View>
              <Text style={styles.stepLabel} numberOfLines={1}>
                {tx(key, key.replace("beauty_", ""))}
              </Text>
            </View>
          );
        })}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
      >
      <ScrollView
        key={step}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {stepError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle" size={18} color="#b91c1c" />
            <Text style={styles.errorBannerText}>{stepError}</Text>
          </View>
        ) : null}
        {step === 1 && (
          <>
            {existingServices.length > 0 ? (
              <>
                <Text style={styles.label}>
                  {t("beauty_linkExistingService") || "Link existing service (optional)"}
                </Text>
                <View style={styles.chipWrap}>
                  <Pressable
                    style={[styles.chip, baseServiceId == null && styles.chipOn]}
                    onPress={() => setBaseServiceId(null)}
                  >
                    <Text style={[styles.chipText, baseServiceId == null && styles.chipTextOn]}>
                      {t("beauty_createNewService") || "Create new"}
                    </Text>
                  </Pressable>
                  {existingServices.slice(0, 8).map((svc) => (
                    <Pressable
                      key={svc.id}
                      style={[styles.chip, baseServiceId === svc.id && styles.chipOn]}
                      onPress={() => applyBaseService(svc)}
                      testID={`beauty-base-service-${svc.id}`}
                    >
                      <Text style={[styles.chipText, baseServiceId === svc.id && styles.chipTextOn]}>
                        {svc.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <Text style={styles.hint}>
                {t("beauty_firstServiceHint")
                  || "No services yet — this model will create your first bookable service. Draft fields are kept if publish fails."}
              </Text>
            )}

            <NativePhotoField
              token={token}
              value={photos}
              onChange={setPhotos}
              max={6}
              multiple
              required
              galleryOnly
              label={`${t("beauty_modelPhotos") || "Model Photos"} *`}
              addLabel={t("beauty_choosePhoto") || t("nativePhoto_add") || "Choose photo"}
              helpText={t("beauty_coverFirst") || "First photo is the cover. Opens the system photo picker."}
              testID="beauty-model-choose-photo"
            />

            <Text style={styles.label}>{t("beauty_modelName") || "Model / Service Name"} *</Text>
            <TextInput
              style={styles.input}
              value={name}
              maxLength={100}
              onChangeText={setName}
              placeholder={t("beauty_modelNamePlaceholder") || "Modern Fade"}
              placeholderTextColor={MUTED}
            />

            <Text style={styles.label}>{t("common_description") || "Description"} *</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={description}
              maxLength={1000}
              multiline
              onChangeText={setDescription}
              placeholder={t("beauty_modelDescPlaceholder") || "Clean fade haircut with premium finish."}
              placeholderTextColor={MUTED}
            />

            <MarketplaceDynamicForm module="beauty" categorySlug={primarySlug} purpose="publish" values={attributes} onChange={setAttributes}/>
            <Text style={styles.label}>{t("common_category") || "Category"} *</Text>
            <View style={styles.chipWrap}>
              {styleCategories.map((c) => {
                const active = categoryId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    style={[styles.chip, active && styles.chipOn]}
                    onPress={() => {
                      setCategoryId(c.id);
                      setSubcategoryId("");
                    }}
                  >
                    <Ionicons
                      name={(c.icon as any) || "pricetag-outline"}
                      size={16}
                      color={active ? GREEN : MUTED}
                    />
                    <Text style={[styles.chipText, active && styles.chipTextOn]}>
                      {tx(barbershopCategoryLabelKey(c.id), c.label || formatBeautyStyleSlugLabel(c.id))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {category ? (
              <>
                <Text style={styles.label}>{t("common_subcategory") || "Subcategory"} *</Text>
                <View style={styles.chipWrap}>
                  {category.subcategories.map((sub) => {
                    const active = subcategoryId === sub;
                    return (
                      <Pressable
                        key={sub}
                        style={[styles.chip, active && styles.chipOn]}
                        onPress={() => setSubcategoryId(sub)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextOn]}>
                          {tx(barbershopSubcategoryLabelKey(sub), formatBeautyStyleSlugLabel(sub))}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.section}>{t("beauty_priceDetails") || "Price & Details"}</Text>
            <Text style={styles.label}>{t("beauty_servicePrice") || "Service Price"} *</Text>
            <CurrencyPriceField
              country={businessCountry}
              currency={currency}
              onCurrencyChange={setCurrency}
              amount={price}
              onAmountChange={setPrice}
              placeholder="0.00"
              testID="beauty-service-price"
              style={{ marginBottom: 8 }}
            />

            <Text style={styles.label}>{t("beauty_duration") || "Duration"} *</Text>
            <View style={styles.chipWrap}>
              {DURATIONS.map((m) => {
                const active = !customDuration && durationMinutes === m;
                return (
                  <Pressable
                    key={m}
                    style={[styles.chip, active && styles.chipOn]}
                    onPress={() => {
                      setCustomDuration("");
                      setDurationMinutes(m);
                    }}
                  >
                    <Ionicons name="time-outline" size={14} color={active ? DARK_GREEN : GREEN} />
                    <Text style={[styles.chipText, active && styles.chipTextOn]}>{m} min</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              keyboardType="number-pad"
              value={customDuration}
              onChangeText={setCustomDuration}
              placeholder={t("beauty_customDuration") || "Custom duration (minutes)"}
              placeholderTextColor={MUTED}
            />

            <Text style={styles.label}>{t("beauty_serviceLocation") || "Service location"}</Text>
            {LOCATIONS.map((loc) => {
              const selected = location === loc.id;
              return (
                <Pressable
                  key={loc.id}
                  style={[styles.option, selected && styles.chipOn]}
                  onPress={() => setLocation(loc.id)}
                >
                  <Ionicons
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={22}
                    color={selected ? DARK_GREEN : GREEN}
                  />
                  <Text style={[styles.chipText, selected && styles.chipTextOn]}>{tx(loc.key, loc.id)}</Text>
                </Pressable>
              );
            })}

            <Text style={styles.label}>{t("beauty_variations") || "Variations (optional)"}</Text>
            {variations.map((v, idx) => (
              <View key={v.id} style={styles.variationRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={v.name}
                  onChangeText={(val) =>
                    setVariations((prev) => prev.map((x, i) => (i === idx ? { ...x, name: val } : x)))
                  }
                  placeholder={t("beauty_variationName") || "Variation name"}
                  placeholderTextColor={MUTED}
                />
                <TextInput
                  style={[styles.input, { width: 88 }]}
                  keyboardType="decimal-pad"
                  value={v.price}
                  onChangeText={(val) =>
                    setVariations((prev) => prev.map((x, i) => (i === idx ? { ...x, price: val } : x)))
                  }
                  placeholder={currency}
                  placeholderTextColor={MUTED}
                />
                <Pressable
                  onPress={() => setVariations((prev) => prev.filter((_, i) => i !== idx))}
                  style={styles.touch}
                >
                  <Ionicons name="close-circle" size={22} color={MUTED} />
                </Pressable>
              </View>
            ))}
            {variations.length < 8 ? (
              <Pressable
                style={styles.secondaryBtn}
                onPress={() =>
                  setVariations((prev) => [
                    ...prev,
                    {
                      id: `v-${Date.now()}`,
                      name: "",
                      price,
                      durationMinutes: effectiveDuration,
                    },
                  ])
                }
              >
                <Ionicons name="add" size={18} color={GREEN} />
                <Text style={styles.chipText}>{t("beauty_addVariation") || "Add variation"}</Text>
              </Pressable>
            ) : null}

            <Text style={styles.label}>{t("beauty_additionalDetails") || "Additional details"}</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={extraDetails}
              maxLength={200}
              multiline
              onChangeText={setExtraDetails}
              placeholderTextColor={MUTED}
            />
            <Text style={styles.hint}>{extraDetails.length}/200</Text>
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.section}>{t("beauty_availability") || "Availability"}</Text>
            <View style={styles.option}>
              <Text style={styles.chipText}>{t("common_available") || "Available"}</Text>
              <Switch
                value={available}
                onValueChange={setAvailable}
                trackColor={{ true: GREEN, false: BORDER }}
              />
            </View>

            <Text style={styles.section}>{t("beauty_acceptedPayments") || "Accepted payment methods"}</Text>
            {PAY_MODES.map((mode) => {
              const on = paymentModes.includes(mode.id);
              return (
                <Pressable
                  key={mode.id}
                  style={[styles.option, on && styles.chipOn]}
                  onPress={() => togglePay(mode.id)}
                >
                  <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? DARK_GREEN : GREEN} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{tx(mode.key, mode.id)}</Text>
                    <Text style={styles.hint}>{tx(mode.desc, "")}</Text>
                  </View>
                </Pressable>
              );
            })}

            <View style={styles.notice}>
              <Ionicons name="information-circle-outline" size={20} color={GREEN} />
              <Text style={[styles.hint, { flex: 1, color: DARK }]}>
                {t("beauty_paymentPolicyNotice")
                  || "Reservation deposits default to 20% of the service price. Flexa fee is calculated on the server."}
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {step > 1 ? (
          <View style={styles.footerRow}>
            <Pressable
              disabled={busy}
              style={styles.backBtn}
              onPress={() => {
                setStepError(null);
                setStep(step - 1);
              }}
              testID="beauty-model-back"
            >
              <Ionicons name="arrow-back" size={18} color={DARK} />
              <Text style={styles.backText}>{tx("common_back", "Back")}</Text>
            </Pressable>
            <Pressable
              disabled={busy}
              style={[styles.primaryBtn, { flex: 1 }, busy && { opacity: 0.5 }]}
              onPress={() => void onContinue()}
              testID="beauty-model-continue"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  {step === 3
                    ? (tx("beauty_publishModel", "Publish model"))
                    : (tx("common_continue", "Continue →"))}
                </Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Pressable
            disabled={busy}
            style={[styles.primaryBtn, busy && { opacity: 0.5 }]}
            onPress={() => void onContinue()}
            testID="beauty-model-continue"
          >
            <Text style={styles.primaryText}>{tx("common_continue", "Continue →")}</Text>
          </Pressable>
        )}
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  missingBox: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FEE2E2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  errorBannerText: { flex: 1, color: "#991B1B", fontSize: 13, fontWeight: "700" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: DARK_GREEN,
    minHeight: 56,
    paddingHorizontal: 8,
    gap: 8,
  },
  headerTitle: { color: "#fff", fontSize: 18, fontWeight: "800", flex: 1 },
  touch: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  stepper: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderColor: BORDER,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  stepItem: { flex: 1, alignItems: "center", gap: 4 },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#A1A8A4",
    alignItems: "center",
    justifyContent: "center",
  },
  stepActive: { backgroundColor: GREEN },
  stepNum: { color: "#fff", fontWeight: "800", fontSize: 12 },
  stepLabel: { fontSize: 10, color: MUTED, fontWeight: "600" },
  content: { padding: 14, gap: 10, paddingBottom: 32 },
  section: { fontSize: 18, fontWeight: "800", color: DARK, marginTop: 4 },
  label: { fontSize: 13, fontWeight: "700", color: DARK, marginTop: 4 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#fff",
    borderRadius: 11,
    paddingHorizontal: 12,
    fontSize: 15,
    color: DARK,
  },
  multiline: { minHeight: 96, paddingTop: 12, textAlignVertical: "top" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#fff",
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: { borderColor: GREEN, backgroundColor: LIGHT_GREEN },
  chipText: { fontSize: 13, fontWeight: "600", color: DARK },
  chipTextOn: { color: DARK_GREEN },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#fff",
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  currency: { fontWeight: "800", color: DARK },
  priceInput: { flex: 1, fontSize: 17, color: DARK, minHeight: 44 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    minHeight: 54,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
  },
  variationRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
  },
  notice: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    backgroundColor: LIGHT_GREEN,
    borderRadius: 12,
  },
  hint: { fontSize: 12, color: MUTED, lineHeight: 16 },
  footer: {
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  footerRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  backBtn: {
    minHeight: 48,
    minWidth: 96,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  backText: { fontWeight: "700", color: DARK },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
