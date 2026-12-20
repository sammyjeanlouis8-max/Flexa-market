import { SERVICES_DIGITAL_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { digitalSubcategoryOptions } from "@/lib/servicesFormSchemas/digitalSubcategories";
import { formOptionLabel } from "@/lib/i18nLabel";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ensureFocusedInputVisible,
  KeyboardAwareScrollViewCompat,
} from "@/components/KeyboardAwareScrollViewCompat";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  assistDigitalListing,
  createDigitalListing,
  fetchDigitalListing,
  putDigitalPackages,
  updateDigitalListing,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const DRAFT_KEY = "flexa_digital_gig_draft_v1";

export default function DigitalServiceSellScreen() {
  const { t, lang } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const editId = useMemo(() => {
    const n = Number(params.id);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [params.id]);
  const isEdit = editId != null;

  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const titleRef = useRef<TextInput>(null);
  const descriptionRef = useRef<TextInput>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const subcategories = digitalSubcategoryOptions(category);
  const validCategory = SERVICES_DIGITAL_CATEGORIES.some(c => c.slug === category);
  function selectCategory(value: string) { setCategory(value); setSubcategory(""); }
  const [price, setPrice] = useState("25");
  const [deliveryDays, setDeliveryDays] = useState("3");
  const [revisions, setRevisions] = useState("1");
  const [includes, setIncludes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(isEdit);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);

  useEffect(() => {
    if (isEdit) return;
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY);
        if (!raw || cancelled) return;
        const d = JSON.parse(raw) as {
          title?: string;
          description?: string;
          category?: string;
          subcategory?: string;
          photos?: string[];
        };
        if (d.title) setTitle(d.title);
        if (d.description) setDescription(d.description);
        if (d.category) setCategory(d.category);
        if (d.subcategory) setSubcategory(d.subcategory);
        if (d.photos?.length) setPhotos(d.photos);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setDraftReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit || !editId || !token) {
      if (isEdit && !token) setLoadingEdit(false);
      return;
    }
    let cancelled = false;
    setLoadingEdit(true);
    void fetchDigitalListing(editId, { token })
      .then(({ listing, packages }) => {
        if (cancelled) return;
        setTitle(listing.title || "");
        setDescription(listing.description || "");
        setCategory(listing.category || "");
        setSubcategory(String(listing.subcategory || ""));
        const gallery = Array.isArray(listing.gallery) ? listing.gallery : [];
        const cover = listing.coverImage ? [listing.coverImage] : [];
        setPhotos([...cover, ...gallery.filter((u) => u && u !== listing.coverImage)]);
        const basic =
          packages.find((p) => String(p.tier).toLowerCase() === "basic") || packages[0];
        if (basic) {
          const cents = Number(basic.price_cents ?? (basic.price != null ? Number(basic.price) * 100 : 0));
          if (cents > 0) setPrice(String(cents / 100));
          if (basic.delivery_days != null) setDeliveryDays(String(basic.delivery_days));
          if (basic.revisions != null) setRevisions(String(basic.revisions));
          const feats = Array.isArray(basic.features) ? basic.features : [];
          if (feats.length) setIncludes(feats.join("\n"));
        }
        setDraftReady(true);
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message || "Could not load gig");
      })
      .finally(() => {
        if (!cancelled) setLoadingEdit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isEdit, editId, token]);

  useEffect(() => {
    if (!draftReady || isEdit) return;
    const timer = setTimeout(() => {
      void AsyncStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ title, description, category, subcategory, photos }),
      ).catch(() => undefined);
    }, 400);
    return () => clearTimeout(timer);
  }, [title, description, category, subcategory, photos, draftReady, isEdit]);

  const gated = !token;

  function focusField(fieldRef: React.RefObject<TextInput | null>) {
    ensureFocusedInputVisible(scrollRef, contentRef, fieldRef);
  }

  return (
    <ServicesShell
      title={
        isEdit
          ? t("services_editGig") || "Edit gig"
          : t("services_createGig") || "Create gig"
      }
      scroll={false}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 112 : 0}
        testID="digital-sell-keyboard-avoid"
      >
        <KeyboardAwareScrollViewCompat
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          bottomOffset={48}
          testID="digital-sell-scroll"
        >
          <View ref={contentRef} collapsable={false} testID="digital-service-sell">
            <Pressable
              testID="auto-sell-a611db1e"
              onPress={() => router.push("/services/digital" as any)}
              style={{ marginBottom: 10 }}
            >
              <Text style={styles.back}>← {t("services_digitalServices") || "Digital Services"}</Text>
            </Pressable>

            {loadingEdit ? (
              <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
            ) : null}

            <Text style={styles.banner}>
              {t("services_digitalCheckoutDisabled") ||
                "Digital checkout is disabled. Saving publishes your gig for discovery — not an online payment listing."}
            </Text>

            <NativePhotoField
              token={token}
              value={photos}
              onChange={setPhotos}
              max={6}
              required
              multiple
              label={t("services_coverImage") || "Cover & portfolio photos"}
              testID="digital-sell-photos"
            />

            <Pressable
              testID="auto-sell-0cde331e"
              style={[styles.aiBtn, (aiLoading || !title.trim()) && styles.disabled]}
              disabled={aiLoading || !title.trim() || !token}
              onPress={async () => {
                if (!token) return;
                setAiLoading(true);
                setError(null);
                try {
                  const data = await assistDigitalListing(
                    {
                      language: (lang || "en").slice(0, 2),
                      notes: `Title: ${title}\nCategory: ${category}\nNotes: ${description}`,
                    },
                    { token },
                  );
                  const s = data.suggestion || data;
                  if (s.title) setTitle((prev) => prev || String(s.title));
                  if (s.description && !description.trim()) setDescription(String(s.description));
                  // AI can suggest text, but the seller must choose the official category.
                  setNotice(
                    t("services_aiEditableNote") ||
                      "AI suggestions filled empty fields only. Review before saving.",
                  );
                } catch (err: any) {
                  setError(err?.message || "AI assist unavailable — continue manually.");
                } finally {
                  setAiLoading(false);
                }
              }}
            >
              {aiLoading ? (
                <ActivityIndicator color={T.accent} />
              ) : (
                <Text style={styles.aiText}>{t("services_aiAssist") || "AI assist"}</Text>
              )}
            </Pressable>

            <TextInput
              ref={titleRef}
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              onFocus={() => focusField(titleRef)}
              placeholder={t("services_serviceTitle") || "Service title"}
              placeholderTextColor={T.muted}
              returnKeyType="next"
              onSubmitEditing={() => descriptionRef.current?.focus()}
            />
            <Text style={styles.hint}>{t("services_digitalCategoryLabel") || "Digital category"} *</Text>
            <View style={styles.categoryGrid} accessibilityRole="radiogroup">
              {SERVICES_DIGITAL_CATEGORIES.map(cat => (
                <Pressable key={cat.slug} accessibilityRole="radio"
                  accessibilityState={{ checked: category === cat.slug }}
                  onPress={() => selectCategory(cat.slug)}
                  style={[styles.categoryChip, category === cat.slug && styles.categoryChipActive]}>
                  <Text style={{ color: category === cat.slug ? T.white : T.ink }}>
                    {t(cat.labelKey) || cat.slug}
                  </Text>
                </Pressable>
              ))}
            </View>
            {subcategories.length > 0 && (
              <>
                <Text style={styles.hint}>{t("services_subcategory") || "Service subtype"}</Text>
                <View style={styles.categoryGrid}>
                  {subcategories.map(opt => (
                    <Pressable key={opt.value} accessibilityRole="radio"
                      accessibilityState={{ checked: subcategory === opt.value }}
                      onPress={() => setSubcategory(subcategory === opt.value ? "" : opt.value)}
                      style={[styles.categoryChip, subcategory === opt.value && styles.categoryChipActive]}>
                      <Text style={{ color: subcategory === opt.value ? T.white : T.ink }}>
                        {formOptionLabel(t, opt.labelKey, opt.value)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            <TextInput
              ref={descriptionRef}
              style={[styles.input, styles.textarea]}
              value={description}
              onChangeText={setDescription}
              onFocus={() => focusField(descriptionRef)}
              placeholder={t("services_descriptionOptional") || "Description (optional)"}
              placeholderTextColor={T.muted}
              multiline
              textAlignVertical="top"
              testID="digital-sell-description"
            />

            <TextInput
              style={[styles.input, styles.textarea]}
              value={includes}
              onChangeText={setIncludes}
              placeholder={t("services_deliverables") || "What the client receives…"}
              placeholderTextColor={T.muted}
              multiline
              textAlignVertical="top"
              testID="digital-sell-includes"
            />

            <View style={styles.row2}>
              <TextInput
                style={[styles.input, styles.half]}
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                placeholder={t("services_startingPrice") || "Starting price"}
                placeholderTextColor={T.muted}
                testID="digital-sell-price"
              />
              <TextInput
                style={[styles.input, styles.half]}
                value={deliveryDays}
                onChangeText={setDeliveryDays}
                keyboardType="number-pad"
                placeholder={t("services_deliveryDaysLabel") || "Delivery days"}
                placeholderTextColor={T.muted}
                testID="digital-sell-days"
              />
            </View>
            <TextInput
              style={styles.input}
              value={revisions}
              onChangeText={setRevisions}
              keyboardType="number-pad"
              placeholder={t("services_revisionsLabel") || "Revisions"}
              placeholderTextColor={T.muted}
              testID="digital-sell-revisions"
            />
            <Text style={styles.hint}>
              {t("services_packagesAutoHint") ||
                "We create Basic / Standard / Premium packages from your starting price."}
            </Text>

            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            {gated ? (
              <View style={styles.gate}>
                <Text style={styles.muted}>
                  {t("services_signInToSaveGig") || "Sign in to save this digital service draft."}
                </Text>
                <Pressable
                  testID="auto-sell-470af16a"
                  style={styles.btn}
                  onPress={() => router.push("/auth/login" as any)}
                >
                  <Text style={styles.btnText}>{t("auth_login") || "Log in"}</Text>
                </Pressable>
              </View>
            ) : loadingEdit ? null : (
              <Pressable
                style={[styles.btn, (saving || !title.trim()) && styles.disabled]}
                disabled={saving || !title.trim()}
                onPress={async () => {
                  if (!validCategory) {
                    setError(t("services_digitalCategoryRequired") || "Choose a digital category."); return;
                  }
                  if (!photos.length) {
                    setError(
                      t("services_coverRequired") ||
                        "Upload at least one cover or portfolio photo.",
                    );
                    return;
                  }
                  setSaving(true);
                  setError(null);
                  const priceNum = Math.max(5, Number(price) || 25);
                  const daysNum = Math.max(1, Number(deliveryDays) || 3);
                  const revNum = Math.max(0, Number(revisions) || 1);
                  const featureLines = includes
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  try {
                    if (isEdit && editId) {
                      await updateDigitalListing(
                        editId,
                        {
                          title,
                          description,
                          category,
                          subcategory: subcategories.some(o => o.value === subcategory) ? subcategory : null,
                          coverImage: photos[0],
                          gallery: photos.slice(1),
                        },
                        { token },
                      );
                      await putDigitalPackages(
                        editId,
                        [
                          {
                            tier: "basic",
                            title: "Basic",
                            price: priceNum,
                            deliveryDays: daysNum,
                            revisions: revNum,
                            features: featureLines,
                          },
                          {
                            tier: "standard",
                            title: "Standard",
                            price: Math.round(priceNum * 1.6 * 100) / 100,
                            deliveryDays: Math.max(1, daysNum - 1),
                            revisions: revNum + 1,
                            features: featureLines,
                          },
                          {
                            tier: "premium",
                            title: "Premium",
                            price: Math.round(priceNum * 2.4 * 100) / 100,
                            deliveryDays: Math.max(1, daysNum - 2),
                            revisions: -1,
                            features: featureLines,
                          },
                        ],
                        { token },
                      );
                      setNotice(t("services_gigUpdated") || "Gig updated.");
                      router.replace(`/services/digital/${editId}` as any);
                      return;
                    }
                    const data = await createDigitalListing(
                      {
                        title,
                        description,
                        category,
                        subcategory: subcategories.some(o => o.value === subcategory) ? subcategory : undefined,
                        language: (lang || "en").slice(0, 2),
                        coverImage: photos[0],
                        gallery: photos.slice(1),
                        status: "published",
                        price: priceNum,
                        deliveryDays: daysNum,
                        revisions: revNum,
                        includes: includes.trim() || undefined,
                      },
                      { token },
                    );
                    await AsyncStorage.removeItem(DRAFT_KEY);
                    const id = data.id;
                    const status = data.status ?? "published";
                    setNotice(
                      t("services_digitalPublishedSaved") ||
                        `Published for discovery (${status}). Checkout remains disabled.`,
                    );
                    if (id) router.replace(`/services/digital/${id}` as any);
                  } catch (err: any) {
                    setError(err?.message || (isEdit ? "Could not update listing" : "Could not create listing"));
                  } finally {
                    setSaving(false);
                  }
                }}
                testID="digital-save-draft"
              >
                {saving ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.btnText}>
                    {isEdit
                      ? t("services_saveGigChanges") || "Save changes"
                      : t("services_publishDigitalGig") || "Publish for discovery"}
                  </Text>
                )}
              </Pressable>
            )}
          </View>
        </KeyboardAwareScrollViewCompat>
      </KeyboardAvoidingView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: 40, flexGrow: 1 },
  back: { color: T.muted, fontSize: 13, fontWeight: "600" },
  banner: {
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.35)",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  aiBtn: {
    alignSelf: "flex-start",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 12,
    backgroundColor: T.white,
  },
  aiText: { color: T.accent, fontWeight: "800", fontSize: 12 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
    color: T.ink,
    fontSize: 14,
  },
  textarea: { minHeight: 110 },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  categoryChip: { borderWidth: 1, borderColor: T.line, borderRadius: 16, padding: 10 },
  categoryChipActive: { backgroundColor: T.accent, borderColor: T.accent },
  row2: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  hint: { color: T.muted, fontSize: 11, marginBottom: 10, lineHeight: 15 },
  notice: { color: "#047857", fontSize: 12, fontWeight: "600", marginBottom: 8 },
  error: { color: "#b91c1c", fontSize: 13, marginBottom: 8 },
  gate: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.blushSoft,
    padding: 14,
    gap: 10,
  },
  muted: { color: T.muted, fontSize: 13, lineHeight: 18 },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 14 },
  disabled: { opacity: 0.5 },
});
