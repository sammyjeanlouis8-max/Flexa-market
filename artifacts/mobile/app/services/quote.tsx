import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { ServicesDynamicForm } from "@/components/services/ServicesDynamicForm";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { createServicesQuote, fetchServicesBusiness } from "@/lib/servicesApi";
import { SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import { servicesTheme as T } from "@/lib/servicesTheme";

/** Request a quote from a services pro (API: POST /services/quotes). */
export default function ServicesQuoteScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    businessId?: string;
    serviceId?: string;
    serviceLocation?: string;
    categorySlug?: string;
  }>();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categorySlug, setCategorySlug] = useState(String(params.categorySlug || ""));
  const [requestAttributes, setRequestAttributes] = useState<Record<string, unknown>>({});
  const [idemKey] = useState(
    () => `quote-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );
  const [allowedSlugs, setAllowedSlugs] = useState<string[]>([]);
  const [resolvedLocation, setResolvedLocation] = useState(String(params.serviceLocation || "at_customer"));
  const isRemote = resolvedLocation === "remote";

  useEffect(() => {
    let cancelled = false;
    const id = Number(params.businessId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    setAllowedSlugs([]);
    void fetchServicesBusiness(id, { token }).then(business => {
      if (cancelled) return;
      const offering = params.serviceId ? business.services?.find(s => s.id === Number(params.serviceId)) : undefined;
      if (params.serviceId && !offering) { setError(t("services_loadError") || "Service not found"); return; }
      const location = offering?.serviceLocation || String(params.serviceLocation || "at_customer");
      setResolvedLocation(location);
      const matching = (business.categories || []).filter(c => c.kind === (location === "remote" ? "digital" : "local") &&
        (!offering?.categorySlug || c.slug === offering.categorySlug) &&
        (offering?.categoryId == null || c.id === offering.categoryId)).map(c => c.slug);
      setAllowedSlugs(matching);
      setCategorySlug(prev => matching.includes(prev) ? prev : matching.length === 1 ? matching[0]! : "");
      setRequestAttributes({});
    }).catch(err => { if (!cancelled) setError(err.message || "Could not load categories"); });
    return () => { cancelled = true; };
  }, [params.businessId, params.serviceId, params.serviceLocation, token, t]);

  async function submit() {
    if (!allowedSlugs.includes(categorySlug)) {
      setError(t("services_category") || "Choose a service category"); return;
    }
    if (!description.trim()) {
      setError(t("services_quoteRequired") || "Please describe what you need.");
      return;
    }
    if (!token) {
      Alert.alert(t("services_signInRequired") || "Sign in required");
      return;
    }
    const businessId = params.businessId ? Number(params.businessId) : NaN;
    if (!Number.isFinite(businessId)) {
      setError(t("services_loadError") || "Missing business");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const photoUrls = photos.filter(isHttpsImageUrl);
      const notes = [
        description.trim(),
        photoUrls.length ? `Photos: ${photoUrls.join(" ")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      await createServicesQuote(
        {
          businessId,
          serviceId: params.serviceId ? Number(params.serviceId) : undefined,
          title: title.trim() || undefined,
          description: notes,
          customerNotes: notes,
          serviceLocation: resolvedLocation,
          customerAddress: isRemote ? undefined : address.trim() || undefined,
          idempotencyKey: idemKey,
          categorySlug: categorySlug || undefined,
          requestAttributes,
          requireCategoryForm: Boolean(categorySlug && Object.keys(requestAttributes).length),
        },
        { token },
      );
      Alert.alert(
        t("services_quoteSentTitle") || "Quote requested",
        t("services_quoteSentBody") || "The pro will reply with a quote soon.",
        [{ text: "OK", onPress: () => router.replace("/services/my-quotes" as any) }],
      );
    } catch (e: any) {
      // Keep form text so the user can retry after network failure.
      setError(e?.message || t("services_loadError") || "Failed");
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ServicesShell title={t("services_requestQuote") || "Request a quote"}>
      <View style={styles.card}>
        <Text style={styles.label}>{t("services_category") || "Category"}</Text>
        <View style={styles.chips}>
          {SERVICES_PRIMARY_CATEGORIES.filter(c => allowedSlugs.includes(c.slug)).map((c) => {
            const active = categorySlug === c.slug;
            return (
              <Pressable
                key={c.slug}
                onPress={() => {
                  setCategorySlug(c.slug);
                  setRequestAttributes({});
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {t(c.labelKey) || c.slug}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {categorySlug ? (
          <ServicesDynamicForm
            categorySlug={categorySlug}
            purpose="request"
            values={requestAttributes}
            onChange={setRequestAttributes}
          />
        ) : null}
        <Text style={styles.label}>{t("services_quoteTitle") || "Title (optional)"}</Text>
        <TextInput
          style={styles.titleInput}
          value={title}
          onChangeText={setTitle}
          placeholder={t("services_quoteTitlePlaceholder") || "e.g. Kitchen faucet install"}
          placeholderTextColor={T.muted}
        />
        <Text style={styles.label}>{t("services_quoteDescribe") || "Describe the job"}</Text>
        <TextInput
          style={styles.input}
          multiline
          numberOfLines={5}
          value={description}
          onChangeText={setDescription}
          placeholder={t("services_quotePlaceholder") || "What do you need done?"}
          placeholderTextColor={T.muted}
          textAlignVertical="top"
        />
        {!isRemote ? (
          <>
            <Text style={styles.label}>
              {t("services_quoteAddress") || "Location / commune (optional)"}
            </Text>
            <TextInput
              style={styles.titleInput}
              value={address}
              onChangeText={setAddress}
              placeholder="Delmas, Port-au-Prince…"
              placeholderTextColor={T.muted}
            />
          </>
        ) : (
          <Text style={styles.remoteHint}>
            {t("services_remoteNoAddress") || "Remote service — no commune/address required."}
          </Text>
        )}
        <NativePhotoField
          token={token}
          value={photos}
          onChange={setPhotos}
          max={4}
          label={t("services_quotePhotos") || "Photos (optional)"}
          testID="services-quote-photos"
        />
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {!confirmOpen ? (
          <Pressable
            testID="services-quote-review"
            style={[styles.btn, submitting && { opacity: 0.6 }]}
            onPress={() => {
              if (!description.trim()) {
                setError(t("services_quoteRequired") || "Please describe what you need.");
                return;
              }
              setError(null);
              setConfirmOpen(true);
            }}
            disabled={submitting}
          >
            <Feather name="eye" size={16} color={T.white} />
            <Text style={styles.btnText}>
              {t("services_reviewQuote") || "Review & send"}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmText}>
              {t("services_confirmQuote") || "Send this quote request to the professional?"}
            </Text>
            <View style={styles.confirmRow}>
              <Pressable
                testID="services-quote-confirm"
                style={[styles.btn, { flex: 1 }, submitting && { opacity: 0.6 }]}
                onPress={() => void submit()}
                disabled={submitting}
              >
                <Feather name="send" size={16} color={T.white} />
                <Text style={styles.btnText}>
                  {submitting
                    ? t("common_loading") || "Sending…"
                    : t("services_sendQuote") || "Confirm & send"}
                </Text>
              </Pressable>
              <Pressable
                style={styles.outlineBtn}
                disabled={submitting}
                onPress={() => setConfirmOpen(false)}
              >
                <Text style={styles.outlineText}>{t("common_cancel") || "Edit"}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 10,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: T.white,
  },
  chipActive: { backgroundColor: T.accent || T.green, borderColor: T.accent || T.green },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextActive: { color: T.white },
  titleInput: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    backgroundColor: T.white,
  },
  input: {
    minHeight: 110,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    backgroundColor: T.white,
  },
  remoteHint: {
    borderRadius: 10,
    backgroundColor: T.blushSoft,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: T.green,
    fontSize: 12,
    fontWeight: "600",
  },
  err: {
    color: "#B91C1C",
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "600",
  },
  btn: {
    marginTop: 4,
    backgroundColor: T.accent || T.green,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 14 },
  confirmBox: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.blushSoft,
    padding: 12,
    gap: 10,
  },
  confirmText: { fontWeight: "700", color: T.ink, fontSize: 14 },
  confirmRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  outlineBtn: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  outlineText: { fontWeight: "700", color: T.ink, fontSize: 13 },
});
