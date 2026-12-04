import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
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
import {
  captureFromCamera,
  presentPhotoSourceMenu,
  type NativePickedPhoto,
} from "@/lib/nativePhotoPicker";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

export default function OwnerIdentityScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const restaurantId = Number(rid) || 0;
  const [legalName, setLegalName] = useState("");
  const [documentType, setDocumentType] = useState("national_id");
  const [countryOfResidence, setCountryOfResidence] = useState("");
  const [documentIssuingCountry, setDocumentIssuingCountry] = useState("");
  const [documentFront, setDocumentFront] = useState<NativePickedPhoto | null>(null);
  const [selfie, setSelfie] = useState<NativePickedPhoto | null>(null);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [reuseKyc, setReuseKyc] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function pickDocument() {
    const picked = await presentPhotoSourceMenu({
      selectionLimit: 1,
      allowsEditing: true,
      copy: {
        title: t("restaurant_identityDoc") || "ID document",
        gallery: t("nativePhoto_gallery") || "Choose from Photos",
        camera: t("nativePhoto_camera") || "Take Photo",
        cancel: t("nativePhoto_cancel") || "Cancel",
        permPhotos: t("nativePhoto_permPhotos") || "Allow photo access to continue.",
        permCamera: t("nativePhoto_permCamera") || "Camera access is required.",
      },
    });
    if (picked[0]) setDocumentFront(picked[0]);
  }

  async function pickSelfie() {
    // Camera-only — gallery must not bypass live selfie verification.
    const picked = await captureFromCamera({
      allowsEditing: false,
      copy: {
        title: t("restaurant_identitySelfie") || "Live selfie",
        gallery: t("nativePhoto_gallery") || "Choose from Photos",
        camera: t("nativePhoto_camera") || "Take Photo",
        cancel: t("nativePhoto_cancel") || "Cancel",
        permPhotos: t("nativePhoto_permPhotos") || "Allow photo access to continue.",
        permCamera: t("nativePhoto_permCamera") || "Camera access is required.",
      },
    });
    if (picked[0]) setSelfie(picked[0]);
  }

  async function submit() {
    if (!restaurantId || !token) return;
    setSaving(true);
    setMsg(null);
    try {
      if (reuseKyc) {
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
        if (!res.ok) throw new Error(data.error || "Identity submit failed");
      } else {
        if (!privacyAccepted) {
          throw new Error(t("restaurant_identityPrivacyRequired") || "Accept the privacy notice.");
        }
        if (!legalName.trim() || !countryOfResidence.trim() || !documentIssuingCountry.trim()) {
          throw new Error("Legal name and countries are required.");
        }
        if (!documentFront || !selfie) {
          throw new Error("Document front and live selfie are required.");
        }
        const form = new FormData();
        form.append("legalName", legalName.trim());
        form.append("documentType", documentType);
        form.append("countryOfResidence", countryOfResidence.trim());
        form.append("documentIssuingCountry", documentIssuingCountry.trim());
        form.append("privacyAccepted", "true");
        form.append("documentFront", {
          uri: documentFront.localUri,
          name: documentFront.fileName || "document-front.jpg",
          type: documentFront.mimeType || "image/jpeg",
        } as any);
        form.append("selfie", {
          uri: selfie.localUri,
          name: selfie.fileName || "selfie.jpg",
          type: selfie.mimeType || "image/jpeg",
        } as any);

        const res = await fetch(`${getApiBase()}/restaurants/${restaurantId}/identity`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: form,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Identity submit failed");
      }
      setMsg(t("restaurant_identitySubmitted") || "Identity submitted for review");
      setTimeout(() => router.replace(`/restaurant/owner?rid=${restaurantId}` as any), 700);
    } catch (e: any) {
      setMsg(e?.message || "Failed");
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
      <Pressable style={styles.row} onPress={() => setReuseKyc((v) => !v)}>
        <Text style={{ fontSize: 18 }}>{reuseKyc ? "☑" : "☐"}</Text>
        <Text style={styles.p}>{t("restaurant_reuseMarketKyc") || "Reuse verified Flexa Market KYC"}</Text>
      </Pressable>

      {!reuseKyc ? (
        <View>
          <TextInput
            value={legalName}
            onChangeText={setLegalName}
            placeholder="Legal name"
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <TextInput
            value={countryOfResidence}
            onChangeText={setCountryOfResidence}
            placeholder="Country of residence"
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <TextInput
            value={documentIssuingCountry}
            onChangeText={setDocumentIssuingCountry}
            placeholder="Document issuing country"
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <View style={styles.row}>
            {["national_id", "passport", "driving_license"].map((d) => (
              <Pressable
                key={d}
                style={[styles.chip, documentType === d && styles.chipOn]}
                onPress={() => setDocumentType(d)}
              >
                <Text style={[styles.chipText, documentType === d && styles.chipTextOn]}>{d}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>{t("restaurant_identityDoc") || "ID document (private)"}</Text>
          <Pressable style={styles.mediaBtn} onPress={() => void pickDocument()} testID="restaurant-identity-doc">
            {documentFront ? (
              <Image source={{ uri: documentFront.localUri }} style={styles.preview} />
            ) : (
              <Text style={styles.mediaBtnText}>{t("nativePhoto_add") || "Add Photo"}</Text>
            )}
          </Pressable>

          <Text style={styles.label}>{t("restaurant_identitySelfie") || "Live selfie (camera only)"}</Text>
          <Pressable style={styles.mediaBtn} onPress={() => void pickSelfie()} testID="restaurant-identity-selfie">
            {selfie ? (
              <Image source={{ uri: selfie.localUri }} style={styles.preview} />
            ) : (
              <Text style={styles.mediaBtnText}>{t("nativePhoto_camera") || "Take Photo"}</Text>
            )}
          </Pressable>

          <Pressable style={styles.row} onPress={() => setPrivacyAccepted((v) => !v)}>
            <Text style={{ fontSize: 18 }}>{privacyAccepted ? "☑" : "☐"}</Text>
            <Text style={styles.p}>
              {t("restaurant_identityPrivacyAck") ||
                "I understand identity documents stay private and never appear on my public profile."}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void submit()}>
        {saving ? (
          <ActivityIndicator color={T.white} />
        ) : (
          <Text style={styles.btnText}>{t("restaurant_submitIdentity") || "Submit identity"}</Text>
        )}
      </Pressable>
      {msg ? <Text style={styles.msg}>{msg}</Text> : null}
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 13, color: T.muted, marginBottom: 12, lineHeight: 18 },
  p: { flex: 1, fontSize: 14, color: T.ink, lineHeight: 20 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12, alignItems: "center" },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 8,
  },
  label: { fontSize: 13, fontWeight: "700", color: T.ink, marginBottom: 6 },
  mediaBtn: {
    minHeight: 96,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#9CA3AF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    overflow: "hidden",
    backgroundColor: "#F9FAFB",
  },
  mediaBtnText: { fontSize: 13, fontWeight: "800", color: "#4B5563" },
  preview: { width: "100%", height: 140 },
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
  btn: {
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  msg: { marginTop: 10, color: T.accent, fontWeight: "700" },
});
