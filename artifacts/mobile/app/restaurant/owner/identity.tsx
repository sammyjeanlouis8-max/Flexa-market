import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";
import { fetchKycStatus } from "@/lib/kycApi";
import { presentPhotoSourceMenu } from "@/lib/nativePhotoPicker";
import { fetchRestaurants } from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

type Picked = { uri: string; name: string; mimeType: string };

const DOC_TYPES = [
  { id: "national_id", labelKey: "restaurant_docNationalId", fallback: "National ID" },
  { id: "driving_license", labelKey: "restaurant_docDriversLicense", fallback: "Driver's license" },
  { id: "passport", labelKey: "restaurant_docPassport", fallback: "Passport" },
  { id: "other", labelKey: "restaurant_docOther", fallback: "Other government-issued ID" },
] as const;

const PRIVACY_NOTICE =
  "Your identity documents and selfie are strictly confidential. They are securely stored and accessible only to authorized Flexa Market verification staff. They will never appear on your public profile.";

export default function OwnerIdentityScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { rid, next } = useLocalSearchParams<{ rid?: string; next?: string }>();

  const ridNum = Number(rid) || 0;
  const [restaurantId, setRestaurantId] = useState(ridNum > 0 ? ridNum : 0);
  const [canReuseKyc, setCanReuseKyc] = useState(false);
  const [reuseKyc, setReuseKyc] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [legalName, setLegalName] = useState(user?.name || "");
  const [countryOfResidence, setCountryOfResidence] = useState(user?.country || "");
  const [documentIssuingCountry, setDocumentIssuingCountry] = useState(user?.country || "");
  const [documentType, setDocumentType] = useState<(typeof DOC_TYPES)[number]["id"]>("national_id");
  const [front, setFront] = useState<Picked | null>(null);
  const [back, setBack] = useState<Picked | null>(null);
  const [selfie, setSelfie] = useState<Picked | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const submittingRef = useRef(false);

  // Exact restaurant from params only — never auto-pick first of many.
  useEffect(() => {
    const fromParam = Number(rid) || 0;
    if (fromParam > 0) {
      setRestaurantId(fromParam);
      setErr(null);
      return;
    }
    if (!token) return;
    let cancelled = false;
    void fetchRestaurants({ mine: true }, { token })
      .then((list) => {
        if (cancelled) return;
        if (list.length === 1 && list[0]?.id) {
          setRestaurantId(list[0].id);
          return;
        }
        setRestaurantId(0);
        setErr(
          t("restaurant_identityNeedRestaurant") ||
            "Open Identity from your Owner dashboard for the correct restaurant. Multiple restaurants — pick one first.",
        );
      })
      .catch(() => {
        if (!cancelled) {
          setErr(
            t("restaurant_identityNeedRestaurant") ||
              "Open this page from your restaurant Owner dashboard.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rid, token, t]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void fetchKycStatus({ token })
      .then((s) => {
        if (cancelled) return;
        const ok = String(s.status || "").toLowerCase() === "approved";
        setCanReuseKyc(ok);
        setReuseKyc(false);
      })
      .catch(() => {
        if (!cancelled) {
          setCanReuseKyc(false);
          setReuseKyc(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (user?.name && !legalName) setLegalName(user.name);
    if (user?.country) {
      if (!countryOfResidence) setCountryOfResidence(user.country);
      if (!documentIssuingCountry) setDocumentIssuingCountry(user.country);
    }
  }, [user?.name, user?.country]);

  // Reset photos when document type changes (passport vs two-sided).
  useEffect(() => {
    setFront(null);
    setBack(null);
  }, [documentType]);

  const usingReuse = reuseKyc && canReuseKyc;
  const requiresBack = documentType !== "passport";

  const missing = useMemo(() => {
    const fields: string[] = [];
    if (!privacyAccepted) fields.push("privacy");
    if (usingReuse && canReuseKyc) return fields;
    if (legalName.trim().length < 2) fields.push("legalName");
    if (!countryOfResidence.trim()) fields.push("country");
    if (!documentIssuingCountry.trim()) fields.push("issuingCountry");
    if (!front?.uri) fields.push("documentFront");
    if (requiresBack && !back?.uri) fields.push("documentBack");
    if (!selfie?.uri) fields.push("selfie");
    return fields;
  }, [
    usingReuse,
    canReuseKyc,
    privacyAccepted,
    legalName,
    countryOfResidence,
    documentIssuingCountry,
    requiresBack,
    front,
    back,
    selfie,
  ]);

  const canSubmit =
    Boolean(token) &&
    Number.isSafeInteger(restaurantId) &&
    restaurantId > 0 &&
    missing.length === 0 &&
    !saving;

  const progressDone = useMemo(() => {
    let n = 0;
    const total = usingReuse ? 1 : 6 + (requiresBack ? 1 : 0);
    if (privacyAccepted) n += 1;
    if (usingReuse) return { n, total: 1 };
    if (legalName.trim().length >= 2) n += 1;
    if (countryOfResidence.trim()) n += 1;
    if (documentIssuingCountry.trim()) n += 1;
    if (front?.uri) n += 1;
    if (!requiresBack || back?.uri) n += 1;
    if (selfie?.uri) n += 1;
    return { n, total };
  }, [
    usingReuse,
    privacyAccepted,
    legalName,
    countryOfResidence,
    documentIssuingCountry,
    front,
    back,
    requiresBack,
    selfie,
  ]);

  async function pickPhoto(
    setter: (photo: Picked) => void,
    opts: { cameraOnly?: boolean; frontCamera?: boolean; title?: string } = {},
  ) {
    setErr(null);
    try {
      const photos = await presentPhotoSourceMenu({
        quality: 0.85,
        cameraOnly: Boolean(opts.cameraOnly),
        frontCamera: Boolean(opts.frontCamera),
        copy: {
          title: opts.title || t("kycChoosePhoto") || "Add photo",
          gallery: t("kycChoosePhoto") || "Choose Photo",
          camera: t("kycTakePhoto") || "Take Photo",
          cancel: t("common_cancel") || "Cancel",
          permPhotos:
            t("restaurant_photoPermission") ||
            "Allow photo access to continue, or take a photo with the camera.",
          permCamera:
            t("restaurant_cameraPermission") ||
            "Camera access is required to capture this photo.",
        },
      });
      const photo = photos?.[0];
      if (!photo) return;
      if (!photo.localUri) {
        throw new Error(t("restaurant_invalidPhoto") || "Invalid photo — try again.");
      }
      setter({
        uri: photo.localUri,
        name: photo.fileName || "identity.jpg",
        mimeType: photo.mimeType || "image/jpeg",
      });
    } catch (error) {
      setErr(
        error instanceof Error
          ? error.message
          : t("restaurant_photoCaptureFailed") || "Photo capture failed",
      );
    }
  }

  async function submit() {
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setSaving(true);
    setErr(null);
    setMsg(null);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);

    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      let body: FormData | string;

      if (usingReuse && canReuseKyc) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({
          reuseMarketKyc: true,
          privacyAccepted: true,
        });
      } else {
        const fd = new FormData();
        fd.append("privacyAccepted", "true");
        fd.append("legalName", legalName.trim());
        fd.append("countryOfResidence", countryOfResidence.trim());
        fd.append("documentIssuingCountry", documentIssuingCountry.trim());
        fd.append("documentType", documentType);
        const appendPhoto = (field: string, photo: Picked) => {
          fd.append(field, {
            uri: photo.uri,
            name: photo.name,
            type: photo.mimeType,
          } as any);
        };
        appendPhoto("documentFront", front!);
        if (back) appendPhoto("documentBack", back);
        appendPhoto("selfie", selfie!);
        body = fd;
        // Never set multipart Content-Type — RN must generate the boundary.
      }

      const response = await fetch(`${getApiBase()}/restaurants/${restaurantId}/identity`, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (usingReuse) {
          setReuseKyc(false);
          setCanReuseKyc(false);
        }
        throw new Error(
          data.error || t("restaurant_identitySubmitFailed") || "Identity submit failed",
        );
      }

      const status = String(
        data.identity?.status ?? data.status ?? "",
      ).toLowerCase();

      if (status === "approved" || status === "verified") {
        setMsg(t("restaurant_identityApproved") || "Identity verified");
        router.replace({
          pathname: "/restaurant/owner",
          params: { rid: String(restaurantId) },
        } as any);
      } else if (
        status === "pending_review" ||
        status === "under_review" ||
        status === "processing"
      ) {
        setMsg(t("restaurant_identitySubmitted") || "Identity submitted for review");
        router.replace({
          pathname: "/restaurant/owner",
          params: { rid: String(restaurantId) },
        } as any);
      } else if (status === "rejected") {
        setErr(t("restaurant_identityRejected") || "Identity was rejected — upload clearer photos.");
      } else {
        throw new Error(
          t("restaurant_identityUnknownStatus") || "Unknown identity status from server",
        );
      }
    } catch (error) {
      setErr(
        error instanceof Error && error.name === "AbortError"
          ? t("restaurant_identityTimeout") || "Upload timed out — try again"
          : error instanceof Error
            ? error.message
            : t("restaurant_identitySubmitFailed") || "Identity submit failed",
      );
    } finally {
      clearTimeout(timeout);
      submittingRef.current = false;
      setSaving(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      setMsg(null);
    }, []),
  );

  return (
    <RestaurantShell
      title={t("restaurant_identityVerification") || "Identity verification"}
      subtitle={t("restaurant_identityVerificationSubtitle") || ""}
    >
      <View style={styles.progressBox} testID="restaurant-identity-progress">
        <Text style={styles.progressLabel}>
          {t("restaurant_verificationProgress") || "Verification progress"}
        </Text>
        <Text style={styles.progressValue}>
          {progressDone.n}/{progressDone.total}
        </Text>
      </View>

      <Text style={styles.note} testID="restaurant-identity-privacy-notice">
        {t("restaurant_identityPrivacyStrict") || PRIVACY_NOTICE}
      </Text>

      {!canReuseKyc ? (
        <View style={styles.warnBox} testID="restaurant-identity-kyc-warn">
          <Text style={styles.warnTitle}>
            {t("restaurant_marketKycNotApproved") || "Market KYC is not approved"}
          </Text>
          <Text style={styles.warnBody}>
            {t("restaurant_uploadIdInstead") ||
              "Upload your government ID front and a live selfie below to continue. You can also complete Market KYC first."}
          </Text>
          <Pressable
            testID="restaurant-identity-open-market-kyc"
            style={styles.linkBtn}
            onPress={() => router.push("/kyc" as any)}
          >
            <Text style={styles.linkText}>
              {t("restaurant_openMarketKyc") || "Open Market KYC"}
            </Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          testID="restaurant-identity-reuse-kyc"
          style={styles.row}
          onPress={() => setReuseKyc((v) => !v)}
        >
          <Text style={{ fontSize: 18 }}>{reuseKyc ? "☑" : "☐"}</Text>
          <Text style={styles.p}>
            {t("restaurant_reuseMarketKyc") || "Reuse verified Flexa Market KYC"}
          </Text>
        </Pressable>
      )}

      <View testID="restaurant-identity-upload-form">
        <Pressable
          testID="restaurant-identity-privacy"
          style={styles.row}
          onPress={() => setPrivacyAccepted((v) => !v)}
        >
          <Text style={{ fontSize: 18 }}>{privacyAccepted ? "☑" : "☐"}</Text>
          <Text style={styles.p}>
            {t("restaurant_identityPrivacyAccept") ||
              "I accept the privacy notice for private ID documents"}
          </Text>
        </Pressable>

        {!usingReuse ? (
          <>
            <TextInput
              value={legalName}
              onChangeText={setLegalName}
              placeholder={t("restaurant_legalName") || "Legal name"}
              placeholderTextColor={T.muted}
              style={styles.input}
            />
            <TextInput
              value={countryOfResidence}
              onChangeText={setCountryOfResidence}
              placeholder={t("restaurant_countryOfResidence") || "Country of residence"}
              placeholderTextColor={T.muted}
              style={styles.input}
              autoCapitalize="characters"
            />
            <TextInput
              value={documentIssuingCountry}
              onChangeText={setDocumentIssuingCountry}
              placeholder={t("restaurant_documentIssuingCountry") || "Document issuing country"}
              placeholderTextColor={T.muted}
              style={styles.input}
              autoCapitalize="characters"
            />

            <View style={styles.row}>
              {DOC_TYPES.map((d) => (
                <Pressable
                  testID={`restaurant-identity-doc-${d.id}`}
                  key={d.id}
                  style={[styles.chip, documentType === d.id && styles.chipOn]}
                  onPress={() => setDocumentType(d.id)}
                >
                  <Text style={[styles.chipText, documentType === d.id && styles.chipTextOn]}>
                    {t(d.labelKey) || d.fallback}
                  </Text>
                </Pressable>
              ))}
            </View>

            <PhotoPickCard
              testID="restaurant-identity-front"
              label={
                documentType === "passport"
                  ? t("restaurant_passportInfoPage") || "Passport identity page"
                  : t("restaurant_documentFront") || "ID document front"
              }
              picked={front}
              onPick={() =>
                void pickPhoto(setFront, {
                  title: t("restaurant_documentFront") || "ID document front",
                })
              }
              onClear={() => setFront(null)}
            />
            {requiresBack ? (
              <PhotoPickCard
                testID="restaurant-identity-back"
                label={t("restaurant_documentBack") || "ID document back"}
                picked={back}
                onPick={() =>
                  void pickPhoto(setBack, {
                    title: t("restaurant_documentBack") || "ID document back",
                  })
                }
                onClear={() => setBack(null)}
              />
            ) : null}
            <PhotoPickCard
              testID="restaurant-identity-selfie"
              label={t("restaurant_liveSelfie") || "Live selfie"}
              picked={selfie}
              onPick={() =>
                void pickPhoto(setSelfie, {
                  cameraOnly: true,
                  frontCamera: true,
                  title: t("restaurant_liveSelfie") || "Live selfie",
                })
              }
              onClear={() => setSelfie(null)}
            />

            <Text style={styles.hint}>
              {t("restaurant_identityUploadHint") ||
                "Photos stay private — only Flexa staff review them. They never appear on your public restaurant profile."}
            </Text>
          </>
        ) : null}
      </View>

      {missing.length > 0 ? (
        <View style={styles.incompleteNote} testID="restaurant-identity-incomplete">
          <Text style={styles.incompleteText}>
            {t("restaurant_completeIdentityRequirements") ||
              "Complete privacy acceptance, required fields, and photos before submit appears."}
          </Text>
        </View>
      ) : (
        <Pressable
          testID="restaurant-identity-submit"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSubmit, busy: saving }}
          disabled={!canSubmit}
          onPress={() => void submit()}
          style={[styles.btn, !canSubmit && { opacity: 0.5 }]}
        >
          {saving ? (
            <ActivityIndicator color={T.white} />
          ) : (
            <Text style={styles.btnText}>
              {t("restaurant_submitIdentity") || "Submit identity"}
            </Text>
          )}
        </Pressable>
      )}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {msg ? <Text style={styles.msg}>{msg}</Text> : null}
    </RestaurantShell>
  );
}

function PhotoPickCard({
  label,
  picked,
  onPick,
  onClear,
  testID,
}: {
  label: string;
  picked: Picked | null;
  onPick: () => void;
  onClear: () => void;
  testID: string;
}) {
  return (
    <View style={styles.photoCard}>
      <Text style={styles.photoLabel}>{label}</Text>
      {picked ? (
        <View style={styles.previewWrap}>
          <Image
            source={{ uri: picked.uri }}
            style={styles.preview}
            contentFit="cover"
            cachePolicy="none"
          />
          <View style={styles.previewActions}>
            <Pressable testID={`${testID}-retake`} onPress={onPick} style={styles.smallBtn}>
              <Text style={styles.smallBtnText}>Retake</Text>
            </Pressable>
            <Pressable testID={`${testID}-clear`} onPress={onClear} style={styles.smallBtnGhost}>
              <Text style={styles.smallBtnGhostText}>Remove</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable testID={testID} style={styles.addPhoto} onPress={onPick}>
          <Text style={styles.addPhotoText}>+ Add photo</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  progressBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  progressLabel: { fontSize: 13, fontWeight: "700", color: T.ink },
  progressValue: { fontSize: 13, fontWeight: "900", color: T.accent },
  note: { fontSize: 13, color: T.muted, marginBottom: 12, lineHeight: 18 },
  p: { flex: 1, fontSize: 14, color: T.ink, lineHeight: 20 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12, alignItems: "center" },
  warnBox: {
    backgroundColor: "#FFF7ED",
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FDBA74",
  },
  warnTitle: { fontSize: 14, fontWeight: "800", color: "#9A3412", marginBottom: 4 },
  warnBody: { fontSize: 13, color: "#7C2D12", lineHeight: 18, marginBottom: 8 },
  linkBtn: { alignSelf: "flex-start", paddingVertical: 4 },
  linkText: { color: T.accent, fontWeight: "800", fontSize: 13 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 8,
    minHeight: 44,
  },
  chip: {
    backgroundColor: T.white,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    minHeight: 36,
  },
  chipOn: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 11, fontWeight: "800", color: T.ink },
  chipTextOn: { color: T.white },
  photoCard: { marginBottom: 12 },
  photoLabel: { fontSize: 13, fontWeight: "800", color: T.ink, marginBottom: 6 },
  addPhoto: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: T.accent,
    borderRadius: 14,
    paddingVertical: 22,
    alignItems: "center",
    backgroundColor: T.white,
    minHeight: 64,
    justifyContent: "center",
  },
  addPhotoText: { color: T.accent, fontWeight: "800" },
  previewWrap: { borderRadius: 14, overflow: "hidden", backgroundColor: T.white },
  preview: { width: "100%", height: 160 },
  previewActions: { flexDirection: "row", gap: 8, padding: 8 },
  smallBtn: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
    justifyContent: "center",
  },
  smallBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  smallBtnGhost: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    minHeight: 40,
    justifyContent: "center",
  },
  smallBtnGhostText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  hint: { fontSize: 12, color: T.muted, marginBottom: 12, lineHeight: 17 },
  incompleteNote: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  incompleteText: { fontSize: 13, color: T.muted, lineHeight: 18, fontWeight: "600" },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  msg: { marginTop: 10, color: T.accent, fontWeight: "700" },
  err: { marginTop: 10, color: "#B91C1C", fontWeight: "700" },
});
