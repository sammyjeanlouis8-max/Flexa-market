import { ServiceGallery, MediaOrder, mediaList, phase, phases, serviceCopy } from "@/components/services/ServiceGallery";
import { ServicesDynamicForm } from "@/components/services/ServicesDynamicForm";
import { SERVICES_FORM_LOCAL_SLUGS } from "@/lib/servicesFormSchemas";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ServicesShell } from "@/components/services/ServicesShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import {
  ensureFocusedInputVisible,
  KeyboardAwareScrollViewCompat,
} from "@/components/KeyboardAwareScrollViewCompat";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createServicesOffering,
  deleteServicesOffering,
  fetchMyServicesBusiness,
  fetchServicesCategories,
  formatServicesMoney,
  updateServicesOffering,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import {
  DIGITAL_OFFER_CATEGORIES,
  digitalFormConfigForSlug,
} from "@/lib/servicesDigitalFormProfiles";

export default function ServicesCenterServicesScreen() {
  const { t,lang } = useLanguage();
  const copy=serviceCopy(lang);
  const [filter,setFilter]=useState<typeof phases[number]>("all");
  const [creating,setCreating]=useState(false);
  const [editAttrs,setEditAttrs]=useState<Record<string,unknown>>({});
  const { token } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ businessId?: string; edit?:string }>();
  const businessId = Number(params.businessId);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const nameRef = useRef<TextInput>(null);
  const includesRef = useRef<TextInput>(null);
  const durationRef = useRef<TextInput>(null);
  const editNameRef = useRef<TextInput>(null);
  const editDescRef = useRef<TextInput>(null);

  const focusField = useCallback((fieldRef: React.RefObject<TextInput | null>) => {
    ensureFocusedInputVisible(scrollRef, contentRef, fieldRef);
  }, []);

  const [owner,setOwner]=useState(false);
  const [services, setServices] = useState<ServicesOffering[]>([]);
  const [businessCountry, setBusinessCountry] = useState("Haiti");
  const [currency, setCurrency] = useState("HTG");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("60");
  const [localCategories, setLocalCategories] = useState<Array<{slug: string; nameEn: string}>>([]);
  const [localSlug, setLocalSlug] = useState("");
  const [localAttrs, setLocalAttrs] = useState<Record<string, unknown>>({});
  function selectLocal(slug: string) {
    setLocalSlug(slug);
    setLocalAttrs({});
  }
  const [domainKind, setDomainKind] = useState<"local" | "digital">("local");
  const [priceType, setPriceType] = useState<"fixed" | "starting" | "quote" | "hourly">("quote");
  const [serviceLocation, setServiceLocation] = useState<
    "at_customer" | "at_business" | "both" | "remote"
  >("at_customer");
  const [deliveryDays, setDeliveryDays] = useState("3");
  const [includesText, setIncludesText] = useState("");
  const [revisionsText, setRevisionsText] = useState("1");
  const [digitalCategorySlug, setDigitalCategorySlug] = useState<string>("");
  const [categoryIdBySlug, setCategoryIdBySlug] = useState<Record<string, number>>({});
  const [formatsText, setFormatsText] = useState("");
  const [techNotesText, setTechNotesText] = useState("");
  const [wordCountText, setWordCountText] = useState("");
  const [videoMinutesText, setVideoMinutesText] = useState("");
  const [campaignDaysText, setCampaignDaysText] = useState("30");
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageError, setImageError] = useState(false);
  const digitalForm = digitalFormConfigForSlug(digitalCategorySlug);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editImageError, setEditImageError] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDuration, setEditDuration] = useState("60");
  const [editDescription, setEditDescription] = useState("");
  const [editPriceType, setEditPriceType] = useState<"fixed" | "starting" | "quote" | "hourly">("fixed");
  const [editServiceLocation, setEditServiceLocation] = useState<
    "at_customer" | "at_business" | "both" | "remote"
  >("at_customer");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId) || businessId <= 0) {
      setError(t("services_notFound"));
      return;
    }
    setError(null);
    const data = await fetchMyServicesBusiness(businessId, { token });
    setOwner(data.business.isOwner===true);
    const assigned = (data.business.categories ?? []).filter(c => (SERVICES_FORM_LOCAL_SLUGS as readonly string[]).includes(c.slug));
    setLocalCategories(assigned);
    setLocalSlug(prev => assigned.some(c => c.slug === prev) ? prev : assigned[0]?.slug ?? "");
    setServices((data.services || []).filter((s) => s.status !== "deleted"));
    const country = data.business.country || "Haiti";
    setBusinessCountry(country);
    setCurrency(data.business.currency || defaultCurrencyForCountry(country));
    try {
      const cats = await fetchServicesCategories({ token });
      const map: Record<string, number> = {};
      for (const c of cats) {
        const slug = String((c as { slug?: string }).slug || "");
        const id = Number((c as { id?: number }).id);
        if (slug && Number.isFinite(id) && id > 0) map[slug] = id;
      }
      setCategoryIdBySlug(map);
    } catch {
      /* catalog chips still work without server ids */
    }
  }, [businessId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("services_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  function applyDomainKind(next: "local" | "digital") {
    setDomainKind(next);
    if (next === "digital") {
      setPriceType("fixed");
      setServiceLocation("remote");
      if (!deliveryDays.trim()) setDeliveryDays("3");
      if (!digitalCategorySlug) setDigitalCategorySlug(DIGITAL_OFFER_CATEGORIES[0]?.slug || "logo-design");
    } else {
      setPriceType("quote");
      setServiceLocation("at_customer");
      if (!duration.trim()) setDuration("60");
      setDigitalCategorySlug("");
    }
  }

  function buildDigitalDescription() {
    const cfg = digitalFormConfigForSlug(digitalCategorySlug);
    const parts: string[] = [];
    if (digitalCategorySlug) {
      parts.push(`Category: ${digitalCategorySlug}`);
    }
    if (includesText.trim()) {
      parts.push(`${t("services_includesLabel") || "Includes"}: ${includesText.trim()}`);
    }
    if (cfg.formats && formatsText.trim()) {
      parts.push(`${t("services_formatsLabel") || "File formats"}: ${formatsText.trim()}`);
    }
    if (cfg.techNotes && techNotesText.trim()) {
      parts.push(`${t("services_techNotesLabel") || "Tech / stack"}: ${techNotesText.trim()}`);
    }
    if (cfg.wordCount && wordCountText.trim()) {
      parts.push(`${t("services_wordCountLabel") || "Word count"}: ${wordCountText.trim()}`);
    }
    if (cfg.videoMinutes && videoMinutesText.trim()) {
      parts.push(
        `${t("services_videoLengthLabel") || "Video length (min)"}: ${videoMinutesText.trim()}`,
      );
    }
    if (cfg.campaignDays) {
      const days = Math.max(1, Math.floor(Number(campaignDaysText) || 30));
      parts.push(`${t("services_campaignDaysLabel") || "Campaign length (days)"}: ${days}`);
    }
    if (cfg.deliveryDays) {
      const days = Math.max(1, Math.floor(Number(deliveryDays) || 3));
      parts.push(`${t("services_deliveryDaysLabel") || "Delivery time (days)"}: ${days}`);
    }
    if (cfg.revisions && revisionsText.trim()) {
      const rev = Math.max(0, Math.floor(Number(revisionsText) || 0));
      parts.push(`${t("services_revisionsLabel") || "Revisions"}: ${rev}`);
    }
    if (cfg.sessionMinutes && duration.trim()) {
      parts.push(
        `${t("services_sessionMinutesLabel") || "Session (minutes)"}: ${Math.max(15, Math.floor(Number(duration) || 60))}`,
      );
    }
    return parts.join("\n");
  }

  function digitalMetaFromDescription(description?: string | null) {
    const raw = String(description || "");
    const daysMatch = raw.match(/(?:Delivery time \(days\)|Délai de livraison \(jours\)|Tan livrezon \(jou\)|Plazo de entrega \(días\)|Delivery):\s*(\d+)/i);
    const revMatch = raw.match(/(?:Revisions|Révisions|Revizyon|Revisiones):\s*(\d+)/i);
    return {
      deliveryDays: daysMatch ? Number(daysMatch[1]) : null,
      revisions: revMatch ? Number(revMatch[1]) : null,
    };
  }

  function collectAddServiceMissing(): string[] {
    const missing: string[] = [];
    if (!name.trim()) {
      missing.push(
        t("services_nameRequired") ||
          t("services_serviceName") ||
          (domainKind === "digital" ? "Offer title" : "Service name"),
      );
    }
    const needsPrice = domainKind === "digital" || priceType !== "quote";
    if (needsPrice) {
      const dollars = Number(price);
      if (!Number.isFinite(dollars) || dollars <= 0) {
        missing.push(t("services_invalidPrice") || "Enter a valid price");
      }
    }
    if (domainKind === "local") {
      const mins = Math.floor(Number(duration));
      if (!Number.isFinite(mins) || mins < 5) {
        missing.push(
          t("services_durationRequired") ||
            t("services_durationLabel") ||
            "Duration (minutes)",
        );
      }
    }
    if (domainKind === "digital") {
      if (!digitalCategorySlug) {
        missing.push(t("services_digitalCategoryRequired") || "Choose a digital category.");
      }
      if (!includesText.trim()) {
        missing.push(t("services_includesRequired") || "Describe what the client receives.");
      }
      const cfg = digitalFormConfigForSlug(digitalCategorySlug);
      if (cfg.deliveryDays) {
        const days = Math.floor(Number(deliveryDays));
        if (!Number.isFinite(days) || days < 1) {
          missing.push(t("services_deliveryDaysRequired") || "Enter delivery time in days.");
        }
      }
      if (cfg.campaignDays) {
        const days = Math.floor(Number(campaignDaysText));
        if (!Number.isFinite(days) || days < 1) {
          missing.push(t("services_campaignDaysRequired") || "Enter campaign length in days.");
        }
      }
      if (cfg.sessionMinutes) {
        const mins = Math.floor(Number(duration));
        if (!Number.isFinite(mins) || mins < 15) {
          missing.push(t("services_sessionMinutesLabel") || "Session length (minutes)");
        }
      }
    }
    if (!imageUrls.find(isHttpsImageUrl)) {
      missing.push(t("services_serviceImageRequired") || "A service image is required before publishing.");
    }
    return missing;
  }

  async function addService(draft=false) {
    if (!token) {
      setError(t("services_signInRequired") || "Sign in required.");
      return;
    }
    const missing = collectAddServiceMissing();
    if (missing.length) {
      if (!imageUrls.find(isHttpsImageUrl)) setImageError(true);
      const header =
        t("services_missingFieldsTitle") || "Complete these fields before saving:";
      const message = `${header}\n• ${missing.join("\n• ")}`;
      setError(message);
      Alert.alert(
        t("services_missingFieldsAlertTitle") || "Missing information",
        `• ${missing.join("\n• ")}`,
      );
      return;
    }
    const dollars = Number(price);
    const imageUrl = imageUrls.find(isHttpsImageUrl) || "";
    setSaving(true);
    setError(null);
    setImageError(false);
    try {
      const cfg = digitalFormConfigForSlug(digitalCategorySlug);
      const created = await createServicesOffering(
        businessId,
        {
          ...(domainKind === "local" && localSlug ? {
            categorySlug: localSlug,
            requireCategoryForm: true,
            categoryAttributes: {
              ...localAttrs, title: name.trim(), description: localAttrs.description,
              pricingModel: priceType, currency, priceMinor: priceType === "quote" ? 0 : Math.round(dollars * 100),
            },
          } : {}),
          name: name.trim(),
          priceType: domainKind === "digital" ? "fixed" : priceType,
          priceMinor:
            domainKind === "digital" || priceType !== "quote"
              ? Math.round(dollars * 100)
              : 0,
          durationMinutes:
            domainKind === "digital"
              ? cfg.sessionMinutes
                ? Math.max(15, Math.floor(Number(duration) || 60))
                : 60
              : Math.max(5, Math.floor(Number(duration) || 60)),
          currency,
          description:
            domainKind === "digital" ? buildDigitalDescription() : undefined,
          imageUrl, gallery:imageUrls.filter(u=>u!==imageUrl),
          serviceLocation: domainKind === "digital" ? "remote" : serviceLocation,
          categoryId:
            domainKind === "digital" && digitalCategorySlug
              ? categoryIdBySlug[digitalCategorySlug] || null
              : null,
          status: draft?"draft":"active",
        },
        { token },
      );
      setServices((prev) => [...prev, created]);setCreating(false);setFilter("all");
      setLocalAttrs({});
      setName("");
      setPrice("");
      setDuration("60");
      setIncludesText("");
      setRevisionsText("1");
      setFormatsText("");
      setTechNotesText("");
      setWordCountText("");
      setVideoMinutesText("");
      setCampaignDaysText("30");
      setDeliveryDays("3");
      applyDomainKind(domainKind);
      setImageUrls([]);
    } catch (e: any) {
      setError(e?.message || t("services_saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(svc: ServicesOffering) {
    if (!token) return;
    try {
      const next = svc.status === "active" ? "inactive" : "active";
      if (next === "active" && !isHttpsImageUrl(svc.imageUrl)) {
        setError(t("services_serviceImageRequired") || "Add a valid image before activating this service.");
        startEdit(svc);
        return;
      }
      const updated = await updateServicesOffering(businessId, svc.id, { status: next }, { token });
      setServices((prev) => prev.map((s) => (s.id === svc.id ? updated : s)));
    } catch (e: any) {
      setError(e?.message || t("services_saveFailed"));
    }
  }

  function startEdit(svc: ServicesOffering) {
    setEditingId(svc.id);
    setEditImages(mediaList([svc.imageUrl,...svc.gallery??[]]));
    setEditAttrs(svc.categoryAttributes??{});
    setCreating(false);
    setEditImageError(false);
    setEditName(svc.name || "");
    setEditPrice(String(svc.price ?? ""));
    setEditDuration(String(svc.durationMinutes || 60));
    setEditDescription(svc.description || "");
    setEditPriceType((svc.priceType as typeof editPriceType) || "fixed");
    setEditServiceLocation((svc.serviceLocation as typeof editServiceLocation) || "at_customer");
  }

  React.useEffect(()=>{
    const target=services.find(s=>s.id===Number(params.edit));
    if(target){startEdit(target);router.setParams({edit:""})}
  },[params.edit,services]);
  async function saveEdit() {
    if (!token || !editingId) return;
    const imageUrl = editImages.find(isHttpsImageUrl) || "";
    if (!imageUrl) {
      setEditImageError(true);
      setError(t("services_serviceImageRequired") || "A service image is required.");
      return;
    }
    setSaving(true);
    setBusyId(editingId);
    setError(null);
    try {
      const priceNum = Number(editPrice);
      const updated = await updateServicesOffering(
        businessId,
        editingId,
        {
          imageUrl, gallery:editImages.filter(u=>u!==imageUrl),
          ...(services.find(s=>s.id===editingId)?.categorySlug?{categoryAttributes:{...editAttrs,title:editName.trim(),description:editDescription.trim(),pricingModel:editPriceType,currency,priceMinor:editPriceType==="quote"?0:Math.round(priceNum*100)}}:{}),
          name: editName.trim() || undefined,
          description: editDescription.trim(),
          durationMinutes: Math.max(5, Math.floor(Number(editDuration) || 60)),
          priceType: editPriceType,
          priceMinor: editPriceType === "quote"
            ? 0
            : Number.isFinite(priceNum)
              ? Math.round(priceNum * 100)
              : undefined,
          price: editPriceType === "quote"
            ? 0
            : Number.isFinite(priceNum)
              ? priceNum
              : undefined,
          serviceLocation: editServiceLocation,

        },
        { token },
      );
      setServices((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setEditingId(null);
      setEditImages([]);
    } catch (e: any) {
      setError(e?.message || t("services_saveFailed"));
    } finally {
      setSaving(false);
      setBusyId(null);
    }
  }

  function confirmDelete(svc: ServicesOffering) {
    Alert.alert(t("services_deleteService") || "Delete service?", svc.name, [
      { text: t("common_cancel") || t("services_cancel") || "Cancel", style: "cancel" },
      {
        text: t("ownerManage_delete") || t("common_delete") || "Delete",
        style: "destructive",
        onPress: () => {
          void (async () => {
            if (!token) return;
            setBusyId(svc.id);
            try {
              await deleteServicesOffering(businessId, svc.id, { token });
              setServices((prev) => prev.filter((s) => s.id !== svc.id));
            } catch (e: any) {
              setError(e?.message || t("services_saveFailed"));
            } finally {
              setBusyId(null);
            }
          })();
        },
      },
    ]);
  }

  if (!Number.isFinite(businessId) || businessId <= 0) {
    return (
      <ServicesShell title={t("services_services")} scroll>
        <Text style={styles.muted}>{t("services_notFound")}</Text>
        <Pressable testID="auto-center-services-aa27d802" style={styles.btn} onPress={() => router.push("/services/center" as any)}>
          <Text style={styles.btnText}>{t("services_tabCenter")}</Text>
        </Pressable>
      </ServicesShell>
    );
  }

  return (
    <ServicesShell title={t("services_services")} subtitle={t("services_servicesManage")} scroll={false}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 88 : 0}
      >
      <KeyboardAwareScrollViewCompat
        ref={scrollRef}
        testID="services-center-services-scroll"
        bottomOffset={40}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch((e: Error) => setError(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 120, flexGrow: 1 }}
      >
        <View ref={contentRef} collapsable={false}>
        {!owner?<Text style={styles.muted}>{error||t(loading?"services_loading":"services_accessRestricted")}</Text>:<>
        <View style={[styles.rowBetween,{flexWrap:"wrap",marginBottom:12}]}>
          <Text style={{fontSize:22,fontWeight:"900",color:T.ink}}>{copy.mine}</Text>
          <Pressable style={styles.btn} onPress={()=>{setCreating(!creating);setEditingId(null)}}><Text style={styles.btnText}>{creating?copy.exit:"＋ "+copy.add}</Text></Pressable>
        </View>
        {creating&&<View style={styles.form}>
          <Text style={styles.label}>{t("services_addService")}</Text>
          <View style={styles.domainRow} testID="services-add-domain">
            <Pressable
              testID="services-add-domain-local"
              style={[styles.domainChip, domainKind === "local" && styles.domainChipOn]}
              onPress={() => applyDomainKind("local")}
            >
              <Text style={[styles.domainTitle, domainKind === "local" && styles.domainTitleOn]}>
                {t("services_localServices") || "Local"}
              </Text>
              <Text style={[styles.domainSub, domainKind === "local" && styles.domainSubOn]} numberOfLines={2}>
                {t("services_localAddHint") || "Trade + zone · quote"}
              </Text>
            </Pressable>
            <Pressable
              testID="services-add-domain-digital"
              style={[styles.domainChip, domainKind === "digital" && styles.domainChipOn]}
              onPress={() => applyDomainKind("digital")}
            >
              <Text style={[styles.domainTitle, domainKind === "digital" && styles.domainTitleOn]}>
                {t("services_digitalServices") || "Digital"}
              </Text>
              <Text style={[styles.domainSub, domainKind === "digital" && styles.domainSubOn]} numberOfLines={2}>
                {t("services_digitalAddHint") || "Fixed price · delivery"}
              </Text>
            </Pressable>
          </View>
          {domainKind === "digital" ? (
            <>
              <Text style={styles.chipLabel}>
                {t("services_digitalCategoryLabel") || "Digital category"}
              </Text>
              <View style={styles.chipRow} testID="services-digital-category-picker">
                {DIGITAL_OFFER_CATEGORIES.map((cat) => {
                  const on = digitalCategorySlug === cat.slug;
                  return (
                    <Pressable
                      key={cat.slug}
                      testID={`services-digital-cat-${cat.slug}`}
                      style={[styles.chip, on && styles.chipOn]}
                      onPress={() => setDigitalCategorySlug(cat.slug)}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {t(cat.labelKey) || cat.slug}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.digitalHint} testID="services-digital-form-hint">
                {t(digitalForm.hintKey) ||
                  t("services_digitalFormHint") ||
                  "Digital offer: fixed price, remote delivery, clear deliverables and deadline."}
              </Text>
            </>
          ) : null}
          {domainKind === "local" && localSlug ? <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {localCategories.map(c => <Pressable key={c.slug} accessibilityRole="radio"
                accessibilityState={{ checked: c.slug === localSlug }}
                onPress={() => { if (localSlug !== c.slug) selectLocal(c.slug); }}
                style={{ padding: 12, borderRadius: 16, backgroundColor: c.slug === localSlug ? "#005942" : "#eef2f1" }}>
                <Text style={{ color: c.slug === localSlug ? "white" : "#123429" }}>{c.nameEn}</Text>
              </Pressable>)}
            </View>
            <ServicesDynamicForm purpose="publish" categorySlug={localSlug}
              hiddenKeys={["title", "pricingModel", "priceMinor", "currency"]}
              values={{ ...localAttrs, pricingModel: priceType }} onChange={setLocalAttrs} />
          </> : null}
          <Text style={styles.fieldLabel}>
            {domainKind === "digital"
              ? t("services_gigTitleLabel") || t("services_gigTitle") || "Offer title"
              : t("services_serviceName") || "Service name"}
          </Text>
          <TextInput
            ref={nameRef}
            style={styles.input}
            value={name}
            onChangeText={setName}
            onFocus={() => focusField(nameRef)}
            placeholder={
              domainKind === "digital"
                ? t(digitalForm.titlePlaceholderKey) || t("services_gigTitle") || "Offer title"
                : t("services_serviceName")
            }
            placeholderTextColor={T.muted}
          />
          {domainKind === "local" ? (
            <>
              <Text style={styles.chipLabel}>{t("services_priceModel") || "Pricing"}</Text>
              <View style={styles.chipRow}>
                {([
                  ["fixed", t("services_priceFixed") || "Fixed"],
                  ["starting", t("services_priceStarting") || "From"],
                  ["quote", t("services_priceQuote") || "On quote"],
                  ["hourly", t("services_priceHourly") || "Hourly"],
                ] as const).map(([id, label]) => (
                  <Pressable
                    key={id}
                    testID={`services-price-type-${id}`}
                    style={[styles.chip, priceType === id && styles.chipOn]}
                    onPress={() => setPriceType(id)}
                  >
                    <Text style={[styles.chipText, priceType === id && styles.chipTextOn]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.chipLabel}>{t("services_deliveryMode") || "How it’s done"}</Text>
              <View style={styles.chipRow}>
                {([
                  ["at_customer", t("services_onSite") || "On-site"],
                  ["at_business", t("services_atBusiness") || "At shop"],
                  ["both", t("services_bothLocations") || "Both"],
                ] as const).map(([id, label]) => (
                  <Pressable
                    key={id}
                    testID={`services-delivery-${id}`}
                    style={[styles.chip, serviceLocation === id && styles.chipOn]}
                    onPress={() => setServiceLocation(id)}
                  >
                    <Text style={[styles.chipText, serviceLocation === id && styles.chipTextOn]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.chipLabel}>{t("services_priceModel") || "Pricing"}</Text>
              <View style={styles.chipRow} testID="services-digital-price-fixed-only">
                <View style={[styles.chip, styles.chipOn]}>
                  <Text style={[styles.chipText, styles.chipTextOn]}>
                    {t("services_priceFixed") || "Fixed"}
                  </Text>
                </View>
                <View style={styles.infoChip}>
                  <Text style={styles.infoChipText}>
                    {t("services_digitalFixedOnly") || "Digital offers use a fixed price"}
                  </Text>
                </View>
              </View>
              <Text style={styles.fieldLabel}>
                {t("services_includesLabel") || "What the client receives"}
              </Text>
              <TextInput
                ref={includesRef}
                style={[styles.input, styles.textarea]}
                value={includesText}
                onChangeText={setIncludesText}
                onFocus={() => focusField(includesRef)}
                placeholder={
                  t(digitalForm.includesPlaceholderKey) ||
                  t("services_offerIncludes") ||
                  "What the client receives"
                }
                placeholderTextColor={T.muted}
                multiline
                textAlignVertical="top"
              />
              {digitalForm.formats ? (
                <>
                  <Text style={styles.fieldLabel}>
                    {t("services_formatsLabel") || "File formats"}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={formatsText}
                    onChangeText={setFormatsText}
                    placeholder={t("services_formatsPlaceholder") || "PNG, SVG, PDF…"}
                    placeholderTextColor={T.muted}
                    testID="services-digital-formats"
                  />
                </>
              ) : null}
              {digitalForm.techNotes ? (
                <>
                  <Text style={styles.fieldLabel}>
                    {t("services_techNotesLabel") || "Tech / stack"}
                  </Text>
                  <TextInput
                    style={[styles.input, styles.textarea]}
                    value={techNotesText}
                    onChangeText={setTechNotesText}
                    placeholder={t("services_techNotesPlaceholder") || "React, Node, WordPress…"}
                    placeholderTextColor={T.muted}
                    multiline
                    textAlignVertical="top"
                    testID="services-digital-tech"
                  />
                </>
              ) : null}
              {digitalForm.wordCount ? (
                <>
                  <Text style={styles.fieldLabel}>
                    {t("services_wordCountLabel") || "Word count"}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={wordCountText}
                    onChangeText={setWordCountText}
                    placeholder={t("services_wordCountPlaceholder") || "e.g. 800"}
                    placeholderTextColor={T.muted}
                    keyboardType="number-pad"
                    testID="services-digital-wordcount"
                  />
                </>
              ) : null}
              {digitalForm.videoMinutes ? (
                <>
                  <Text style={styles.fieldLabel}>
                    {t("services_videoLengthLabel") || "Video length (minutes)"}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={videoMinutesText}
                    onChangeText={setVideoMinutesText}
                    placeholder={t("services_videoLengthPlaceholder") || "e.g. 60"}
                    placeholderTextColor={T.muted}
                    keyboardType="number-pad"
                    testID="services-digital-video-length"
                  />
                </>
              ) : null}
              {digitalForm.campaignDays ? (
                <>
                  <Text style={styles.fieldLabel}>
                    {t("services_campaignDaysLabel") || "Campaign length (days)"}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={campaignDaysText}
                    onChangeText={setCampaignDaysText}
                    placeholder={t("services_campaignDaysPlaceholder") || "e.g. 30"}
                    placeholderTextColor={T.muted}
                    keyboardType="number-pad"
                    testID="services-digital-campaign-days"
                  />
                </>
              ) : null}
              {digitalForm.deliveryDays || digitalForm.revisions ? (
                <View style={styles.row}>
                  {digitalForm.deliveryDays ? (
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>
                        {t("services_deliveryDaysLabel") ||
                          t("services_deliveryDays") ||
                          "Delivery time (days)"}
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={deliveryDays}
                        onChangeText={setDeliveryDays}
                        placeholder={t("services_deliveryDays") || "Delivery days"}
                        placeholderTextColor={T.muted}
                        keyboardType="number-pad"
                        testID="services-digital-delivery-days"
                      />
                    </View>
                  ) : null}
                  {digitalForm.revisions ? (
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>
                        {t("services_revisionsLabel") || "Revisions"}
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={revisionsText}
                        onChangeText={setRevisionsText}
                        placeholder={t("services_revisionsPlaceholder") || "e.g. 2"}
                        placeholderTextColor={T.muted}
                        keyboardType="number-pad"
                        testID="services-digital-revisions"
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
              {digitalForm.sessionMinutes ? (
                <>
                  <Text style={styles.fieldLabel}>
                    {t("services_sessionMinutesLabel") || "Session length (minutes)"}
                  </Text>
                  <TextInput
                    ref={durationRef}
                    style={styles.input}
                    value={duration}
                    onChangeText={setDuration}
                    onFocus={() => focusField(durationRef)}
                    placeholder={t("services_durationMin") || "60"}
                    placeholderTextColor={T.muted}
                    keyboardType="number-pad"
                    testID="services-digital-session-minutes"
                  />
                </>
              ) : null}
            </>
          )}
          {domainKind === "digital" || priceType !== "quote" ? (
            <>
              <Text style={styles.fieldLabel}>{t("services_price") || "Price"}</Text>
              <CurrencyPriceField
                country={businessCountry}
                currency={currency}
                onCurrencyChange={setCurrency}
                amount={price}
                onAmountChange={setPrice}
                placeholder={t("services_price") || "Price"}
                testID="services-price"
                style={{ marginBottom: 8 }}
              />
            </>
          ) : (
            <TextInput
              style={styles.input}
              value={price}
              onChangeText={setPrice}
              placeholder={t("services_priceNA") || "N/A (on quote)"}
              placeholderTextColor={T.muted}
              editable={false}
            />
          )}
          {domainKind === "local" ? (
            <>
              <Text style={styles.fieldLabel}>
                {t("services_durationLabel") || t("services_durationMin") || "Duration (minutes)"}
              </Text>
              <TextInput
                ref={durationRef}
                style={styles.input}
                value={duration}
                onChangeText={setDuration}
                onFocus={() => focusField(durationRef)}
                placeholder={t("services_durationMin")}
                placeholderTextColor={T.muted}
                keyboardType="number-pad"
              />
            </>
          ) : null}
          <MediaOrder items={imageUrls} change={setImageUrls}/>
          <NativePhotoField
            token={token}
            value={imageUrls}
            onChange={(urls) => {
              setImageUrls(urls);
              if (urls.length) setImageError(false);
            }}
            max={12}
            allowsEditing
            aspect={[16, 9]}
            required
            showError={imageError}
            label={
              domainKind === "digital"
                ? t("services_workSamples") || "Work samples / cover"
                : t("services_serviceImage") || "Service / model photo"
            }
            helpText={
              domainKind === "digital"
                ? t("services_digitalPhotoHelp") ||
                  "Add a cover or portfolio sample that shows the digital deliverable."
                : t("services_serviceImageHelp") || "Service photo required."
            }
            testID="services-service-photo"
          />
          {error ? (
            <View style={styles.errBanner} testID="services-add-missing-banner">
              <Text style={styles.errBannerText}>{error}</Text>
            </View>
          ) : null}
          <Pressable style={{padding:14}} disabled={saving} onPress={()=>void addService(true)}><Text style={styles.label}>{copy.draft}</Text></Pressable>
          <Pressable
            testID="auto-center-services-c02e31a8"
            style={[styles.btn, styles.btnFull, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={() => void addService()}
          >
            {saving ? <ActivityIndicator color={T.white} /> : <Text style={styles.btnText}>{t("services_save")}</Text>}
          </Pressable>
        </View>}
        {!creating&&error?<Text style={styles.errBannerText}>{error}</Text>:null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6,paddingBottom:10}}>
        {phases.map(key=><Pressable key={key} onPress={()=>setFilter(key)} style={{padding:13,borderRadius:14,backgroundColor:key===filter?"#007632":"#ecf7ef"}}><Text style={{fontWeight:"700",color:key===filter?"white":"#07572b"}}>{copy[key]} ({services.filter(s=>key==="all"||phase(s)===key).length})</Text></Pressable>)}
        </ScrollView>
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : !services.some(s=>filter==="all"||phase(s)===filter) ? (
          <Text style={styles.muted}>{t("services_noServices")}</Text>
        ) : (
          services.filter(s=>filter==="all"||phase(s)===filter).map((svc) => (
            <View key={svc.id} style={styles.card}>
              <ServiceGallery items={[svc.imageUrl,...svc.gallery??[]]}/>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: "row", gap: 10, flex: 1, alignItems: "center" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{svc.name}</Text>
                    <Text style={styles.muted}>
                      {(() => {
                        const isRemote = svc.serviceLocation === "remote";
                        const dig = isRemote ? digitalMetaFromDescription(svc.description) : null;
                        const bits = [
                          String(svc.priceType).toLowerCase() === "quote"
                            ? (t("services_onQuote") || "On quote")
                            : formatServicesMoney(svc.price, svc.currency),
                          isRemote
                            ? (t("services_remote") || "Remote")
                            : (t("services_onSite") || "On-site"),
                        ];
                        if (isRemote && dig?.deliveryDays) {
                          bits.push(
                            `${dig.deliveryDays} ${t("services_daysShort") || "days"}`,
                          );
                        } else if (!isRemote) {
                          bits.push(`${svc.durationMinutes} ${t("services_minutesShort") || "min"}`);
                        }
                        bits.push(copy[phase(svc)]);
                        if (!svc.imageUrl) {
                          bits.push(t("restaurant_missingImage") || "missing image");
                        }
                        return bits.join(" · ");
                      })()}
                    </Text>
                  </View>
                </View>
              </View>
              {editingId === svc.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <TextInput
                    ref={editNameRef}
                    style={styles.input}
                    value={editName}
                    onChangeText={setEditName}
                    onFocus={() => focusField(editNameRef)}
                    placeholder={t("services_serviceName")}
                    placeholderTextColor={T.muted}
                  />
                  <TextInput
                    ref={editDescRef}
                    style={styles.input}
                    value={editDescription}
                    onChangeText={setEditDescription}
                    onFocus={() => focusField(editDescRef)}
                    placeholder={t("services_description") || "Description"}
                    placeholderTextColor={T.muted}
                    multiline
                  />
                  <View style={styles.chipRow}>
                    {([
                      ["fixed", t("services_priceFixed") || "Fixed"],
                      ["starting", t("services_priceStarting") || "From"],
                      ["quote", t("services_priceQuote") || "On quote"],
                      ["hourly", t("services_priceHourly") || "Hourly"],
                    ] as const).map(([id, label]) => (
                      <Pressable
                        key={id}
                        style={[styles.chip, editPriceType === id && styles.chipOn]}
                        onPress={() => setEditPriceType(id)}
                      >
                        <Text style={[styles.chipText, editPriceType === id && styles.chipTextOn]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.chipRow}>
                    {([
                      ["at_customer", t("services_onSite") || "On-site"],
                      ["at_business", t("services_atBusiness") || "At shop"],
                      ["both", t("services_bothLocations") || "Both"],
                      ["remote", t("services_remote") || "Remote"],
                    ] as const).map(([id, label]) => (
                      <Pressable
                        key={id}
                        style={[styles.chip, editServiceLocation === id && styles.chipOn]}
                        onPress={() => setEditServiceLocation(id)}
                      >
                        <Text style={[styles.chipText, editServiceLocation === id && styles.chipTextOn]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.row}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={editPrice}
                      onChangeText={setEditPrice}
                      placeholder={t("services_price")}
                      placeholderTextColor={T.muted}
                      keyboardType="decimal-pad"
                      editable={editPriceType !== "quote"}
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={editDuration}
                      onChangeText={setEditDuration}
                      placeholder={t("services_durationMin")}
                      placeholderTextColor={T.muted}
                      keyboardType="number-pad"
                    />
                  </View>
                  {svc.categorySlug&&<ServicesDynamicForm purpose="publish" categorySlug={svc.categorySlug} hiddenKeys={["title","description","pricingModel","priceMinor","currency"]} values={{...editAttrs,pricingModel:editPriceType}} onChange={setEditAttrs}/>}
                  <MediaOrder items={editImages} change={setEditImages}/>
                  <NativePhotoField
                    token={token}
                    value={editImages}
                    onChange={(urls) => {
                      setEditImages(urls);
                      if (urls.length) setEditImageError(false);
                    }}
                    max={12}
                    allowsEditing
                    aspect={[16, 9]}
                    required
                    showError={editImageError}
                    label={t("services_editServiceImage") || "Edit service photo"}
                    testID={`services-service-edit-${svc.id}`}
                  />
                  <View style={styles.row}>
                    <Pressable testID="auto-center-services-9d9dd600" style={[styles.btn, { flex: 1 }, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void saveEdit()}>
                      <Text style={styles.btnText}>{t("services_save")}</Text>
                    </Pressable>
                    <Pressable testID="auto-center-services-ec8a68a8" style={styles.outlineBtn} onPress={() => setEditingId(null)}>
                      <Text style={styles.outlineBtnText}>{t("nativePhoto_cancel") || "Cancel"}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={{flexDirection:"row",gap:6,flexWrap:"wrap",marginTop:10}}>
                {[
                  {label:copy.preview,action:()=>Alert.alert(svc.name,svc.description),color:"#006831"},
                  {label:copy.edit,action:()=>startEdit(svc),color:"#006831"},
                  {label:svc.status==="active"?copy.pause:svc.status==="draft"?copy.publish:copy.reopen,action:()=>void toggleActive(svc),color:"#a34800"},
                  {label:copy.remove,action:()=>confirmDelete(svc),color:"#bd1414"}
                ].map(({label,action,color})=><Pressable key={label} disabled={busyId===svc.id} onPress={action} style={{flexGrow:1,alignItems:"center",borderWidth:1,borderRadius:12,borderColor:color,padding:12}}><Text style={{fontWeight:"700",color}}>{label}</Text></Pressable>)}
                </View>
              )}
            </View>
          ))
        )}
        </>}
        </View>
      </KeyboardAwareScrollViewCompat>
      </KeyboardAvoidingView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  form: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 14 },
  domainRow: { flexDirection: "row", gap: 8 },
  domainChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: T.white,
    gap: 2,
  },
  domainChipOn: { backgroundColor: T.green, borderColor: T.green },
  domainTitle: { fontWeight: "800", fontSize: 12, color: T.ink },
  domainTitleOn: { color: T.white },
  domainSub: { fontSize: 10, color: T.muted, lineHeight: 13 },
  domainSubOn: { color: "rgba(255,255,255,0.85)" },
  chipLabel: { fontWeight: "700", color: T.muted, fontSize: 12, letterSpacing: 0.2 },
  fieldLabel: { fontWeight: "700", color: T.ink, fontSize: 12, marginTop: 2 },
  digitalHint: {
    backgroundColor: T.blushSoft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: T.ink,
    fontSize: 12,
    lineHeight: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  infoChip: {
    flex: 1,
    minWidth: 140,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  infoChipText: { fontSize: 11, color: T.muted, fontWeight: "600", lineHeight: 15 },
  textarea: { minHeight: 88, paddingTop: 10 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: T.white,
  },
  chipOn: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 11, fontWeight: "700", color: T.ink },
  chipTextOn: { color: T.white },
  thumb: { width: 48, height: 48, borderRadius: 10, backgroundColor: T.blushSoft },
  thumbEmpty: { borderWidth: StyleSheet.hairlineWidth, borderColor: T.line },
  input: {
    backgroundColor: T.blushSoft,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.ink,
  },
  row: { flexDirection: "row", gap: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", gap: 8 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  btn: {
    backgroundColor: T.accent,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  btnFull: { alignSelf: "stretch", marginTop: 4 },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  outlineBtnText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  err: { color: "#b91c1c", marginTop: 8 },
  errBanner: {
    marginTop: 8,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FECACA",
  },
  errBannerText: {
    color: "#991B1B",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
});
