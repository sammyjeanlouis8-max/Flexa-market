import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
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
  { id: "national_id", label: "National ID" },
  { id: "passport", label: "Passport" },
  { id: "driving_license", label: "Driver’s license" },
  { id: "other", label: "Other ID" },
] as const;

export default function OwnerIdentityScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { rid, next } = useLocalSearchParams<{ rid?: string; next?: string }>();

  const [restaurantId, setRestaurantId] = useState(Number(rid) || 0);
  // Live Market KYC — never trust a stale user cache for hiding upload fields.
  const [canReuseKyc, setCanReuseKyc] = useState(false);
  // Default OFF so ID + selfie pickers are always visible.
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

  useEffect(() => {
    const fromParam = Number(rid) || 0;
    if (fromParam) {
      setRestaurantId(fromParam);
      return;
    }
    if (!token) return;
    let cancelled = false;
    void fetchRestaurants({ mine: true }, { token })
      .then((list) => {
        if (cancelled) return;
        const first = list[0];
        if (first?.id) setRestaurantId(first.id);
        else setErr(t("restaurant_identityNeedRestaurant") || "Open this page from your restaurant Owner dashboard.");
      })
      .catch(() => {
        if (!cancelled) {
          setErr(t("restaurant_identityNeedRestaurant") || "Open this page from your restaurant Owner dashboard.");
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
        // Keep reuse OFF by default — upload path must stay visible.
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

  // Always show manual upload unless the owner explicitly opted into reuse.
  const showManual = !(reuseKyc && canReuseKyc);

  const missing = useMemo(() => {
    if (!showManual) return [] as string[];
    const m: string[] = [];
    if (!privacyAccepted) m.push("privacy");
    if (legalName.trim().length < 2) m.push("legalName");
    if (!countryOfResidence.trim()) m.push("country");
    if (!documentIssuingCountry.trim()) m.push("issuingCountry");
    if (!front) m.push("documentFront");
    if (!selfie) m.push("selfie");
    return m;
  }, [
    showManual,
    privacyAccepted,
    legalName,
    countryOfResidence,
    documentIssuingCountry,
    front,
    selfie,
  ]);

  async function pickPhoto(
    setter: (p: Picked) => void,
    opts: { cameraOnly?: boolean; title?: string } = {},
  ) {
    const photos = await presentPhotoSourceMenu({
      quality: 0.85,
      cameraOnly: !!opts.cameraOnly,
      copy: {
        title: opts.title || "Add photo",
        gallery: t("kycChoosePhoto") || "Choose Photo",
        camera: t("kycTakePhoto") || "Take Photo",
        cancel: t("common_cancel") || "Cancel",
        permPhotos: "Allow photo access to continue, or take a photo with the camera.",
        permCamera: "Camera access is required to capture this photo.",
      },
    });
    if (!photos[0]) return;
    const a = photos[0];
    setter({
      uri: a.localUri,
      name: a.fileName || "photo.jpg",
      mimeType: a.mimeType || "image/jpeg",
    });
  }

  async function submit() {
    if (!token) {
      setErr("Sign in required");
      return;
    }
    if (!restaurantId) {
      setErr(t("restaurant_identityNeedRestaurant") || "Missing restaurant — open Identity from Owner dashboard.");
      return;
    }
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      if (reuseKyc && canReuseKyc) {
        const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/identity`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reuseMarketKyc: true }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setReuseKyc(false);
          setCanReuseKyc(false);
          throw new Error(data.error || "Market KYC reuse failed — upload ID photos below");
        }
      } else {
        if (missing.length) {
          throw new Error(
            t("restaurant_identityCompleteFields")
              || "Accept privacy, enter your legal name, and add ID front + selfie photos.",
          );
        }
        const fd = new FormData();
        fd.append("privacyAccepted", "true");
        fd.append("legalName", legalName.trim());
        fd.append("countryOfResidence", countryOfResidence.trim());
        fd.append("documentIssuingCountry", documentIssuingCountry.trim());
        fd.append("documentType", documentType);
        fd.append("documentFront", {
          uri: front!.uri,
          name: front!.name,
          type: front!.mimeType,
        } as any);
        if (back) {
          fd.append("documentBack", {
            uri: back.uri,
            name: back.name,
            type: back.mimeType,
          } as any);
        }
        fd.append("selfie", {
          uri: selfie!.uri,
          name: selfie!.name,
          type: selfie!.mimeType,
        } as any);

        const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/identity`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Identity submit failed");
      }

      setMsg(t("restaurant_identitySubmitted") || "Identity submitted for review");
      const nextPath =
        next === "food-safety"
          ? `/restaurant/owner/food-safety?rid=${restaurantId}&next=owner`
          : `/restaurant/owner?rid=${restaurantId}`;
      setTimeout(() => router.replace(nextPath as any), 700);
    } catch (e: any) {
      setErr(e?.message || "Failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <RestaurantShell
      title={t("restaurant_identityVerification") || "Identity verification"}
      subtitle={t("restaurant_identityVerificationSubtitle") || ""}
    >
      <Text style={styles.note}>{t("restaurant_identityPrivacyBody")}</Text>

      {!canReuseKyc ? (
        <View style={styles.warnBox} testID="restaurant-identity-kyc-warn">
          <Text style={styles.warnTitle}>
            {t("restaurant_marketKycNotApproved") || "Market KYC is not approved"}
          </Text>
          <Text style={styles.warnBody}>
            {t("restaurant_uploadIdInstead")
              || "Upload your government ID front and a live selfie below to continue. You can also complete Market KYC first."}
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
          <Text style={styles.p}>{t("restaurant_reuseMarketKyc") || "Reuse verified Flexa Market KYC"}</Text>
        </Pressable>
      )}

      {/* Upload fields stay visible unless reuse is explicitly checked. */}
      {showManual ? (
        <View testID="restaurant-identity-upload-form">
          <Pressable
            testID="restaurant-identity-privacy"
            style={styles.row}
            onPress={() => setPrivacyAccepted((v) => !v)}
          >
            <Text style={{ fontSize: 18 }}>{privacyAccepted ? "☑" : "☐"}</Text>
            <Text style={styles.p}>
              {t("restaurant_identityPrivacyAccept")
                || "I accept the privacy notice for private ID documents"}
            </Text>
          </Pressable>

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
                <Text style={[styles.chipText, documentType === d.id && styles.chipTextOn]}>{d.label}</Text>
              </Pressable>
            ))}
          </View>

          <PhotoPickCard
            testID="restaurant-identity-front"
            label={t("restaurant_documentFront") || "ID document front"}
            picked={front}
            onPick={() => void pickPhoto(setFront, { title: "ID document front" })}
            onClear={() => setFront(null)}
          />
          <PhotoPickCard
            testID="restaurant-identity-back"
            label={t("restaurant_documentBackOptional") || "ID document back (optional)"}
            picked={back}
            onPick={() => void pickPhoto(setBack, { title: "ID document back" })}
            onClear={() => setBack(null)}
          />
          <PhotoPickCard
            testID="restaurant-identity-selfie"
            label={t("restaurant_liveSelfie") || "Live selfie"}
            picked={selfie}
            onPick={() => void pickPhoto(setSelfie, { cameraOnly: true, title: "Live selfie" })}
            onClear={() => setSelfie(null)}
          />

          <Text style={styles.hint}>
            {t("restaurant_identityUploadHint")
              || "Photos stay private — only Flexa staff review them. They never appear on your public restaurant profile."}
          </Text>
        </View>
      ) : null}

      <Pressable
        testID="restaurant-identity-submit"
        style={[styles.btn, (saving || (showManual && missing.length > 0) || !restaurantId) && { opacity: 0.6 }]}
        disabled={saving || (showManual && missing.length > 0) || !restaurantId}
        onPress={() => void submit()}
      >
        {saving ? (
          <ActivityIndicator color={T.white} />
        ) : (
          <Text style={styles.btnText}>{t("restaurant_submitIdentity") || "Submit identity"}</Text>
        )}
      </Pressable>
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
          <Image source={{ uri: picked.uri }} style={styles.preview} contentFit="cover" />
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
  },
  chip: {
    backgroundColor: T.white,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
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
  },
  smallBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  smallBtnGhost: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  smallBtnGhostText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  hint: { fontSize: 12, color: T.muted, marginBottom: 12, lineHeight: 17 },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  msg: { marginTop: 10, color: T.accent, fontWeight: "700" },
  err: { marginTop: 10, color: "#B91C1C", fontWeight: "700" },
});
